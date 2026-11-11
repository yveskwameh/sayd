import AVFoundation
import Speech

enum SpeechError: Error {
    case noAudioFormat
    case unsupportedLanguage
    case noAudio
}

/// Turns microphone audio into text with Apple's on-device speech engine.
/// macOS 26 and later: the new engine (SpeechAnalyzer). macOS 14 and 15: the older one (SFSpeechRecognizer),
/// kept on the Mac when the language supports it (Yves, 9 Nov 2026: Sayd runs on macOS 14 and later).
/// This is the only file that talks to Apple's speech API, so other engines can be added behind `transcribe`.
final class SpeechEngine {
    private var locale: Locale?

    /// How sure Apple's engine was about the last dictation: the average over its words (weighted by length) and
    /// the least sure word, from 0 to 1. Nil when the engine gave none. For the speech comparison (SpeechCompare).
    private(set) var lastConfidence: (mean: Double, low: Double)?

    private static func summarise(_ pairs: [(confidence: Double, weight: Double)]) -> (mean: Double, low: Double)? {
        let total = pairs.reduce(0) { $0 + $1.weight }
        guard total > 0 else { return nil }
        let mean = pairs.reduce(0) { $0 + $1.confidence * $1.weight } / total
        return (mean, pairs.map(\.confidence).min() ?? mean)
    }

    /// Picks the language and downloads Apple's speech model for it if needed.
    /// Returns true once the model is installed and ready.
    func prepare() async -> Bool {
        guard #available(macOS 26, *) else { return Self.legacyRecognizer() != nil }
        do {
            _ = try await makeTranscriber()
            return true
        } catch {
            debugLog("Sayd: speech model not ready:", error)
            return false
        }
    }

    /// The older engine for this language, or English if the Mac's own language isn't supported.
    private static func legacyRecognizer() -> SFSpeechRecognizer? {
        for id in [Locale.current.identifier, "en-GB", "en-US"] {
            if let r = SFSpeechRecognizer(locale: Locale(identifier: id)), r.isAvailable { return r }
        }
        return nil
    }

    /// macOS 14 and 15: feeds the mic's audio to SFSpeechRecognizer, on the Mac when it can be.
    private func transcribeLegacy(
        stream: AsyncStream<AVAudioPCMBuffer>,
        onPartial: @escaping (String) -> Void
    ) async throws -> String {
        guard let recognizer = Self.legacyRecognizer() else { throw SpeechError.unsupportedLanguage }
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        request.addsPunctuation = true

        final class Box: @unchecked Sendable {
            var text = ""; var done = false; var error: Error?
            var confidences: [(confidence: Double, weight: Double)] = []
        }
        let box = Box()
        let finished = AsyncStream<Void>.makeStream()
        let task = recognizer.recognitionTask(with: request) { result, error in
            if let result {
                box.text = result.bestTranscription.formattedString
                onPartial(box.text)
                if result.isFinal {
                    // Each word's confidence is only filled in on the final result.
                    box.confidences = result.bestTranscription.segments.map { (Double($0.confidence), Double(max(1, $0.substring.count))) }
                    box.done = true
                    finished.continuation.finish()
                }
            }
            if let error { box.error = error; box.done = true; finished.continuation.finish() }
        }

        var buffersReceived = 0
        var loudest: Float = 0
        for await buffer in stream {
            buffersReceived += 1
            loudest = max(loudest, Self.peak(of: buffer))
            request.append(buffer)
        }
        request.endAudio()
        if buffersReceived == 0 || loudest < 0.003 {
            task.cancel()
            throw SpeechError.noAudio
        }
        // Wait for the final words, at most a few seconds.
        let timeout = Task { try? await Task.sleep(for: .seconds(6)); finished.continuation.finish() }
        for await _ in finished.stream {}
        timeout.cancel()
        if !box.done { task.finish() }
        if box.text.isEmpty, let error = box.error { throw error }
        lastConfidence = Self.summarise(box.confidences)
        return box.text
    }

    @available(macOS 26, *)
    private func resolveLocale() async throws -> Locale {
        if let locale { return locale }
        let candidates = [Locale.current, Locale(identifier: "en-GB"), Locale(identifier: "en-US")]
        for candidate in candidates {
            if let supported = await SpeechTranscriber.supportedLocale(equivalentTo: candidate) {
                locale = supported
                return supported
            }
        }
        throw SpeechError.unsupportedLanguage
    }

