import Foundation

/// One word in your personal dictionary.
/// `word` is how it should be written. `heardAs` are the wrong versions speech recognition tends to produce.
struct DictionaryEntry: Codable, Identifiable, Hashable {
    var id = UUID()
    var word: String
    var heardAs: [String]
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
