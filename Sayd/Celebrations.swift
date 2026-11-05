import SwiftUI
import AppKit

/// A moment worth marking: a new level, a streak milestone, a badge, or today's goal.
enum Celebration: Identifiable, Equatable {
    case levelUp(level: Int, title: String)
    case streak(days: Int)
    case badge(title: String, icon: String)
    case goal(words: Int, streak: Int)
    /// Just paid: Pro (monthly or yearly), or a founding member with their place number when known.
    case pro(founder: Bool, seat: Int?)

    var id: String {
        switch self {
        case .levelUp(let level, _): return "level-\(level)"
        case .streak(let days): return "streak-\(days)"
        case .badge(let title, _): return "badge-\(title)"
        case .goal(let words, _): return "goal-\(words)"
        case .pro(let founder, _): return founder ? "pro-founder" : "pro"
        }
    }

    /// Level ups and streaks get the full-window moment. Badges and goals get a card in the corner.
    var isBig: Bool {
        switch self {
        case .levelUp, .streak, .pro: return true
        default: return false
        }
    }

    /// The short version for the pill, when the window is closed.
    var pillText: String {
        switch self {
        case .levelUp(let level, let title): return "Level \(level), \(title)"
        case .streak(let days): return "\(days) days in a row"
        case .badge(let title, _): return "New badge: \(title)"
        case .goal(let words, _): return "Goal hit, \(words.formatted()) words"
        case .pro(let founder, _): return founder ? "You're a founding member" : "Welcome to Pro"
        }
    }

    var icon: String {
        switch self {
        case .levelUp: return "hi-crown"
        case .streak: return "hi-fire"
        case .badge(_, let icon): return icon
        case .goal: return "hi-target"
        case .pro: return "hi-sparkles"
        }
    }
}

/// Works out what's new after each dictation, and remembers what was already celebrated
/// so nothing pops up twice.
enum CelebrationCheck {
    static let streakMilestones = [3, 7, 14, 30, 50, 100, 200, 365]

    /// Marks everything you've already reached as celebrated, the first time this runs.
    static func seed(_ stats: Stats) {
        let defaults = UserDefaults.standard
        guard !defaults.bool(forKey: "celebrationsSeeded") else { return }
        defaults.set(true, forKey: "celebrationsSeeded")
        defaults.set(stats.level, forKey: "celebratedLevel")
        defaults.set(stats.badges.filter(\.earned).map(\.id), forKey: "celebratedBadges")
        defaults.set(stats.streak, forKey: "celebratedStreak")
        if stats.wordsToday >= stats.goal { defaults.set(dayKey(), forKey: "celebratedGoalDay") }
    }

    static func newMoments(before: Stats, after: Stats) -> [Celebration] {
        let defaults = UserDefaults.standard
        var moments: [Celebration] = []

        if after.level > max(before.level, defaults.integer(forKey: "celebratedLevel")) {
            defaults.set(after.level, forKey: "celebratedLevel")
            moments.append(.levelUp(level: after.level, title: after.levelTitle))
        }

        if after.streak > before.streak, streakMilestones.contains(after.streak),
           defaults.integer(forKey: "celebratedStreak") != after.streak {
            defaults.set(after.streak, forKey: "celebratedStreak")
            moments.append(.streak(days: after.streak))
        }

        var celebrated = Set(defaults.stringArray(forKey: "celebratedBadges") ?? [])
        let beforeEarned = Set(before.badges.filter(\.earned).map(\.id))
        for badge in after.badges where badge.earned && !beforeEarned.contains(badge.id) && !celebrated.contains(badge.id) {
            celebrated.insert(badge.id)
            // Streak badges are covered by the streak moment.
            if badge.id != "week" && badge.id != "month" {
                moments.append(.badge(title: badge.title, icon: badge.icon))
            }
        }
        defaults.set(Array(celebrated), forKey: "celebratedBadges")

        if before.wordsToday < after.goal, after.wordsToday >= after.goal,
           defaults.string(forKey: "celebratedGoalDay") != dayKey() {
            defaults.set(dayKey(), forKey: "celebratedGoalDay")
            moments.append(.goal(words: after.goal, streak: after.streak))
        }
        return moments
    }

    private static func dayKey() -> String {
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        return "\(parts.year ?? 0)-\(parts.month ?? 0)-\(parts.day ?? 0)"
    }
}

// MARK: The big moment

