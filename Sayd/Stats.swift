import AppKit
import Foundation

/// Numbers for Home and Progress, worked out from your history on this Mac.
/// Everything that needs the whole history (word counts, active days, XP, level) is worked out once, here in
/// init, in a single pass (Yves, 9 Nov 2026: recounting every word on every redraw made the app lag).
/// AppState keeps one Stats and makes a new one only when the history or the daily goal changes.
struct Stats {
    let history: [HistoryEntry]
    let goal: Int
    private let calendar = Calendar.current

    /// Words in each dictation, as Sayd wrote it and as it was said, by dictation id.
    private let cleanedWords: [UUID: Int]
    private let rawWords: [UUID: Int]
    /// Words for each day that has any.
    private let wordsByDay: [Date: Int]
    private let activeDays: Set<Date>
    let totalWords: Int
    /// One point per word, plus 50 for every day you talked.
    let xp: Int
    let level: Int

    init(history: [HistoryEntry], goal: Int) {
        self.history = history
        self.goal = goal
        var cleaned: [UUID: Int] = [:], raw: [UUID: Int] = [:], byDay: [Date: Int] = [:]
        cleaned.reserveCapacity(history.count); raw.reserveCapacity(history.count)
        var total = 0
        let cal = Calendar.current
        for entry in history {
            let c = Self.words(entry.cleaned)
            cleaned[entry.id] = c
            raw[entry.id] = Self.words(entry.raw)
            byDay[cal.startOfDay(for: entry.date), default: 0] += c
            total += c
        }
        cleanedWords = cleaned
        rawWords = raw
        wordsByDay = byDay
        activeDays = Set(byDay.keys)
        totalWords = total
        xp = total + byDay.count * 50
        var lv = 1
        while xp >= Self.xpFor(level: lv + 1) { lv += 1 }
        level = lv
    }

    static func words(_ text: String) -> Int {
        text.split { $0.isWhitespace || $0.isNewline }.count
    }

    /// Words in one dictation (from the counts above when it's in this history).
    func words(of entry: HistoryEntry) -> Int { cleanedWords[entry.id] ?? Self.words(entry.cleaned) }
    private func rawWords(of entry: HistoryEntry) -> Int { rawWords[entry.id] ?? Self.words(entry.raw) }

    // MARK: Days

    func words(on day: Date) -> Int { wordsByDay[calendar.startOfDay(for: day)] ?? 0 }

    var wordsToday: Int { words(on: Date()) }
    var goalProgress: Double { goal > 0 ? min(Double(wordsToday) / Double(goal), 1) : 0 }

    /// Days in a row with at least one dictation, counting today or yesterday as the latest.
    var streak: Int {
        let days = activeDays
        var day = calendar.startOfDay(for: Date())
        if !days.contains(day) { day = calendar.date(byAdding: .day, value: -1, to: day)! }
        var count = 0
        while days.contains(day) {
            count += 1
            day = calendar.date(byAdding: .day, value: -1, to: day)!
        }
        return count
    }

    var bestStreak: Int {
        let days = activeDays.sorted()
        var best = 0, run = 0
        var previous: Date?
        for day in days {
            if let previous, calendar.date(byAdding: .day, value: 1, to: previous) == day { run += 1 } else { run = 1 }
            best = max(best, run)
            previous = day
        }
        return best
    }

    /// Monday to Sunday of the week `weeksAgo` weeks back.
    func week(_ weeksAgo: Int = 0) -> [Date] {
        var cal = calendar
        cal.firstWeekday = 2
        let today = cal.startOfDay(for: Date())
        let start = cal.dateInterval(of: .weekOfYear, for: today)!.start
        let monday = cal.date(byAdding: .weekOfYear, value: -weeksAgo, to: start)!
        return (0..<7).map { cal.date(byAdding: .day, value: $0, to: monday)! }
    }

    func entries(in days: [Date]) -> [HistoryEntry] {
        guard let first = days.first, let last = days.last,
              let end = calendar.date(byAdding: .day, value: 1, to: last) else { return [] }
        return history.filter { $0.date >= first && $0.date < end }
    }

    // MARK: A week in numbers

    struct Week {
        var words = 0
        var speakMinutes = 0.0
        var removed = 0
        var apps = 0
        var daily: [Int] = []
        var savedMinutes: Double {
            // Typing runs at about 40 words a minute. Talking is the time you actually spoke.
            max(0, Double(words) / 40 - speakMinutes)
        }
        var pace: Int { speakMinutes > 0.05 ? Int(Double(words) / speakMinutes) : 0 }
        var fillersPerMinute: Double { speakMinutes > 0.05 ? Double(removed) / speakMinutes : 0 }
    }

