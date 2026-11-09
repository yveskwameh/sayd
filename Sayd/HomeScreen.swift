import SwiftUI

/// Home: the talk button is your daily goal ring. Recent dictations below, streak or weekly recap on the right.
struct HomeScreen: View {
    @ObservedObject var state: AppState
    let stats: Stats
    let go: (MainWindow.Page) -> Void
    @AppStorage("recapHiddenWeek") private var recapHiddenWeek = ""
    @AppStorage("weeklyRecap") private var weeklyRecap = true
    @ObservedObject private var updates = Updates.shared

    var body: some View {
        // Scrolls when the window is too short for everything (the Monday recap makes the right column taller),
        // so Home can never push the top bar up.
        SaydScroll {
            content
        }
    }

    private var content: some View {
        VStack(spacing: 28) {
            // An update waiting to be installed comes first.
            if updates.cardVisible { UpdateCard().rise(0) }
            hero.rise(0)
            HStack(alignment: .top, spacing: 12) {
                recent.frame(maxWidth: .infinity, maxHeight: .infinity).rise(0.08)
                VStack(spacing: 12) {
                    Group { if showRecap { recap } else { streakCard } }.rise(0.14)
                    weekCard.rise(0.2)
                }
                .frame(width: 360)
                .frame(maxHeight: .infinity)
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: 1200)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 56)
        .padding(.top, 36)
        .padding(.bottom, 28)
    }

    // MARK: Talk button, title and styles