    @available(macOS 26, *)
    private func makeTranscriber() async throws -> SpeechTranscriber {
        let locale = try await resolveLocale()
        let transcriber = SpeechTranscriber(
            locale: locale,
            transcriptionOptions: [],
            reportingOptions: [.volatileResults],
            attributeOptions: [.transcriptionConfidence]
        )
        // Downloads the language model the first time; returns nil once it's installed.
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) {
            try await request.downloadAndInstall()
        }
        return transcriber
    }

    /// Feeds the audio stream to Apple's engine until the stream ends, then returns the final text.
    /// `onPartial` receives the words heard so far, for the live preview in the overlay.
    func transcribe(
        stream: AsyncStream<AVAudioPCMBuffer>,
        onPartial: @escaping (String) -> Void
    ) async throws -> String {
        lastConfidence = nil
        guard #available(macOS 26, *) else { return try await transcribeLegacy(stream: stream, onPartial: onPartial) }
        let transcriber = try await makeTranscriber()
        let analyzer = SpeechAnalyzer(modules: [transcriber])

        guard let targetFormat = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            throw SpeechError.noAudioFormat
        }

        // Collect results as they arrive.
        let resultsTask = Task { () throws -> (String, [(confidence: Double, weight: Double)]) in
            var finalText = ""
            var confidences: [(confidence: Double, weight: Double)] = []
            for try await result in transcriber.results {
                let text = String(result.text.characters)
                if result.isFinal {
                    finalText += text
                    onPartial(finalText)
                    for run in result.text.runs {
                        if let confidence = run.transcriptionConfidence {
                            confidences.append((confidence, Double(result.text[run.range].characters.count)))
                        }
                    }
                } else {
                    onPartial(finalText + text)
                }
            }
            return (finalText, confidences)
        }

        let (inputSequence, inputBuilder) = AsyncStream<AnalyzerInput>.makeStream()
        try await analyzer.start(inputSequence: inputSequence)

        // Convert the mic's audio to the format Apple's engine wants, and pass it along.
        var converter: AVAudioConverter?
        var buffersReceived = 0
        var loudest: Float = 0
        for await buffer in stream {
            buffersReceived += 1
            loudest = max(loudest, Self.peak(of: buffer))
            if converter == nil {
                converter = AVAudioConverter(from: buffer.format, to: targetFormat)
            }
            guard let converter, let converted = Self.convert(buffer, with: converter, to: targetFormat) else { continue }
            inputBuilder.yield(AnalyzerInput(buffer: converted))
        }

        // The key was released: finish up and wait for the last words.
        inputBuilder.finish()
        // No audio at all, or only near-silence: the mic isn't picking you up.
        if buffersReceived == 0 || loudest < 0.003 {
            resultsTask.cancel()
            throw SpeechError.noAudio
        }
        try await analyzer.finalizeAndFinishThroughEndOfInput()
        let (finalText, confidences) = try await resultsTask.value
        lastConfidence = Self.summarise(confidences)
        return finalText
    }

    /// Loudest sample in a buffer (0 = silence, 1 = maximum).
    private static func peak(of buffer: AVAudioPCMBuffer) -> Float {
        guard let channels = buffer.floatChannelData else { return 1 }
        let samples = channels[0]
        var loudest: Float = 0
        for index in 0..<Int(buffer.frameLength) {
            loudest = max(loudest, abs(samples[index]))
        }
        return loudest
    }

    private static func convert(
        _ buffer: AVAudioPCMBuffer,
        with converter: AVAudioConverter,
        to format: AVAudioFormat
    ) -> AVAudioPCMBuffer? {
        if buffer.format == format { return buffer }

        let ratio = format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 1024
        guard let output = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }

        var supplied = false
        var error: NSError?
        let status = converter.convert(to: output, error: &error) { _, inputStatus in
            if supplied {
                inputStatus.pointee = .noDataNow
                return nil
            }
            supplied = true
            inputStatus.pointee = .haveData
            return buffer
        }

        if status == .error || output.frameLength == 0 { return nil }
        return output
    }
}

// MARK: - Speech comparison (Developer options)

/// Apple's engine against Whisper on real dictations, to choose when Apple's engine is good enough on its own
/// (Yves, 11 Nov 2026, option C: Apple first, Whisper only when Apple's result looks weak). Recorded only with
/// developer options on, on this Mac, as numbers only: never the audio or the words.
struct SpeechSample: Codable {
    var date: Date
    /// Seconds from pressing the talk key to letting go.
    var seconds: Double
    var appleWords: Int
    var whisperWords: Int
    /// Apple's confidence, 0 to 1: average over the words and the least sure word. Nil if Apple gave none.
    var confidence: Double?
    var lowest: Double?
    /// How much Whisper disagreed with Apple: word edits needed to turn one into the other, divided by the longer
    /// one's word count. 0 = the same words, 1 = nothing in common.
    var disagreement: Double
    var pidgin: Bool
}