/// Full-window celebration with confetti, for a new level or a streak milestone.
struct CelebrationModal: View {
    let celebration: Celebration
    let stats: Stats
    let close: () -> Void
    @State private var shown = false
    @State private var badgePop = false
    @FocusState private var focused: Bool

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.45 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss() }

            Confetti()
                .allowsHitTesting(false)

            VStack(spacing: 18) {
                hero
                    .scaleEffect(badgePop ? 1 : 0.3)
                    .rotationEffect(.degrees(badgePop ? 0 : -30))
                content
                Button { dismiss() } label: {
                    Text("Keep going").frame(maxWidth: .infinity)
                }
                .buttonStyle(PrimaryButton())
                .keyboardShortcut(.defaultAction)
            }
            .padding(32)
            .frame(width: 420)
            .background(RoundedRectangle(cornerRadius: 28).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 28).strokeBorder(Palette.line))
            .shadow(color: .black.opacity(0.35), radius: 50, y: 30)
            .scaleEffect(shown ? 1 : 0.8)
            .offset(y: shown ? 0 : 40)
            .opacity(shown ? 1 : 0)
        }
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) { dismiss(); return .handled }
        .onAppear {
            focused = true
            withAnimation(.spring(duration: 0.5, bounce: 0.3)) { shown = true }
            withAnimation(.spring(duration: 0.7, bounce: 0.55).delay(0.15)) { badgePop = true }
        }
    }

    @ViewBuilder
    private var hero: some View {
        switch celebration {
        case .levelUp(let level, _):
            ZStack {
                Circle().fill(Palette.gold.opacity(0.14)).frame(width: 128, height: 128)
                Ring(progress: 1, color: Palette.gold, lineWidth: 8).frame(width: 112, height: 112)
                VStack(spacing: 0) {
                    HugeIcon("hi-crown", size: 22).foregroundStyle(Palette.gold)
                    Text("\(level)").font(.serif(46))
                }
            }
        default:
            HugeIcon("hi-fire", size: 52)
                .foregroundStyle(Palette.fire)
                .frame(width: 120, height: 120)
                .background(Circle().fill(Palette.fire.opacity(0.14)))
        }
    }

    @ViewBuilder
    private var content: some View {
        switch celebration {
        case .levelUp(let level, let title):
            VStack(spacing: 8) {
                SectionLabel(text: "Level up")
                Text(title).font(.serif(36)).tracking(-0.8)
                Text("You reached Level \(level). \(stats.xpToNext.formatted()) XP to Level \(level + 1).")
                    .font(.geist(13))
                    .foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
            }
        case .streak(let days):
            VStack(spacing: 12) {
                SectionLabel(text: "Streak")
                Text("\(days) days in a row").font(.serif(36)).tracking(-0.8)
                HStack(spacing: 6) {
                    ForEach(0..<7, id: \.self) { i in
                        let last = i == 6
                        HugeIcon(last ? "hi-fire" : "hi-check", size: 14)
                            .foregroundStyle(.white)
                            .frame(width: 32, height: 32)
                            .background(RoundedRectangle(cornerRadius: 9).fill(last ? Palette.fire : Palette.accent))
                            .scaleEffect(badgePop ? 1 : 0.2)
                            .animation(.spring(duration: 0.45, bounce: 0.5).delay(0.25 + Double(i) * 0.06), value: badgePop)
                    }
                }
                Text(days >= 7 ? "You've talked every day for \(days) days. Keep it going tomorrow." : "You've talked \(days) days running. Keep it going tomorrow.")
                    .font(.geist(13))
                    .foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
            }
        default:
            EmptyView()
        }
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.16)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) { close() }
    }
}

/// Pieces of confetti that burst from the top and tumble down once.
struct Confetti: View {
    @State private var fall = false
    private let colors: [Color] = [Palette.accent, Palette.gold, Palette.fire, Color(nsColor: NSColor(hex: 0x4ADE80)), .white]

    var body: some View {
        GeometryReader { geo in
            ForEach(0..<46, id: \.self) { i in
                let x = CGFloat((i * 137) % 1000) / 1000 * geo.size.width
                let drift = CGFloat((i * 53) % 120) - 60
                let tall = i % 3 == 0
                RoundedRectangle(cornerRadius: i % 4 == 0 ? 6 : 2)
                    .fill(colors[i % colors.count])
                    .frame(width: tall ? 6 : 10, height: tall ? 14 : 6)
                    .rotationEffect(.degrees(fall ? Double(i * 47 % 720) + 360 : Double(i * 37)))
                    .position(x: x + (fall ? drift : 0), y: fall ? geo.size.height + 40 : -20 - CGFloat(i % 7) * 18)
                    .opacity(fall ? 0.9 : 1)
                    .animation(.easeIn(duration: 1.6 + Double(i % 5) * 0.25).delay(Double(i % 9) * 0.04), value: fall)
            }
        }
        .onAppear { fall = true }
    }
}

// MARK: The small moment

