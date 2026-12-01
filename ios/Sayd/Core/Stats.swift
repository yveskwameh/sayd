import Foundation

/// Numbers for Home and Progress, worked out from History on this iPhone. A port of Android's Stats.kt (itself the
/// Mac's Stats.swift): the same streak, week, XP and level rules. Built once per History change, never per frame.
struct Stats {
    static let dailyGoal = 1500
    private static let titles = ["New Voice", "Warming Up", "Clear Talker", "Steady Speaker", "Quick Thinker",
                                 "Smooth Talker", "Fluent Talker", "Smooth Speaker", "Voice Pro", "Word Wizard"]

    let history: [Store.Entry]
    let goal: Int
    private var wordsByDay: [Date: Int] = [:]
    let totalWords: Int
    let xp: Int
    let level: Int

    init(_ history: [Store.Entry], goal: Int = Stats.dailyGoal) {
        self.history = history
        self.goal = goal
        var total = 0
        var byDay: [Date: Int] = [:]
        for e in history {
            let w = Stats.words(e.text)
            byDay[Stats.dayStart(e.date), default: 0] += w
            total += w
        }
        wordsByDay = byDay
        totalWords = total
        xp = total + byDay.count * 50
        var lv = 1
        while xp >= Stats.xpFor(lv + 1) { lv += 1 }
        level = lv
    }

    var daysTalked: Int { wordsByDay.count }
    func wordsOn(_ day: Date) -> Int { wordsByDay[Stats.dayStart(day)] ?? 0 }
    var wordsToday: Int { wordsOn(Date()) }
    var goalProgress: Double { goal > 0 ? min(1, Double(wordsToday) / Double(goal)) : 0 }

    var streak: Int {
        var day = Stats.dayStart(Date())
        if wordsByDay[day] == nil { day = Stats.addDays(day, -1) }
        var n = 0
        while wordsByDay[day] != nil { n += 1; day = Stats.addDays(day, -1) }
        return n
    }

    var bestStreak: Int {
        var best = 0, run = 0
        var prev: Date?
        for d in wordsByDay.keys.sorted() {
            run = (prev.map { Stats.addDays($0, 1) == d } ?? false) ? run + 1 : 1
            best = max(best, run)
            prev = d
        }
        return best
    }

    /// Monday to Sunday of this week (or `weeksAgo` back), as the start of each day.
    func week(_ weeksAgo: Int = 0) -> [Date] {
        var cal = Calendar.current
        cal.firstWeekday = 2
        var monday = Stats.dayStart(Date())
        while cal.component(.weekday, from: monday) != 2 { monday = Stats.addDays(monday, -1) }
        monday = Stats.addDays(monday, -7 * weeksAgo)
        return (0..<7).map { Stats.addDays(monday, $0) }
    }

    struct Week {
        let words: Int
        let speakMinutes: Double
        let apps: Int
        let daily: [Int]
        let count: Int
        let measured: Bool
        /// Typing runs at about 40 words a minute. Talking is the time you spoke.
        var savedMinutes: Double { max(0, Double(words) / 40 - speakMinutes) }
        var pace: Int { speakMinutes > 0.05 ? Int(Double(words) / speakMinutes) : 0 }
    }

    func summary(_ weeksAgo: Int = 0) -> Week {
        let days = week(weeksAgo)
        let from = days[0], to = Stats.addDays(days[6], 1)
        let list = history.filter { $0.date >= from && $0.date < to }
        var words = 0
        var speak = 0.0
        for e in list {
            let w = Stats.words(e.text)
            words += w
            speak += (e.secs > 0 ? e.secs : Double(w) / 2.5) / 60
        }
        return Week(words: words, speakMinutes: speak, apps: Set(list.compactMap(\.app)).count,
                    daily: days.map { wordsOn($0) }, count: list.count, measured: list.contains { $0.secs > 0 })
    }

    var levelProgress: Double {
        let low = Stats.xpFor(level), high = Stats.xpFor(level + 1)
        return high > low ? Double(xp - low) / Double(high - low) : 0
    }
    var xpToNext: Int { Stats.xpFor(level + 1) - xp }
    var levelTitle: String { Stats.titles[min(level - 1, Stats.titles.count - 1)] }

    struct Badge: Identifiable { let title: String; let icon: String; let earned: Bool; let how: String; var id: String { title } }

    var badges: [Badge] {
        let cleanRun = history.contains { Stats.words($0.text) >= 60 && Stats.words($0.raw) == Stats.words($0.text) }
        let best = bestStreak
        return [
            Badge(title: "First words", icon: "hi_mic", earned: !history.isEmpty, how: "Your first dictation"),
            Badge(title: "7-day streak", icon: "hi_fire", earned: best >= 7, how: "Talk 7 days in a row"),
            Badge(title: "10k words", icon: "hi_medal", earned: totalWords >= 10_000, how: "Say 10,000 words"),
            Badge(title: "Zero fillers", icon: "hi_star", earned: cleanRun, how: "60 words without a stumble"),
            Badge(title: "30-day streak", icon: "hi_trophy", earned: best >= 30, how: "Talk 30 days in a row"),
            Badge(title: "100k words", icon: "hi_crown", earned: totalWords >= 100_000, how: "Say 100,000 words"),
        ]
    }

    static func words(_ text: String) -> Int { text.split(whereSeparator: \.isWhitespace).count }
    static func xpFor(_ level: Int) -> Int { level <= 1 ? 0 : Int(500 * pow(Double(level - 1), 1.4)) }
    static func dayStart(_ d: Date) -> Date { Calendar.current.startOfDay(for: d) }
    static func addDays(_ d: Date, _ n: Int) -> Date { Calendar.current.date(byAdding: .day, value: n, to: d) ?? d }
    /// "12m" or "1h 20m".
    static func duration(_ minutes: Double) -> String {
        let m = Int(minutes.rounded())
        return m < 60 ? "\(m)m" : "\(m / 60)h \(m % 60)m"
    }
}