    private var hero: some View {
        VStack(spacing: 16) {
            ZStack {
                if state.history.isEmpty {
                    Circle().stroke(Palette.sunken, style: StrokeStyle(lineWidth: 8, lineCap: .round, dash: [2, 12]))
                } else {
                    Ring(progress: stats.goalProgress)
                }
                MicHero(listening: state.phase == .listening)
                    .tip("Hold \(state.pushKey.short) in any app to talk")
            }
            .frame(width: 168, height: 168)

            VStack(spacing: 6) {
                Group {
                    if state.history.isEmpty {
                        Text("Day one. Say anything.")
                    } else {
                        HStack(spacing: 0) {
                            Text("Hold ")
                            Text(state.pushKey.short).foregroundStyle(Palette.accentText)
                            Text(" and talk")
                        }
                    }
                }
                .font(.serif(40))
                .tracking(-1)
                Text(state.history.isEmpty
                     ? "Hold \(state.pushKey.short) in any app, talk, let go."
                     : stats.wordsToday >= state.dailyGoal
                        ? "Goal hit. \(stats.wordsToday.formatted()) words today"
                        : "\(stats.wordsToday.formatted()) of \(state.dailyGoal.formatted()) words today")
                    .font(.geist(13))
                    .foregroundStyle(Palette.muted)
                    .contentTransition(.numericText())
                    .animation(.spring(duration: 0.5), value: stats.wordsToday)
            }

            Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) }, selection: $state.writingMode)
            // Free: the weekly taste of Pro, counted down under the styles.
            if !Account.shared.isPro && state.writingMode != .instant {
                ProStyleNote(state: state, mode: state.writingMode, compact: true)
                    .transition(.opacity)
            }
        }
    }

    // MARK: Recent

    private var recent: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Label { Text("Recent").font(.geist(13, .semibold)) } icon: { HugeIcon("hi-history", size: 16) }
                Spacer()
                if !state.history.isEmpty {
                    Button { go(.history) } label: {
                        HStack(spacing: 4) {
                            Text("See all").font(.geist(12, .semibold))
                            HugeIcon("hi-arrow", size: 14)
                        }
                        .foregroundStyle(Palette.accentText)
                    }
                    .buttonStyle(.pointer)
                }
            }
            .padding(.horizontal, 12)
            .padding(.top, 8)
            .padding(.bottom, 4)

            if state.history.isEmpty {
                firstTries
            } else {
                ForEach(state.history.prefix(7)) { entry in
                    HStack(spacing: 12) {
                        AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
                        Text(entry.cleaned.replacingOccurrences(of: "\n", with: " "))
                            .font(.geist(13))
                            .lineLimit(1)
                            .truncationMode(.tail)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if let mode = entry.mode {
                            HugeIcon(mode.icon, size: 15).foregroundStyle(Palette.accentText).tip(mode.title)
                        }
                        Text(entry.date.shortTime)
                            .font(.geist(12))
                            .foregroundStyle(Palette.muted)
                            .frame(width: 64, alignment: .trailing)
                        CopyIconButton(action: { state.copy(entry.cleaned) })
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    .contentShape(Rectangle())
                    .hoverRow(cornerRadius: 10)
                    // Click a dictation to read all of it in History. The copy button still just copies.
                    .onTapGesture { open(entry) }
                    .linkPointer()
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(entry.cleaned)
                    .accessibilityAddTraits(.isButton)
                    .accessibilityAction { open(entry) }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(8)
        .frame(maxHeight: .infinity, alignment: .top)
        .padding(.bottom, 6)
        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
    }

    /// Opens a Recent dictation in History, selected, so all of it can be read.
    private func open(_ entry: HistoryEntry) {
        state.historyFocus = entry.id
        go(.history)
    }

    private var firstTries: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Your dictations land here. Try one of these first:")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
            HStack(spacing: 10) {
                tryCard("hi-mail", "An email", "Say it the way you would explain it out loud.")
                tryCard("hi-ai", "An AI prompt", "Talk through what you want from Claude or ChatGPT.")
                tryCard("hi-note", "A note", "Get an idea out before it is gone.")
            }
        }
        .padding(.horizontal, 12)
    }

    private func tryCard(_ icon: String, _ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HugeIcon(icon, size: 16)
                .foregroundStyle(Palette.accentText)
                .frame(width: 30, height: 30)
                .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
            Text(title).font(.geist(13, .semibold))
            Text(text).font(.geist(12)).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
    }

    // MARK: Streak

    private var streakCard: some View {
        Card {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Label { Text(stats.streak > 0 ? "\(stats.streak)-day streak" : "Start your streak").font(.geist(13, .semibold)) }
                        icon: { HugeIcon("hi-fire", size: 16).foregroundStyle(Palette.fire) }
                    Spacer()
                    if stats.bestStreak > 0 {
                        Text("Best \(stats.bestStreak)").font(.geist(12)).foregroundStyle(Palette.muted)
                    }
                }
                HStack(spacing: 6) {
                    ForEach(Array(stats.week().enumerated()), id: \.offset) { i, day in
                        let words = stats.words(on: day)
                        let isToday = Calendar.current.isDateInToday(day)
                        let future = day > Date()
                        VStack(spacing: 5) {
                            RoundedRectangle(cornerRadius: 8)
                                .fill(words > 0 ? Palette.accent : Palette.sunken)
                                .frame(width: 30, height: 30)
                                .overlay {
                                    if words > 0 {
                                        HugeIcon("hi-check", size: 15).foregroundStyle(Palette.onAccent)
                                    } else if isToday {
                                        HugeIcon("hi-fire", size: 15).foregroundStyle(Palette.fire)
                                    } else if future {
                                        HugeIcon("hi-lock", size: 13).foregroundStyle(Palette.muted)
                                    }
                                }
                            Text(["M", "T", "W", "T", "F", "S", "S"][i])
                                .font(.geist(11, isToday ? .bold : .regular))
                                .foregroundStyle(isToday ? Palette.ink : Palette.muted)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                Divider().overlay(Palette.line)
                HStack(spacing: 10) {
                    HugeIcon("hi-trophy", size: 18)
                        .foregroundStyle(Palette.accentText)
                        .frame(width: 36, height: 36)
                        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.accentSoft))
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Hit your daily goal").font(.geist(12, .semibold))
                        ProgressView(value: stats.goalProgress).tint(Palette.accent)
                    }
                    Text("\(Int(stats.goalProgress * 100))%").font(.geist(12)).foregroundStyle(Palette.muted)
                }
            }
        }
    }

    // MARK: This week

    private var weekCard: some View {
        let week = stats.summary()
        let apps = topApps
        return Card(fill: true) {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Label { Text("This week").font(.geist(13, .semibold)) } icon: { HugeIcon("hi-chart", size: 16) }
                    Spacer()
                    Button { go(.progress) } label: {
                        HStack(spacing: 4) {
                            Text("Progress").font(.geist(12, .semibold))
                            HugeIcon("hi-arrow", size: 14)
                        }
                        .foregroundStyle(Palette.accentText)
                    }
                    .buttonStyle(.pointer)
                }
                HStack(spacing: 8) {
                    miniStat(week.words.formatted(), "words")
                    miniStat(Self.duration(week.savedMinutes), "saved")
                    miniStat(week.pace > 0 ? "\(week.pace)" : "–", "words a minute")
                }
                if !apps.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Where you talk most").font(.geist(11)).foregroundStyle(Palette.muted)
                        HStack(spacing: 12) {
                            ForEach(apps, id: \.name) { app in
                                HStack(spacing: 6) {
                                    AppIconView(bundleID: app.bundleID, name: app.name, size: 22)
                                    Text("\(app.count)").font(.geist(12, .semibold))
                                }
                                .tip(app.name)
                            }
                        }
                    }
                }
            }
        }
    }

    private func miniStat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.geist(16, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            Text(label).font(.geist(11)).foregroundStyle(Palette.muted).lineLimit(1)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
    }

    /// The apps you dictated into most in the last 7 days.
    private var topApps: [(name: String, bundleID: String?, count: Int)] {
        let cutoff = Date().addingTimeInterval(-7 * 86_400)
        var counts: [String: (Int, String?)] = [:]
        for entry in state.history where entry.date >= cutoff {
            guard let name = entry.appName else { continue }
            let current = counts[name] ?? (0, entry.bundleID)
            counts[name] = (current.0 + 1, current.1 ?? entry.bundleID)
        }
        return counts.sorted { $0.value.0 > $1.value.0 }.prefix(4).map { (name: $0.key, bundleID: $0.value.1, count: $0.value.0) }
    }

    // MARK: Monday recap

    private var weekKey: String {
        let start = stats.week().first ?? Date()
        return ISO8601DateFormatter().string(from: start)
    }

    private var showRecap: Bool {
        let isMonday = Calendar.current.component(.weekday, from: Date()) == 2
        return weeklyRecap && isMonday && recapHiddenWeek != weekKey && stats.summary(1).words > 0
    }

    private var recap: some View {
        let last = stats.summary(1)
        let maxDay = max(last.daily.max() ?? 1, 1)
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Pill(icon: "hi-calendar", text: "Your week", iconColor: .white, background: .white.opacity(0.12), foreground: .white)
                Spacer()
                Button { recapHiddenWeek = weekKey } label: {
                    HugeIcon("hi-close", size: 15).foregroundStyle(.white.opacity(0.7))
                }
                .buttonStyle(.pointer)
                .tip("Hide until next Monday")
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("You saved \(Self.duration(last.savedMinutes))").font(.serif(30)).tracking(-0.6)
                Text("\(last.words.formatted()) words last week").font(.geist(12)).opacity(0.8)
            }
            HStack(alignment: .bottom, spacing: 5) {
                ForEach(Array(last.daily.enumerated()), id: \.offset) { _, words in
                    RoundedRectangle(cornerRadius: 4)
                        .fill(words >= state.dailyGoal ? Color(nsColor: NSColor(hex: 0x4ADE80)) : .white.opacity(0.25))
                        .frame(height: max(4, 60 * CGFloat(words) / CGFloat(maxDay)))
                        .frame(maxWidth: .infinity)
                }
            }
            .frame(height: 60, alignment: .bottom)
            Button { go(.progress) } label: {
                HStack(spacing: 6) { Text("See your week"); HugeIcon("hi-arrow", size: 14) }
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButton(color: Color(nsColor: NSColor(hex: 0x4ADE80)), text: Color(nsColor: NSColor(hex: 0x08130C))))
        }
        .foregroundStyle(.white)
        .padding(18)
        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.hero))
    }

    static func duration(_ minutes: Double) -> String {
        let total = Int(minutes.rounded())
        if total < 60 { return "\(total)m" }
        return "\(total / 60)h \(total % 60)m"
    }
}