/// A card that slides in at the top right for a new badge or today's goal, then leaves on its own.
struct CelebrationToast: View {
    let celebration: Celebration
    let close: () -> Void
    @State private var shown = false
    @State private var iconPop = false

    var body: some View {
        HStack(spacing: 14) {
            HugeIcon(celebration.icon, size: 20)
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(Circle().fill(isGoal ? Palette.accent : Palette.gold))
                .scaleEffect(iconPop ? 1 : 0.3)
                .rotationEffect(.degrees(iconPop ? 0 : -40))
            VStack(alignment: .leading, spacing: 2) {
                Text(kicker).font(.geist(10, .semibold)).tracking(0.6).foregroundStyle(isGoal ? Palette.accentText : Palette.gold)
                Text(title).font(.geist(15, .semibold))
                Text(text).font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(2)
            }
            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(width: 340)
        .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
        .shadow(color: .black.opacity(0.22), radius: 24, y: 12)
        .offset(x: shown ? 0 : 380)
        .contentShape(Rectangle())
        .onTapGesture { dismiss() }
        .pointerStyle(.link)
        .onAppear {
            withAnimation(.spring(duration: 0.5, bounce: 0.3)) { shown = true }
            withAnimation(.spring(duration: 0.6, bounce: 0.55).delay(0.2)) { iconPop = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4.5) { dismiss() }
        }
    }

    private var isGoal: Bool {
        if case .goal = celebration { return true }
        return false
    }

    private var kicker: String { isGoal ? "DAILY GOAL HIT" : "NEW BADGE" }

    private var title: String {
        switch celebration {
        case .goal(let words, _): return "\(words.formatted()) words today"
        case .badge(let title, _): return title
        default: return ""
        }
    }

    private var text: String {
        switch celebration {
        case .goal(_, let streak): return streak > 1 ? "Streak safe. Day \(streak) is locked in." : "Your streak starts today."
        case .badge(let title, _):
            switch title {
            case "Zero fillers": return "A long dictation with no um, like or so."
            case "First words": return "Your first dictation with Sayd."
            default: return "Added to your badges in Progress."
            }
        default: return ""
        }
    }

    private func dismiss() {
        guard shown else { return }
        withAnimation(.easeIn(duration: 0.2)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { close() }
    }
}

// MARK: Share your week

/// The card you share: only your numbers, never what you said.
struct ShareCard: View {
    let week: Stats.Week
    let streak: Int
    let fillerChange: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack {
                Image("Wordmark").resizable().scaledToFit().frame(height: 20)
                Text("·  My week").font(.geist(14, .medium)).foregroundStyle(Color(nsColor: NSColor(hex: 0x4F5F56)))
                Spacer()
            }
            Text("I saved \(HomeScreen.duration(week.savedMinutes)) by talking")
                .font(.serif(44))
                .tracking(-1.2)
                .foregroundStyle(Color(nsColor: NSColor(hex: 0x0F1A14)))
            HStack(spacing: 10) {
                stat(week.words.formatted(), "words spoken")
                stat("\(week.pace) wpm", "talking speed")
                stat("\(streak) \(streak == 1 ? "day" : "days")", "streak")
                if let fillerChange { stat("\(fillerChange)%", "fewer fillers") }
            }
        }
        .padding(32)
        .frame(width: 640)
        .background(Color(nsColor: NSColor(hex: 0xF7FAF7)))
        .environment(\.colorScheme, .light)
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(value).font(.geist(20, .semibold)).foregroundStyle(Color(nsColor: NSColor(hex: 0x0F1A14)))
            Text(label).font(.geist(12)).foregroundStyle(Color(nsColor: NSColor(hex: 0x4F5F56)))
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).fill(Color(nsColor: NSColor(hex: 0xDDF3E5))))
    }

    /// Saves the card as a PNG in Downloads and copies it, ready to paste into LinkedIn, X or a chat.
    @MainActor
    static func share(stats: Stats, weeksAgo: Int) -> Bool {
        let week = stats.summary(weeksAgo)
        let before = stats.summary(weeksAgo + 1)
        var change: Int?
        if before.fillersPerMinute > 0, week.fillersPerMinute < before.fillersPerMinute {
            change = Int((before.fillersPerMinute - week.fillersPerMinute) / before.fillersPerMinute * 100)
        }
        let renderer = ImageRenderer(content: ShareCard(week: week, streak: stats.streak, fillerChange: change))
        renderer.scale = 3
        guard let image = renderer.nsImage,
              let tiff = image.tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiff),
              let png = bitmap.representation(using: .png, properties: [:]) else { return false }

        NSPasteboard.general.clearContents()
        NSPasteboard.general.writeObjects([image])

        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let url = folder.appendingPathComponent("Sayd week \(formatter.string(from: Date())).png")
        return (try? png.write(to: url)) != nil
    }
}