@MainActor
enum SpeechCompare {
    static var isOn: Bool {
        get { UserDefaults.standard.object(forKey: "speechCompare") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "speechCompare") }
    }

    static var samples: [SpeechSample] = Store.load([SpeechSample].self, from: "speech-compare.json") ?? []

    /// Records one dictation where both engines answered. Developer options only.
    static func record(apple: String, whisper: String, confidence: (mean: Double, low: Double)?, seconds: Double, pidgin: Bool) {
        guard Account.developerOptionsOn, isOn else { return }
        let a = words(apple), w = words(whisper)
        guard !a.isEmpty, !w.isEmpty else { return }
        samples.append(SpeechSample(date: Date(), seconds: seconds, appleWords: a.count, whisperWords: w.count,
                                    confidence: confidence?.mean, lowest: confidence?.low,
                                    disagreement: Double(editDistance(a, w)) / Double(max(a.count, w.count)), pidgin: pidgin))
        if samples.count > 3000 { samples.removeFirst(samples.count - 3000) }
        Store.saveInBackground(samples, to: "speech-compare.json")
        // Kept up to date in the folder it was last saved to (the project's Backups folder), so Claude can read
        // the latest numbers there without another Save.
        if let path = UserDefaults.standard.string(forKey: "speechCompareFolder") {
            _ = export(to: URL(fileURLWithPath: path, isDirectory: true))
        }
    }

    /// Why nothing is being recorded right now, or nil when it is. Shown under the Speech comparison row.
    static func blocker(state speechChoice: SpeechChoice) -> String? {
        if !Account.developerOptionsOn { return "Not recording: developer options are off." }
        if !isOn { return "Not recording: switched off." }
        if speechChoice != .whisper { return "Not recording: speech is set to Apple only, so Whisper doesn't run. Pick Whisper in AI and privacy." }
        if !WhisperCloud.isReady { return "Not recording: Whisper isn't connected (sign in again)." }
        if Account.shared.limitReached { return "Not recording: this week's cloud words are used up, so Whisper doesn't run." }
        return nil
    }

    static func clear() {
        samples = []
        Store.save(samples, to: "speech-compare.json")
    }

    /// Lower-case words, letters and digits only, so punctuation and capitals don't count as disagreement.
    nonisolated static func words(_ text: String) -> [String] {
        text.lowercased().split { !$0.isLetter && !$0.isNumber && $0 != "'" }.map(String.init)
    }

    nonisolated static func editDistance(_ a: [String], _ b: [String]) -> Int {
        if a.isEmpty { return b.count }
        if b.isEmpty { return a.count }
        var previous = Array(0...b.count)
        for i in 1...a.count {
            var current = [i] + Array(repeating: 0, count: b.count)
            for j in 1...b.count {
                current[j] = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1))
            }
            previous = current
        }
        return previous[b.count]
    }

    /// A short report: for each band of Apple's confidence, how many dictations and how much Whisper disagreed.
    static func report() -> String {
        let english = samples.filter { !$0.pidgin && $0.confidence != nil }
        let bands: [(String, ClosedRange<Double>)] = [("under 0.50", 0...0.4999), ("0.50 to 0.69", 0.5...0.6999), ("0.70 to 0.84", 0.7...0.8499),
                                                     ("0.85 to 0.94", 0.85...0.9499), ("0.95 and up", 0.95...1.0)]
        var lines = ["Speech comparison, \(samples.count) dictations (\(samples.filter(\.pidgin).count) Pidgin, left out below)",
                     "Apple confidence | dictations | median disagreement | share with disagreement over 0.15"]
        for (name, range) in bands {
            let band = english.filter { range.contains($0.confidence!) }.map(\.disagreement).sorted()
            guard !band.isEmpty else { lines.append("\(name) | 0 | - | -"); continue }
            let median = band[band.count / 2]
            let bad = Double(band.filter { $0 > 0.15 }.count) / Double(band.count)
            lines.append(String(format: "%@ | %d | %.2f | %.0f%%", name, band.count, median, bad * 100))
        }
        let none = samples.filter { !$0.pidgin && $0.confidence == nil }.count
        if none > 0 { lines.append("No confidence from Apple: \(none)") }
        return lines.joined(separator: "\n")
    }

    /// Saves the numbers and the report into a folder you pick (for example the project's Backups folder).
    static func export(to folder: URL) -> Bool {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        do {
            try encoder.encode(samples).write(to: folder.appendingPathComponent("speech-compare.json"))
            try report().write(to: folder.appendingPathComponent("speech-compare.txt"), atomically: true, encoding: .utf8)
            UserDefaults.standard.set(folder.path, forKey: "speechCompareFolder")
            return true
        } catch {
            return false
        }
    }
}
