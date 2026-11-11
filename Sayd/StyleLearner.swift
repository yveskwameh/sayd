import Foundation

/// Learns how you write, from your History on this Mac, and tells the AI in a few short lines (Pro, Yves 11 Nov 2026).
///
/// What it learns, per app: how long your messages usually are, whether you open with a greeting or end with a
/// sign-off, and whether you often undo or swap a style's result for what you said (then that style changes less in
/// that app). Across all apps: British or American spelling, from the words you actually say.
///
/// Nothing leaves this Mac except the short note that goes with each rewrite. The note never quotes what you said:
/// its examples are fixed ("Hi Sam,"), not taken from your dictations. Switch it off in Settings, Writing styles.
@MainActor
final class StyleLearner {
    static let shared = StyleLearner()

    /// On unless switched off in Settings, Writing styles. Only used on Pro.
    static var isOn: Bool {
        get { UserDefaults.standard.object(forKey: "learnStyle") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "learnStyle") }
    }

    /// What was learned for one app.
    struct AppHabits: Codable, Equatable {
        var dictations = 0
        var medianWords = 0
        var greetingShare = 0.0
        var signOffShare = 0.0
    }

    struct Profile: Codable, Equatable {
        var apps: [String: AppHabits] = [:]
        /// "british", "american" or nil when it isn't clear yet.
        var spelling: String?
        var dictations = 0
        var updated = Date.distantPast
    }

    /// How often a style's result was kept, undone or swapped for the original, per app and style.
    /// Key "<bundle id>|<style>". Counts only, never text.
    struct Signals: Codable, Equatable {
        var pasted = 0
        var undone = 0
    }

    private(set) var profile: Profile
    private var signals: [String: Signals]
    private var lastPaste: (key: String, at: Date)?
    private var running = false

    /// Below this many dictations in an app, Sayd hasn't learned enough about that app to say anything.
    static let enoughInApp = 8

    private init() {
        let d = UserDefaults.standard
        profile = d.data(forKey: "styleProfile").flatMap { try? JSONDecoder().decode(Profile.self, from: $0) } ?? Profile()
        signals = d.data(forKey: "styleSignals").flatMap { try? JSONDecoder().decode([String: Signals].self, from: $0) } ?? [:]
    }

    // MARK: The note for the AI

    /// A few lines for the AI about how this person writes in this app, or "" when there's nothing to say yet,
    /// learning is off, or they aren't on Pro.
    func note(for bundleID: String?, mode: WritingMode) -> String {
        guard Self.isOn, Account.shared.isPro, mode.usesAI else { return "" }
        var lines: [String] = []
        if let bundleID, let app = profile.apps[bundleID], app.dictations >= Self.enoughInApp {
            if app.medianWords > 0 && app.medianWords < 30 && mode != .pidgin {
                lines.append("In this app the speaker usually sends short messages (about \(app.medianWords) words). Keep a short one as one short paragraph, and only use a list when they clearly name three or more things.")
            } else if app.medianWords >= 120 {
                lines.append("In this app the speaker often dictates long messages. Lay long ones out in clear paragraphs.")
            }
            if app.greetingShare >= 0.4 {
                lines.append("When they open with a greeting (like \"Hi Sam,\"), put it on its own line.")
            }
            if app.signOffShare >= 0.4 {
                lines.append("When they end with a sign-off (like \"Thanks\"), put it on its own line at the end.")
            }
            if let s = signals["\(bundleID)|\(mode.rawValue)"], s.pasted >= 6, Double(s.undone) / Double(s.pasted) >= 0.3 {
                lines.append("They often undo this style's result in this app, so change as little as possible: keep their own words and order, and only fix fillers, repeats, corrections and punctuation.")
            }
        }
        switch profile.spelling {
        case "british": lines.append("Use British spelling (colour, organise, centre).")
        case "american": lines.append("Use American spelling (color, organize, center).")
        default: break
        }
        guard !lines.isEmpty else { return "" }
        return "\nHow this speaker writes (learned on their computer):\n" + lines.joined(separator: "\n")
    }

    // MARK: Signals from what you do with a result

    /// A dictation in an AI style was pasted into this app.
    func pasted(bundleID: String?, mode: WritingMode) {
        guard let bundleID, mode.usesAI else { lastPaste = nil; return }
        let key = "\(bundleID)|\(mode.rawValue)"
        signals[key, default: Signals()].pasted += 1
        lastPaste = (key, Date())
        saveSignals()
    }

    /// Undo or Original on the pill, right after a paste: the style missed.
    func undone() {
        guard let last = lastPaste, Date().timeIntervalSince(last.at) < 120 else { return }
        signals[last.key, default: Signals()].undone += 1
        lastPaste = nil
        saveSignals()
    }

    private func saveSignals() {
        UserDefaults.standard.set(try? JSONEncoder().encode(signals), forKey: "styleSignals")
    }

    /// Forget everything learned (Settings, Writing styles).
    func reset() {
        profile = Profile()
        signals = [:]
        UserDefaults.standard.removeObject(forKey: "styleProfile")
        UserDefaults.standard.removeObject(forKey: "styleSignals")
    }

    // MARK: Learning from History

    /// Reads the newest 1,000 dictations from the last 90 days, off the main thread, at most once an hour
    /// (or when `force`). Pidgin dictations count for length, greetings and sign-offs, but not for spelling.
    func learn(from history: [HistoryEntry], force: Bool = false) {
        guard Self.isOn, !running, force || Date().timeIntervalSince(profile.updated) > 3600 else { return }
        running = true
        let recent = Array(history.prefix(1000))
        Task.detached(priority: .utility) {
            let learned = Self.profile(from: recent)
            await MainActor.run {
                self.running = false
                self.profile = learned
                UserDefaults.standard.set(try? JSONEncoder().encode(learned), forKey: "styleProfile")
            }
        }
    }

    nonisolated static func profile(from history: [HistoryEntry]) -> Profile {
        let since = Date().addingTimeInterval(-90 * 86_400)
        let entries = history.filter { $0.date >= since }
        var byApp: [String: [HistoryEntry]] = [:]
        for entry in entries { if let id = entry.bundleID { byApp[id, default: []].append(entry) } }

        let greeting = try! NSRegularExpression(pattern: #"^\s*(?:hi|hey|hello|hiya|good (?:morning|afternoon|evening)|dear)\b"#, options: [.caseInsensitive])
        let signOff = try! NSRegularExpression(pattern: #"\b(?:thanks|thank you|cheers|best|regards|best regards|kind regards|talk soon|see you)[\s.,!]*$"#, options: [.caseInsensitive])
        func matches(_ regex: NSRegularExpression, _ text: String) -> Bool {
            regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
        }

        var profile = Profile()
        profile.dictations = entries.count
        for (id, list) in byApp {
            let words = list.map { $0.raw.split(whereSeparator: \.isWhitespace).count }.sorted()
            var habits = AppHabits()
            habits.dictations = list.count
            habits.medianWords = words.isEmpty ? 0 : words[words.count / 2]
            habits.greetingShare = Double(list.filter { matches(greeting, $0.raw) }.count) / Double(list.count)
            habits.signOffShare = Double(list.filter { matches(signOff, $0.raw) }.count) / Double(list.count)
            profile.apps[id] = habits
        }

        // Spelling: British and American forms of the same words, as the speaker's own words came out.
        let pairs: [(String, String)] = [
            ("colour", "color"), ("favourite", "favorite"), ("organise", "organize"), ("organised", "organized"),
            ("realise", "realize"), ("realised", "realized"), ("centre", "center"), ("analyse", "analyze"),
            ("behaviour", "behavior"), ("cancelled", "canceled"), ("travelling", "traveling"), ("apologise", "apologize"),
            ("prioritise", "prioritize"), ("optimise", "optimize"), ("customise", "customize"), ("licence", "license"),
        ]
        var british = 0, american = 0
        for entry in entries where entry.mode != .pidgin {
            let words = entry.raw.lowercased().split { !$0.isLetter }
            for word in words {
                if pairs.contains(where: { $0.0 == word }) { british += 1 }
                else if pairs.contains(where: { $0.1 == word }) { american += 1 }
            }
        }
        if british + american >= 3 {
            if Double(british) / Double(british + american) >= 0.75 { profile.spelling = "british" }
            else if Double(american) / Double(british + american) >= 0.75 { profile.spelling = "american" }
        }
        profile.updated = Date()
        return profile
    }

    // MARK: For Settings

    /// One line for Settings, Writing styles: what Sayd has learned so far, in plain words.
    func summary(appName: (String) -> String) -> String {
        let known = profile.apps.filter { $0.value.dictations >= Self.enoughInApp }
        var parts: [String] = []
        let short = known.filter { $0.value.medianWords > 0 && $0.value.medianWords < 30 }.map { appName($0.key) }.sorted()
        let long = known.filter { $0.value.medianWords >= 120 }.map { appName($0.key) }.sorted()
        if !short.isEmpty { parts.append("short messages in \(Self.list(short))") }
        if !long.isEmpty { parts.append("long messages in \(Self.list(long))") }
        let greets = known.filter { $0.value.greetingShare >= 0.4 }.map { appName($0.key) }.sorted()
        if !greets.isEmpty { parts.append("greetings in \(Self.list(greets))") }
        if let spelling = profile.spelling { parts.append("\(spelling == "british" ? "British" : "American") spelling") }
        guard !parts.isEmpty else {
            return "Sayd learns as you dictate. It needs about \(Self.enoughInApp) dictations in an app before it changes anything there."
        }
        return "Learned so far: " + parts.joined(separator: ", ") + "."
    }

    private static func list(_ names: [String]) -> String {
        let shown = Array(names.prefix(3))
        let more = names.count > 3 ? " and \(names.count - 3) more" : ""
        if shown.count <= 1 { return (shown.first ?? "") + more }
        if more.isEmpty { return shown.dropLast().joined(separator: ", ") + " and " + shown.last! }
        return shown.joined(separator: ", ") + more
    }
}