/// The big talk button on Home. Lifts a little on hover and pulses red while Sayd listens.
struct MicHero: View {
    let listening: Bool
    @State private var hovering = false
    @State private var pulse = false

    var body: some View {
        ZStack {
            if listening {
                Circle()
                    .stroke(Palette.record.opacity(0.55), lineWidth: 3)
                    .frame(width: 124, height: 124)
                    .scaleEffect(pulse ? 1.3 : 1)
                    .opacity(pulse ? 0 : 1)
                    .onAppear {
                        pulse = false
                        withAnimation(.easeOut(duration: 1.2).repeatForever(autoreverses: false)) { pulse = true }
                    }
            }
            Circle()
                .fill(listening ? Palette.record : Palette.ink)
                .frame(width: 124, height: 124)
                .shadow(color: .black.opacity(hovering ? 0.26 : 0.18), radius: hovering ? 20 : 15, y: hovering ? 14 : 10)
                .overlay(HugeIcon("hi-mic", size: 40).foregroundStyle(Palette.bg))
                .scaleEffect(hovering ? 1.04 : 1)
        }
        .animation(.spring(duration: 0.35, bounce: 0.3), value: hovering)
        .animation(.snappy(duration: 0.25), value: listening)
        .onHover { hovering = $0 }
    }
}
