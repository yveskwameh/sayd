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

        final class Box: @unchecked Sendable { var text = ""; var done = false; var error: Error? }
        let box = Box()
        let finished = AsyncStream<Void>.makeStream()
        let task = recognizer.recognitionTask(with: request) { result, error in
            if let result {
                box.text = result.bestTranscription.formattedString
                onPartial(box.text)
                if result.isFinal { box.done = true; finished.continuation.finish() }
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
            attributeOptions: []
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
        guard #available(macOS 26, *) else { return try await transcribeLegacy(stream: stream, onPartial: onPartial) }
        let transcriber = try await makeTranscriber()
        let analyzer = SpeechAnalyzer(modules: [transcriber])

        guard let targetFormat = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber]) else {
            throw SpeechError.noAudioFormat
        }

        // Collect results as they arrive.
        let resultsTask = Task { () throws -> String in
            var finalText = ""
            for try await result in transcriber.results {
                let text = String(result.text.characters)
                if result.isFinal {
                    finalText += text
                    onPartial(finalText)
                } else {
                    onPartial(finalText + text)
                }
            }
            return finalText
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
        return try await resultsTask.value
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
