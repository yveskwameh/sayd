import AVFoundation
import AppKit
import Foundation

/// One word in your personal dictionary.
/// `word` is how it should be written. `heardAs` are the wrong versions speech recognition tends to produce.
struct DictionaryEntry: Codable, Identifiable, Hashable {
    var id = UUID()
    var word: String
    var heardAs: [String]
    /// Added by Sayd from your dictations (WordLearner), not typed in. Nil on words you added.
    var learned: Bool? = nil
}

/// One past dictation.
struct HistoryEntry: Codable, Identifiable, Hashable {
    var id = UUID()
    var date: Date
    var raw: String
    var cleaned: String
    var appName: String?
    var mode: WritingMode?
    /// Seconds from letting go of the key to the text being pasted.
    var seconds: Double?
    /// Which AI wrote it, e.g. "Groq, llama-3.3-70b-versatile".
    var engine: String?
    /// The app's bundle ID, so History can show its real icon.
    var bundleID: String?
    /// How long you spoke, for pace and fillers per minute.
    var speakSeconds: Double?
}

/// Saves small JSON files in ~/Library/Application Support/Sayd.
/// Everything stays on this Mac.
enum Store {
    static let historyLimit = 5000

    static var folder: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let url = base.appendingPathComponent("Sayd", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func load<T: Decodable>(_ type: T.Type, from file: String) -> T? {
        let url = folder.appendingPathComponent(file)
        guard let data = try? Data(contentsOf: url) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(type, from: data)
    }

    /// One queue, so saves land in order; the newest list always wins.
    private static let saving = DispatchQueue(label: "sayd.store.save", qos: .utility)

    /// Like save, but off the main thread, for big files like the history (written after every dictation).
    static func saveInBackground<T: Encodable & Sendable>(_ value: T, to file: String) {
        saving.async { save(value, to: file) }
    }

    static func save<T: Encodable>(_ value: T, to file: String) {
        let url = folder.appendingPathComponent(file)
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? encoder.encode(value) else { return }
        try? data.write(to: url, options: .atomic)
    }

    // MARK: Cleanup settings (UserDefaults)

    static func loadCleanup() -> CleanupOptions {
        guard let data = UserDefaults.standard.data(forKey: "cleanupOptions"),
              let options = try? JSONDecoder().decode(CleanupOptions.self, from: data) else {
            return CleanupOptions()
        }
        return options
    }

    static func saveCleanup(_ options: CleanupOptions) {
        if let data = try? JSONEncoder().encode(options) {
            UserDefaults.standard.set(data, forKey: "cleanupOptions")
        }
    }
}


/// A dictation that didn't go through (speech to text failed or took too long). Kept so it can be tried again
/// without saying it again: the recording sits on this Mac only, in Application Support/Sayd/Failed, and is deleted
/// when the retry works or when you delete it (kept however long, since 3 Dec 2026; was 24 hours). Not part of
/// History, so it never counts in your stats.
struct FailedDictation: Codable, Identifiable, Hashable {
    var id = UUID()
    var date: Date
    var appName: String?
    var bundleID: String?
    var mode: WritingMode
    /// What went wrong, in plain words ("That took too long").
    var reason: String
    /// How long you spoke.
    var speakSeconds: Double?
    /// Words Apple's engine heard before it failed, so you can tell which dictation it is. Often empty.
    var heard: String
    /// The recording's file name in the Failed folder: 16 kHz mono, 16-bit samples.
    var audioFile: String?
}

enum FailedStore {
    static var folder: URL {
        let url = Store.folder.appendingPathComponent("Failed", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func loadList() -> [FailedDictation] { Store.load([FailedDictation].self, from: "failed.json") ?? [] }
    static func saveList(_ list: [FailedDictation]) { Store.save(list, to: "failed.json") }

    static func saveAudio(_ samples: [Int16]) -> String? {
        let name = UUID().uuidString + ".pcm"
        let data = samples.withUnsafeBufferPointer { Data(buffer: $0) }
        do {
            try data.write(to: folder.appendingPathComponent(name), options: .atomic)
            return name
        } catch {
            return nil
        }
    }

    static func loadAudio(_ name: String) -> [Int16]? {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent(name)), !data.isEmpty else { return nil }
        return data.withUnsafeBytes { Array($0.bindMemory(to: Int16.self)) }
    }

    static func deleteAudio(_ name: String?) {
        guard let name else { return }
        try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
    }

    /// Every recording file in the folder, to remove any that no longer belong to a failed dictation.
    static func audioFiles() -> [String] {
        (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    }

    /// The recording as the float buffers Apple's speech engine reads.
    static func stream(_ samples: [Int16]) -> AsyncStream<AVAudioPCMBuffer> {
        AsyncStream { continuation in
            guard let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16_000, channels: 1, interleaved: false) else {
                continuation.finish()
                return
            }
            var start = 0
            while start < samples.count {
                let count = min(4_096, samples.count - start)
                if let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)),
                   let channel = buffer.floatChannelData?[0] {
                    for index in 0..<count { channel[index] = Float(samples[start + index]) / 32_768 }
                    buffer.frameLength = AVAudioFrameCount(count)
                    continuation.yield(buffer)
                }
                start += count
            }
            continuation.finish()
        }
    }
}