    func summary(_ weeksAgo: Int = 0) -> Week {
        let days = week(weeksAgo)
        let list = entries(in: days)
        var w = Week()
        for entry in list {
            let cleaned = words(of: entry)
            w.words += cleaned
            w.removed += max(0, rawWords(of: entry) - cleaned)
            // Older entries have no recorded speaking time, so estimate from typical talking speed.
            w.speakMinutes += (entry.speakSeconds ?? Double(cleaned) / 2.5) / 60
        }
        w.apps = Set(list.compactMap { $0.appName }).count
        w.daily = days.map { words(on: $0) }
        return w
    }

    // MARK: Levels

    /// Each level needs a bit more than the last.
    static func xpFor(level: Int) -> Int { level <= 1 ? 0 : Int(500 * pow(Double(level - 1), 1.4)) }

    var levelProgress: Double {
        let low = Self.xpFor(level: level), high = Self.xpFor(level: level + 1)
        return high > low ? Double(xp - low) / Double(high - low) : 0
    }

    var xpToNext: Int { Self.xpFor(level: level + 1) - xp }

    var levelTitle: String {
        let titles = ["New Voice", "Warming Up", "Clear Talker", "Steady Speaker", "Quick Thinker",
                      "Smooth Talker", "Fluent Talker", "Smooth Speaker", "Voice Pro", "Word Wizard"]
        return titles[min(level - 1, titles.count - 1)]
    }

// MARK: Badges

    struct Badge: Identifiable {
        let id: String
        let title: String
        let icon: String
        let earned: Bool
    }

    var badges: [Badge] {
        let cleanRun = history.contains { words(of: $0) >= 60 && rawWords(of: $0) == words(of: $0) }
        return [
            Badge(id: "first", title: "First words", icon: "hi-mic", earned: !history.isEmpty),
            Badge(id: "week", title: "7-day streak", icon: "hi-fire", earned: bestStreak >= 7),
            Badge(id: "10k", title: "10k words", icon: "hi-medal", earned: totalWords >= 10_000),
            Badge(id: "zero", title: "Zero fillers", icon: "hi-star", earned: cleanRun),
            Badge(id: "month", title: "30-day streak", icon: "hi-trophy", earned: bestStreak >= 30),
            Badge(id: "100k", title: "100k words", icon: "hi-crown", earned: totalWords >= 100_000),
        ]
    }

    /// The filler you say most this week, if any.
    func topFillers(_ weeksAgo: Int = 0) -> [(word: String, count: Int)] {
        let fillers = ["um", "uh", "erm", "like", "so", "you know", "basically", "actually"]
        var counts: [String: Int] = [:]
        for entry in entries(in: week(weeksAgo)) {
            let raw = " " + entry.raw.lowercased().replacingOccurrences(of: ",", with: " ") + " "
            for filler in fillers {
                let n = raw.components(separatedBy: " \(filler) ").count - 1
                if n > 0 { counts[filler, default: 0] += n }
            }
        }
        return counts.sorted { $0.value > $1.value }.prefix(3).map { ($0.key, $0.value) }
    }
}

/// Real app icons for history rows, looked up once and kept.
@MainActor
enum AppIcons {
    private static var cache: [String: NSImage] = [:]
    /// Apps that aren't on this Mac, so History doesn't search for them again on every redraw.
    private static var missing: Set<String> = []

    static func icon(bundleID: String?, name: String?) -> NSImage? {
        if let bundleID, bundleID.hasPrefix("site:") {
            let domain = String(bundleID.dropFirst(5))
            return SiteIcons.icon(domain: domain, logo: Sites.logo(forDomain: domain))
        }
        let key = bundleID ?? name ?? ""
        guard !key.isEmpty else { return nil }
        if let hit = cache[key] { return hit }
        if missing.contains(key) { return nil }
        var url: URL?
        if let bundleID { url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleID) }
        if url == nil, let name {
            for folder in ["/Applications", "/System/Applications", "/System/Applications/Utilities"] {
                let candidate = URL(fileURLWithPath: "\(folder)/\(name).app")
                if FileManager.default.fileExists(atPath: candidate.path) { url = candidate; break }
            }
        }
        guard let url else { missing.insert(key); return nil }
        let image = NSWorkspace.shared.icon(forFile: url.path)
        cache[key] = image
        return image
    }
}
