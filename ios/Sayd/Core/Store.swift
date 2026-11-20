import Foundation

/// A word for the spelling hint and the Dictionary, the Mac's type (Store.swift on app). The iPhone keeps only `word`
/// filled in for now, like Android.
struct DictionaryEntry: Codable, Identifiable, Hashable {
    var id = UUID()
    var word: String
    var heardAs: [String] = []
    var learned: Bool? = nil
}

/// What the app keeps on this iPhone, a port of Android's Store.kt with the same keys and defaults.
/// It lives in the App Group, so the keyboard reads the style and the session state from the same place.
/// The sign-in token is the one exception: it stays in the Keychain (KeychainStore).
enum Store {
    static let defaults = UserDefaults(suiteName: SaydShared.appGroup) ?? .standard
    private static let tokenAccount = "sayd.session"

    // MARK: Sign-in

    static var token: String? { KeychainStore.get(tokenAccount) }
    static var email: String? { defaults.string(forKey: "email") }
    static func setToken(_ token: String?, email: String?) {
        if let token { KeychainStore.set(token, for: tokenAccount) } else { KeychainStore.delete(tokenAccount) }
        defaults.set(email, forKey: "email")
    }

    // MARK: Styles

    static var mode: String {
        get { defaults.string(forKey: "mode") ?? "polish" }
        set { defaults.set(newValue, forKey: "mode") }
    }

    /// The style each app keeps, keyed by the app's name as the keyboard sees it.
    static var appStyles: [String: String] {
        get { defaults.dictionary(forKey: "appStyles") as? [String: String] ?? [:] }
        set { defaults.set(newValue, forKey: "appStyles") }
    }
    static func setAppStyle(_ app: String, _ mode: String?) {
        var s = appStyles
        s[app] = mode
        appStyles = s
    }
    static func styleFor(_ app: String?) -> String { app.flatMap { appStyles[$0] } ?? mode }

    // MARK: Setup and settings

    static var setupDone: Bool {
        get { defaults.bool(forKey: "setupDone2") }
        set { defaults.set(newValue, forKey: "setupDone2") }
    }
    static var appearance: String {
        get { defaults.string(forKey: "appearance") ?? "system" }
        set { defaults.set(newValue, forKey: "appearance") }
    }
    static var shareCrashReports: Bool {
        get { defaults.object(forKey: "shareCrashReports") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "shareCrashReports") }
    }
    static var goal: Int {
        get { defaults.object(forKey: "dailyGoal") as? Int ?? 1500 }
        set { defaults.set(newValue, forKey: "dailyGoal") }
    }
    /// How long a session waits between dictations before it ends: 5, 15 or 60 minutes (15 by default).
    static var sessionMinutes: Int {
        get { defaults.object(forKey: "sessionMinutes") as? Int ?? 15 }
        set { defaults.set(newValue, forKey: "sessionMinutes") }
    }
    static var dictionary: [String] {
        get { defaults.stringArray(forKey: "dictionary") ?? [] }
        set { defaults.set(newValue.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }, forKey: "dictionary") }
    }
    static var dictionaryEntries: [DictionaryEntry] { dictionary.map { DictionaryEntry(word: $0) } }

    // MARK: History

    /// One dictation, the same fields as Android's Store.Entry. `time` is milliseconds, like Android.
    struct Entry: Codable, Hashable, Identifiable {
        var time: Int64
        var app: String?
        var mode: String
        var raw: String
        var text: String
        var how: String
        var engine: String
        var secs: Double = 0
        var id: Int64 { time }
        var date: Date { Date(timeIntervalSince1970: Double(time) / 1000) }
    }

    private static var historyURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SaydShared.appGroup)?.appending(path: "history.json")
    }

    static var history: [Entry] {
        guard let url = historyURL, let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([Entry].self, from: data)) ?? []
    }
    private static func saveHistory(_ list: [Entry]) {
        guard let url = historyURL, let data = try? JSONEncoder().encode(list) else { return }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    /// Newest first, kept to the last 500, like Android.
    static func add(_ e: Entry) { saveHistory(Array(([e] + history).prefix(500))) }
    static func removeEntry(_ time: Int64) { saveHistory(history.filter { $0.time != time }) }
    static func clearHistory() { saveHistory([]) }

    // MARK: A dictation that didn't go through

    /// Kept for 24 hours so Try again in History can send it again.
    struct Failed: Codable, Hashable { var app: String?; var mode: String; var reason: String; var time: Int64 }

    private static var failedURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: SaydShared.appGroup)?.appending(path: "failed.wav")
    }
    static func saveFailed(_ wav: Data, _ f: Failed) {
        guard let url = failedURL else { return }
        try? wav.write(to: url, options: .atomic)
        defaults.set(try? JSONEncoder().encode(f), forKey: "failed")
    }
    static var failed: (Failed, Data)? {
        guard let raw = defaults.data(forKey: "failed"), let f = try? JSONDecoder().decode(Failed.self, from: raw),
              let url = failedURL, let wav = try? Data(contentsOf: url) else { return nil }
        if Int64(Date().timeIntervalSince1970 * 1000) - f.time > 24 * 3_600_000 { clearFailed(); return nil }
        return (f, wav)
    }
    static func clearFailed() {
        defaults.removeObject(forKey: "failed")
        if let url = failedURL { try? FileManager.default.removeItem(at: url) }
    }

    static func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
}
