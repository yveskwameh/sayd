import SwiftUI

/// Home, ported from Android's Home.kt (design D): this week's words, the history card, the style pill, Recent,
/// the streak card with level, and Dictionary as one row. iPhone difference: no update card (the App Store updates
/// Sayd), and the health card names the keyboard and Full Access instead of typing and battery.
struct HomeScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let onOpenHistory: () -> Void
    let onOpenEntry: (Int64) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Wordmark(color: c.ink, height: 24)
                    Spacer()
                    Text(state.isPro ? state.planTitle : "Free plan").sayd(13, c.accentText, .semibold)
                        .padding(.horizontal, 14).frame(minHeight: 44)
                        .background(c.accentSoft, in: Capsule())
                        .tap("See your plan") { state.openDetail(.account) }
                }
                .padding(.leading, 4).padding(.top, 12)
                HealthCard(state: state)
                WeekBlock(state: state).padding(.top, 16)
                TapeCard(state: state, onOpen: onOpenHistory).padding(.top, 18)
                Label2("Sayd writes in").padding(.leading, 4).padding(.bottom, 8).padding(.top, 20)
                StylePill(mode: state.mode) { state.pickMode($0) }
                RecentStack(state: state, onOpen: onOpenEntry).padding(.top, 22)
                StreakCard(stats: state.stats) { state.openDetail(.progress) }.padding(.top, 28)
                DictionaryRow(state: state).padding(.top, 12)
                Spacer().frame(height: 120)
            }
            .padding(.horizontal, 16)
        }
        .scrollIndicators(.hidden)
        .background(c.bg)
    }
}

private struct WeekBlock: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        let w = state.stats.summary()
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Label2("This week")
                Spacer()
                HStack(spacing: 4) {
                    Text("Progress").sayd(13.5, c.accentText, .semibold)
                    Hi("hi_arrow", c.accentText, 16)
                }
                .padding(.leading, 8).frame(minHeight: 48)
                .tap("Open Progress") { state.openDetail(.progress) }
            }
            HStack(alignment: .lastTextBaseline, spacing: 10) {
                Text(w.words.formatted()).sayd(52, c.ink, serif: true)
                Text("words said").sayd(14, c.muted)
            }
            if !state.isPro { Text("\(state.cloudLeft.formatted()) cloud words left this week on Free").sayd(13, c.muted) }
            HStack(spacing: 8) {
                MiniStat(value: Stats.duration(w.savedMinutes), label: "saved")
                if w.measured { MiniStat(value: "\(w.pace)", label: "words/min") }
                else { MiniStat(value: "\(w.count)", label: w.count == 1 ? "dictation" : "dictations") }
                MiniStat(value: "\(w.apps)", label: w.apps == 1 ? "app" : "apps")
            }
            .padding(.top, 12)
        }
        .padding(.leading, 4)
    }
}

private struct MiniStat: View {
    @Environment(\.c) var c
    let value: String, label: String
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value).sayd(18, c.ink, .semibold).lineLimit(1)
            Text(label).sayd(12, c.muted).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(c.sunken, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct DictionaryRow: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        let n = state.dictionary.count
        HStack(spacing: 12) {
            Hi("hi_dictionary", c.accentText, 19).frame(width: 38, height: 38).background(c.accentSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            VStack(alignment: .leading, spacing: 0) {
                Text("Dictionary").sayd(15, c.ink, .semibold)
                Text(n == 0 ? "Add names Sayd should spell your way" : "\(n.formatted()) \(n == 1 ? "word" : "words") Sayd spells your way").sayd(13, c.muted)
            }
            Spacer()
            Hi("hi_arrow", c.muted, 18)
        }
        .padding(.horizontal, 14).padding(.vertical, 10).frame(minHeight: 64)
        .surfaceCard(c, radius: 20)
        .tap("Open Dictionary", scale: 0.98) { state.openDetail(.dictionary) }
    }
}