/// The recording of each dictation that went through, kept on this Mac only so it can be played and saved from
/// History (Yves, 3 Dec 2026; the same idea as the phones' Recordings). Squeezed to AAC (.m4a, about 0.25 MB a
/// minute) in Application Support/Sayd/Recordings, named by the History entry's id. Kept 30 days by default
/// (Settings › AI and privacy › Keep recordings for). Never sent anywhere to be stored.
enum RecordingStore {
    static var folder: URL {
        let url = Store.folder.appendingPathComponent("Recordings", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func url(_ id: UUID) -> URL { folder.appendingPathComponent(id.uuidString + ".m4a") }
    static func has(_ id: UUID) -> Bool { FileManager.default.fileExists(atPath: url(id).path) }

    /// Days to keep them: 7, 30 (default), -1 until deleted, 0 never.
    static var keepDays: Int {
        get { UserDefaults.standard.object(forKey: "keepRecordings") as? Int ?? 30 }
        set { UserDefaults.standard.set(newValue, forKey: "keepRecordings") }
    }

    /// Writes a dictation's recording, off the main thread. `samples` are 16 kHz mono 16-bit.
    static func save(_ samples: [Int16], id: UUID) {
        guard keepDays != 0, samples.count >= 8_000 else { return }
        DispatchQueue.global(qos: .utility).async {
            let tmp = folder.appendingPathComponent(id.uuidString + ".tmp.m4a")
            do {
                try write(samples, to: tmp)
                try? FileManager.default.removeItem(at: url(id))
                try FileManager.default.moveItem(at: tmp, to: url(id))
            } catch {
                try? FileManager.default.removeItem(at: tmp)
                debugLog("Sayd: couldn't keep the recording:", error)
            }
        }
    }

    /// Its own function, so the file is closed before it's moved.
    private static func write(_ samples: [Int16], to out: URL) throws {
        guard let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true) else { return }
        let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 16_000.0,
                                       AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32_000]
        let file = try AVAudioFile(forWriting: out, settings: settings, commonFormat: .pcmFormatInt16, interleaved: true)
        var start = 0
        while start < samples.count {
            let count = min(16_384, samples.count - start)
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)),
                  let channel = buffer.int16ChannelData?[0] else { return }
            samples.withUnsafeBufferPointer { src in
                channel.update(from: src.baseAddress! + start, count: count)
            }
            buffer.frameLength = AVAudioFrameCount(count)
            try file.write(from: buffer)
            start += count
        }
    }

    static func delete(_ id: UUID) { try? FileManager.default.removeItem(at: url(id)) }

    static func deleteAll() {
        for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
        }
    }

    /// Removes recordings past the keep time, and any whose dictation is no longer in History.
    static func prune(_ history: [HistoryEntry]) {
        let keep = keepDays
        let byID = Dictionary(history.map { ($0.id.uuidString, $0.date) }, uniquingKeysWith: { a, _ in a })
        DispatchQueue.global(qos: .utility).async {
            let cutoff = keep > 0 ? Date().addingTimeInterval(-Double(keep) * 86_400) : nil
            for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] where !name.contains(".tmp.") {
                let id = String(name.prefix(while: { $0 != "." }))
                let date = byID[id]
                if keep == 0 || date == nil || (cutoff != nil && date! < cutoff!) {
                    try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
                }
            }
        }
    }

    static var bytesUsed: Int64 {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        return names.reduce(Int64(0)) { sum, name in
            let size = (try? FileManager.default.attributesOfItem(atPath: folder.appendingPathComponent(name).path))?[.size] as? NSNumber
            return sum + (size?.int64Value ?? 0)
        }
    }

    /// Where `wav(for:)` puts a failed dictation's WAV, if it has made it already.
    static func wavIfMade(for failed: FailedDictation) -> URL? {
        guard let file = failed.audioFile else { return nil }
        return FileManager.default.temporaryDirectory.appendingPathComponent(file.replacingOccurrences(of: ".pcm", with: ".wav"))
    }

    /// A failed dictation's raw samples as a WAV in the temporary folder, so it can be played or saved.
    static func wav(for failed: FailedDictation) -> URL? {
        guard let file = failed.audioFile, let samples = FailedStore.loadAudio(file) else { return nil }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(file.replacingOccurrences(of: ".pcm", with: ".wav"))
        if !FileManager.default.fileExists(atPath: url.path) {
            var d = Data()
            func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
            func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
            let bytes = UInt32(samples.count * 2)
            d.append("RIFF".data(using: .ascii)!); u32(36 + bytes); d.append("WAVE".data(using: .ascii)!)
            d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(16_000); u32(32_000); u16(2); u16(16)
            d.append("data".data(using: .ascii)!); u32(bytes)
            samples.withUnsafeBufferPointer { d.append(Data(buffer: $0)) }
            guard (try? d.write(to: url)) != nil else { return nil }
        }
        return url
    }

    /// Copies a recording to Downloads as "Sayd 2026-12-03 at 20.41.05.m4a" and shows it in Finder.
    static func saveToDownloads(_ source: URL, date: Date) -> Bool {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd 'at' HH.mm.ss"
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let dst = downloads.appendingPathComponent("Sayd " + f.string(from: date) + "." + source.pathExtension)
        try? FileManager.default.removeItem(at: dst)
        do {
            try FileManager.default.copyItem(at: source, to: dst)
            NSWorkspace.shared.activateFileViewerSelecting([dst])
            return true
        } catch {
            return false
        }
    }

    /// "1:05" or "11:02" for a length in seconds.
    static func length(_ secs: Double) -> String {
        let s = max(0, Int(secs))
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}
