import AVFoundation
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
/// when the retry works, when you delete it, or after 24 hours. Not part of History, so it never counts in your stats.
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
    static let keepSeconds: TimeInterval = 24 * 3_600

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