/// The history window (A's tape).
struct TapeCard: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let onOpen: () -> Void
    var body: some View {
        TapePeek(state: state)
            .padding(.horizontal, 20).padding(.vertical, 18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(c.hero, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
            .background(GeometryReader { g in Color.clear.preference(key: TapeFrameKey.self, value: g.frame(in: .global)) })
            .tap("Your history, \(state.history.count) dictations. Opens History", scale: 0.98, onOpen)
    }
}

struct TapePeek: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @State private var grow: CGFloat = 1

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Hi("hi_history", c.heroAccent, 18)
                Label2("Your history", color: c.heroAccent)
                Spacer()
                Text("See all").sayd(13, c.onHeroMuted, .semibold)
                Hi("hi_arrow", c.onHeroMuted, 16)
            }
            if let latest = state.history.first {
                let today = Stats.dayStart(Date())
                let todays = state.history.filter { Stats.dayStart($0.date) == today }
                let apps = Array(NSOrderedSet(array: todays.map { appName($0.app) })) as? [String] ?? []
                Text(todays.isEmpty ? "Nothing yet today" : todays.count == 1 ? "1 dictation today" : "\(todays.count) dictations today")
                    .sayd(16, c.onHero, line: 22).lineLimit(1).padding(.top, 12)
                Text(apps.isEmpty ? "Last one \(time(latest.time)) in \(appName(latest.app))"
                     : apps.count <= 2 ? "In \(andList(apps)). Last at \(time(latest.time))"
                     : "In \(apps[0]), \(apps[1]) and \(apps.count - 2) more. Last at \(time(latest.time))")
                    .sayd(12.5, c.onHeroMuted).lineLimit(1).padding(.top, 2)
            } else {
                Text("Everything you say lands here, next to what Sayd wrote.").sayd(15, c.onHero, line: 21).padding(.top, 12)
            }
            let rows = state.history.prefix(3).map { blocksFor($0.text) }
            let shown: [[(CGFloat, Bool)]] = rows.isEmpty
                ? [[(22, false), (34, true), (12, false), (40, false), (18, false)], [(30, false), (16, false), (44, true), (20, false)]]
                : Array(rows)
            VStack(alignment: .leading, spacing: 9) {
                ForEach(shown.indices, id: \.self) { i in
                    let isNew = i == 0 && state.justAdded != 0 && state.history.first?.time == state.justAdded
                    WordRow(blocks: shown[i]).scaleEffect(x: isNew ? grow : 1, y: 1, anchor: .leading).opacity(isNew ? grow : 1)
                }
            }
            .padding(.top, 14)
            if !state.history.isEmpty {
                let n = state.history.count
                Text("\(n.formatted()) \(n == 1 ? "dictation" : "dictations") · \(state.stats.totalWords.formatted()) words in all")
                    .sayd(12.5, c.onHeroMuted).padding(.top, 14)
            }
        }
        .task(id: state.justAdded) {
            guard state.justAdded != 0 else { return }
            grow = 0
            try? await Task.sleep(for: .milliseconds(450))
            animate(.smooth(600)) { grow = 1 }
        }
    }
}

/// B's Recent: three cards that stack or spread out. A dictation that just landed drops onto the top.
private struct RecentStack: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let onOpen: (Int64) -> Void
    @State private var spread = false
    @State private var drop: CGFloat = 1

    var body: some View {
        let items = Array(state.history.prefix(3))
        let landed = state.justAdded != 0 && items.first?.time == state.justAdded
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Label2(landed && state.history.count == 1 ? "Your first one is on top" : "Recent")
                Spacer()
                if items.count > 1 { TextLink(spread ? "Stack" : "Spread out") { animate(.springy(0.85, 300)) { spread.toggle() } } }
            }
            .padding(.horizontal, 4).frame(minHeight: 44)
            if items.isEmpty {
                Text("What you say lands here. Tap the mic and talk, or switch to the Sayd keyboard in any app.")
                    .sayd(14, c.muted, line: 20).padding(18).frame(maxWidth: .infinity, alignment: .leading)
                    .card(c.sunken).padding(.top, 8)
            } else {
                let fills = [c.surface, c.accentSoft, c.sunken]
                ZStack(alignment: .top) {
                    ForEach(Array(items.enumerated()).reversed(), id: \.element.time) { i, e in
                        VStack(alignment: .leading, spacing: 3) {
                            Text("\(appName(e.app)) · \(time(e.time)) · \(Writer.shortTitle(e.mode))").sayd(12.5, c.muted)
                            Text(e.text.components(separatedBy: "\n").first ?? "").sayd(15, c.ink).lineLimit(1)
                        }
                        .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 74, maxHeight: 74, alignment: .leading)
                        .card(fills[i])
                        .scaleEffect(spread ? 1 : 1 - CGFloat(i) * 0.05)
                        .offset(y: (spread ? CGFloat(i) * 82 : CGFloat(i) * 12) - (i == 0 && landed ? (1 - drop) * 36 : 0))
                        .opacity(i == 0 && landed ? drop : 1)
                        .tap("Open in History", scale: 0.98) { onOpen(e.time) }
                    }
                }
                .frame(height: spread ? CGFloat(items.count * 82) : 100, alignment: .top)
                .padding(.top, 8)
            }
        }
        .task(id: state.justAdded) {
            guard state.justAdded != 0 else { return }
            drop = 0
            try? await Task.sleep(for: .milliseconds(350))
            animate(.springy(0.6, 260)) { drop = 1 }
        }
    }
}