// MARK: Welcome to Pro

/// Shown once after paying (Yves chose option B, "Set in type", 5 Nov 2026): a green band where filler words
/// fade and the words that matter are set in white blocks, like Sayd's emails, then what Pro unlocks and two
/// ways to start: try Polish straight away, or just start talking. Stays until closed.
struct ProWelcomeModal: View {
    let founder: Bool
    let seat: Int?
    let tryPolish: () -> Void
    let close: () -> Void
    @State private var shown = false
    @State private var set = false
    @FocusState private var focused: Bool

    private var words: [(String, Bool)] {
        let kept = founder ? ["Pro", "for", "life"] : ["You're", "on", "Pro"]
        return [("um", false), (kept[0], true), ("so", false), (kept[1], true), ("like", false), (kept[2], true)]
    }

    private let features: [(String, String)] = [
        ("hi-cloud", "Unlimited cloud words"),
        ("hi-styles", "Polish, Structure and your own styles"),
        ("hi-note", "AI summaries of your dictations"),
        ("hi-flash", "Priority speed"),
    ]

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.45 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss(then: close) }

            Confetti()
                .allowsHitTesting(false)

            VStack(spacing: 0) {
                band
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 8) {
                        ProBadge()
                        if founder, let seat {
                            Text("Founding member No. \(seat)")
                                .font(.geist(12, .medium))
                                .foregroundStyle(Palette.muted)
                        }
                    }
                    Text(founder ? "You're a founding member" : "Welcome to Pro")
                        .font(.serif(30))
                        .tracking(-0.8)
                        .padding(.top, 12)
                    Text(founder ? "Pro is yours for life. Thank you for backing Sayd from the start."
                                 : "Thank you for backing Sayd. Everything in Pro is on now.")
                        .font(.geist(13))
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.top, 8)
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(features, id: \.1) { icon, text in
                            HStack(spacing: 12) {
                                HugeIcon(icon, size: 15)
                                    .foregroundStyle(Palette.accentText)
                                    .frame(width: 30, height: 30)
                                    .background(RoundedRectangle(cornerRadius: 9).fill(Palette.accentSoft))
                                Text(text).font(.geist(13, .medium))
                            }
                        }
                    }
                    .padding(.top, 18)
                    HStack(spacing: 10) {
                        Button { dismiss(then: tryPolish) } label: {
                            Text("Try Polish now").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(SecondaryButton())
                        Button { dismiss(then: close) } label: {
                            Text("Start talking").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(PrimaryButton())
                        .keyboardShortcut(.defaultAction)
                    }
                    .padding(.top, 22)
                }
                .padding(.horizontal, 28)
                .padding(.top, 24)
                .padding(.bottom, 26)
            }
            .frame(width: 440)
            .background(Palette.surface)
            .clipShape(RoundedRectangle(cornerRadius: 24))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
            .shadow(color: .black.opacity(0.35), radius: 50, y: 30)
            .scaleEffect(shown ? 1 : 0.9)
            .offset(y: shown ? 0 : 30)
            .opacity(shown ? 1 : 0)
        }
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) { dismiss(then: close); return .handled }
        .onAppear {
            focused = true
            withAnimation(.spring(duration: 0.5, bounce: 0.25)) { shown = true }
            withAnimation(.spring(duration: 0.6, bounce: 0.35).delay(0.25)) { set = true }
        }
    }

    /// Filler words fade and tilt; the kept words drop in as white blocks, one after another.
    private var band: some View {
        HStack(spacing: 10) {
            ForEach(Array(words.enumerated()), id: \.offset) { index, item in
                let (word, kept) = item
                if kept {
                    Text(word)
                        .font(.serif(28))
                        .tracking(-0.6)
                        .foregroundStyle(Palette.ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
                        .offset(y: set ? 0 : -18)
                        .opacity(set ? 1 : 0)
                        .animation(.spring(duration: 0.5, bounce: 0.4).delay(0.25 + Double(index) * 0.07), value: set)
                } else {
                    Text(word)
                        .font(.serif(22))
                        .foregroundStyle(Palette.accentText)
                        .opacity(set ? 0.35 : 0.8)
                        .rotationEffect(.degrees(word == "so" ? 6 : -5))
                        .animation(.easeOut(duration: 0.6).delay(0.2), value: set)
                }
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: 150)
        .background(Palette.accentSoft)
    }

    private func dismiss(then action: @escaping () -> Void) {
        withAnimation(.easeIn(duration: 0.16)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) { action() }
    }
}