/// The streak card: days in a row, this week's days, today's goal and the level.
private struct StreakCard: View {
    @Environment(\.c) var c
    let stats: Stats
    let onProgress: () -> Void
    var body: some View {
        let streak = stats.streak
        let today = Stats.dayStart(Date())
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Hi("hi_fire", c.fire, 20)
                Text(streak > 0 ? "\(streak)-day streak" : "Start your streak").sayd(15, c.ink, .semibold)
                Spacer()
                if stats.bestStreak > 0 { Text("Best \(stats.bestStreak) \(stats.bestStreak == 1 ? "day" : "days")").sayd(13, c.muted) }
            }
            HStack(spacing: 0) {
                ForEach(Array(stats.week().enumerated()), id: \.offset) { i, day in
                    let words = stats.wordsOn(day)
                    let isToday = day == today
                    VStack(spacing: 5) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(words > 0 ? c.accent : c.sunken)
                            if words > 0 { Hi("hi_check", c.onAccent, 17) }
                            else if isToday { Hi("hi_fire", c.fire, 17) }
                            else if day > today { Hi("hi_lock", c.muted, 15) }
                        }
                        .frame(width: 36, height: 36)
                        Text(["M", "T", "W", "T", "F", "S", "S"][i]).sayd(11.5, isToday ? c.ink : c.muted, isToday ? .semibold : .regular)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.top, 14)
            Rectangle().fill(c.line).frame(height: 1).padding(.vertical, 14)
            HStack(spacing: 12) {
                Hi("hi_trophy", c.accentText, 20).frame(width: 40, height: 40).background(c.accentSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                VStack(alignment: .leading, spacing: 7) {
                    Text("Hit your daily goal").sayd(13.5, c.ink, .semibold)
                    Bar(progress: stats.goalProgress, track: c.sunken, fill: c.accent)
                }
                Text("\(Int(stats.goalProgress * 100))%").sayd(13, c.muted)
            }
            Rectangle().fill(c.line).frame(height: 1).padding(.vertical, 12)
            HStack(spacing: 12) {
                Hi("hi_crown", c.accentText, 20).frame(width: 40, height: 40).background(c.accentSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                VStack(alignment: .leading, spacing: 7) {
                    Text("Level \(stats.level) · \(stats.levelTitle)").sayd(13.5, c.ink, .semibold)
                    Bar(progress: stats.levelProgress, track: c.sunken, fill: c.accent)
                }
                Text("\(stats.xpToNext.formatted()) XP to go").sayd(13, c.muted)
                Hi("hi_arrow", c.muted, 16)
            }
            .frame(minHeight: 48)
            .tap("Level \(stats.level), \(stats.levelTitle). \(stats.xpToNext) XP to the next level. Opens Progress", scale: 0.98, onProgress)
        }
        .padding(16)
        .surfaceCard(c, radius: 22)
    }
}

/// A thin rounded progress bar.
struct Bar: View {
    let progress: Double
    let track: Color
    let fill: Color
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(track)
                if progress > 0 { Capsule().fill(fill).frame(width: g.size.width * min(1, max(0.02, progress))) }
            }
        }
        .frame(height: 6)
    }
}

/// When something Sayd needs is off, one card says what and fixes it.
private struct HealthCard: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        if let first = state.missing.first {
            let (title, sub) = switch first {
            case 0: ("The microphone is off", "Sayd can't hear you until it's allowed.")
            case 1: ("The Sayd keyboard isn't added", "Add it to talk in other apps.")
            default: ("Full Access is off", "The Sayd keyboard can't reach the app without it.")
            }
            HStack(spacing: 12) {
                Hi("hi_alert", c.accentText, 19).frame(width: 38, height: 38).background(c.accentSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(state.missing.count > 1 ? "\(title), and \(state.missing.count - 1) more" : title).sayd(15, c.ink, .semibold)
                    Text(sub).sayd(13, c.muted, line: 18)
                }
                Spacer(minLength: 0)
                PrimaryButton("Turn on") { state.startSetup() }.fixedSize()
            }
            .padding(.leading, 16).padding(.trailing, 10).padding(.vertical, 12)
            .surfaceCard(c, radius: 22)
            .padding(.top, 14)
        }
    }
}

/// "Now", "14:05" or "3 Nov".
func time(_ ms: Int64) -> String {
    let now = Store.now()
    let d = Date(timeIntervalSince1970: Double(ms) / 1000)
    if now - ms < 60_000 { return "Now" }
    if now - ms < 20 * 3_600_000 { return d.formatted(date: .omitted, time: .shortened) }
    return d.formatted(.dateTime.day().month(.abbreviated))
}

/// Dictations made in the Sayd app have no app name. Keyboard dictations carry the name the keyboard saw.
func appName(_ app: String?) -> String { app ?? "Sayd" }

/// "WhatsApp", "WhatsApp and Mail", "WhatsApp, Mail and Notes".
func andList(_ items: [String]) -> String {
    switch items.count {
    case 0: ""
    case 1: items[0]
    default: items.dropLast().joined(separator: ", ") + " and " + items.last!
    }
}
