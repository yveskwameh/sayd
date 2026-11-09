import SwiftUI

/// Progress: the weekly recap and speaking coach up front, then level, words a day and badges.
struct ProgressScreen: View {
    @ObservedObject var state: AppState
    let stats: Stats
    @State private var weeksAgo = 0

    var body: some View {
        let week = stats.summary(weeksAgo)
        let lastWeek = stats.summary(weeksAgo + 1)
        let firstWeek = state.history.count < 3
        SaydScroll {
            VStack(spacing: 14) {
                HStack(alignment: .top, spacing: 14) {
                    Group { if firstWeek { firstWeekCard } else { recap(week) } }.hoverLift().rise(0)
                    level.frame(width: 340).rise(0.07)
                }
                // AI summary of the week (Pro), for the week shown in the recap.
                WeekSummaryCard(state: state,
                                entries: stats.entries(in: stats.week(weeksAgo)),
                                monday: stats.week(weeksAgo).first ?? Date(),
                                isThisWeek: weeksAgo == 0)
                    .rise(0.1)
                HStack(alignment: .top, spacing: 14) {
                    coach(week, lastWeek).rise(0.12)
                    wordsADay(week).frame(width: 340).rise(0.17)
                }
                badges.rise(0.22)
            }
            .padding(.horizontal, 28)
            .padding(.vertical, 22)
        }
    }

    // MARK: Recap

    private func recap(_ week: Stats.Week) -> some View {
        let days = stats.week(weeksAgo)
        let range = "\(days.first!.formatted(.dateTime.month(.abbreviated).day())) to \(days.last!.formatted(.dateTime.month(.abbreviated).day()))"
        return VStack(alignment: .leading, spacing: 16) {
            HStack {
                HStack(spacing: 4) {
                    heroButton("hi-arrow", flipped: true) { weeksAgo += 1 }
                    Text(range).font(.geist(13, .semibold)).padding(.horizontal, 8)
                    heroButton("hi-arrow") { weeksAgo = max(0, weeksAgo - 1) }
                        .opacity(weeksAgo == 0 ? 0.4 : 1)
                        .disabled(weeksAgo == 0)
                }
                Spacer()
                Button {
                    if ShareCard.share(stats: stats, weeksAgo: weeksAgo) {
                        state.flash("Saved to Downloads and copied. Paste it anywhere.")
                    }
                } label: {
                    HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Share your week").font(.geist(12, .semibold)) }
                        .padding(.horizontal, 12)
                        .frame(height: 30)
                        .background(Capsule().fill(.white.opacity(0.14)))
                }
                .buttonStyle(.pointer)
                .tip("Only your numbers are shared, never what you said")
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(weeksAgo == 0 ? "This week, by talking instead of typing" : "That week, by talking instead of typing")
                    .font(.geist(13)).opacity(0.8)
                Text("You saved \(HomeScreen.duration(week.savedMinutes))").font(.serif(50)).tracking(-1.5)
            }
            HStack(spacing: 10) {
                heroStat("hi-wave", week.words.formatted(), "words spoken")
                heroStat("hi-speed", "\(week.pace) wpm", week.pace > 0 ? "about \(max(1, week.pace / 40))x your typing" : "talking speed")
                heroStat("hi-fire", "\(stats.streak) days", "streak")
                heroStat("hi-sparkles", "\(week.apps)", "apps used")
            }
        }
        .foregroundStyle(.white)
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 20).fill(Palette.hero))
    }

    private func heroButton(_ icon: String, flipped: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HugeIcon(icon, size: 15)
                .rotationEffect(.degrees(flipped ? 180 : 0))
                .frame(width: 28, height: 28)
                .background(RoundedRectangle(cornerRadius: 8).fill(.white.opacity(0.12)))
                .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }

    private func heroStat(_ icon: String, _ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) { HugeIcon(icon, size: 15); Text(value).font(.geist(19, .semibold)) }
            Text(label).font(.geist(11)).opacity(0.8)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.12)))
    }

    private var firstWeekCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HugeIcon("hi-calendar", size: 22)
                .frame(width: 44, height: 44)
                .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.12)))
            Text("Your first recap is on Monday").font(.serif(40)).tracking(-1)
            Text("Talk on three days this week to unlock your speaking coach.").font(.geist(13)).opacity(0.8)
        }
        .foregroundStyle(.white)
        .padding(24)
        .frame(maxWidth: .infinity, minHeight: 220, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 20).fill(Palette.hero))
    }

    // MARK: Level

    private var level: some View {
        Card(padding: 20) {
            VStack(spacing: 12) {
                ZStack {
                    Ring(progress: stats.levelProgress, color: Palette.gold, lineWidth: 9)
                    VStack(spacing: 0) {
                        HugeIcon("hi-crown", size: 24).foregroundStyle(Palette.gold)
                        Text("\(stats.level)").font(.serif(32))
                    }
                }
                .frame(width: 120, height: 120)
                Text(stats.levelTitle).font(.geist(15, .semibold))
                Text("\(stats.xpToNext.formatted()) XP to Level \(stats.level + 1)").font(.geist(12)).foregroundStyle(Palette.muted)
            }
            .frame(maxWidth: .infinity)
        }
    }

    // MARK: Speaking coach

    private func coach(_ week: Stats.Week, _ last: Stats.Week) -> some View {
        let fillers = stats.topFillers(weeksAgo)
        return Card {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Label { Text("Speaking coach").font(.geist(14, .semibold)) } icon: {
                        HugeIcon("hi-speed", size: 16)
                            .foregroundStyle(Palette.accentText)
                            .frame(width: 28, height: 28)
                            .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
                    }
                    Spacer()
                    Text("Compared with the week before").font(.geist(12)).foregroundStyle(Palette.muted)
                }
                HStack(spacing: 10) {
                    metric("Fillers a minute", String(format: "%.1f", week.fillersPerMinute),
                           last.fillersPerMinute > 0 ? String(format: "was %.1f", last.fillersPerMinute) : "",
                           zone: 0...0.3, position: min(week.fillersPerMinute / 10, 1),
                           delta: change(week.fillersPerMinute, last.fillersPerMinute, lowerIsBetter: true))
                    metric("Pace", "\(week.pace)", "words a minute",
                           zone: 0.4...0.7, position: min(Double(week.pace) / 250, 1),
                           delta: (130...170).contains(week.pace) ? ("In the clear zone", "hi-check", true) : (week.pace > 170 ? "A little fast" : "Take your time", "hi-info", false))
                    metric("Slips fixed", "\(week.removed)", "this week",
                           zone: 0...0.3, position: min(Double(week.removed) / 300, 1),
                           delta: change(Double(week.removed), Double(last.removed), lowerIsBetter: true))
                }
                HStack(spacing: 12) {
                    HugeIcon("hi-idea", size: 18).foregroundStyle(Palette.gold)
                    if let top = fillers.first {
                        Text("You say \"\(top.word)\" the most. Try a short pause instead. Sayd removes it either way.").font(.geist(13))
                    } else {
                        Text("Barely any fillers this week. Keep it up.").font(.geist(13))
                    }
                    Spacer()
                    ForEach(fillers, id: \.word) { filler in
                        Text("\(filler.word) \(filler.count)")
                            .font(.geist(12, .semibold))
                            .padding(.horizontal, 8).padding(.vertical, 4)
                            .background(Capsule().fill(Palette.surface))
                            .overlay(Capsule().strokeBorder(Palette.line))
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 12)
                .background(RoundedRectangle(cornerRadius: 14).fill(Palette.sunken))
            }
        }
    }

    private func change(_ now: Double, _ before: Double, lowerIsBetter: Bool) -> (String, String, Bool) {
        guard before > 0 else { return ("New this week", "hi-star", true) }
        let pct = Int(abs(now - before) / before * 100)
        let better = lowerIsBetter ? now <= before : now >= before
        return ("\(pct)% \(now <= before ? "fewer" : "more")", now <= before ? "hi-down" : "hi-up", better)
    }

    private func metric(_ label: String, _ value: String, _ unit: String, zone: ClosedRange<Double>, position: Double,
                        delta: (String, String, Bool)) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(.geist(12)).foregroundStyle(Palette.muted)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(value).font(.serif(32))
                Text(unit).font(.geist(12)).foregroundStyle(Palette.muted)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.sunken).frame(height: 6)
                    Capsule().fill(Palette.accentSoft)
                        .frame(width: geo.size.width * (zone.upperBound - zone.lowerBound), height: 6)
                        .offset(x: geo.size.width * zone.lowerBound)
                    Circle().fill(Palette.accent).frame(width: 12, height: 12)
                        .overlay(Circle().strokeBorder(Palette.surface, lineWidth: 2))
                        .offset(x: geo.size.width * position - 6)
                }
            }
            .frame(height: 12)
            HStack(spacing: 5) {
                HugeIcon(delta.1, size: 14)
                Text(delta.0).font(.geist(12, .semibold))
            }
            .foregroundStyle(delta.2 ? Palette.accentText : Palette.warnText)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).fill(Palette.bg))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
    }

    // MARK: Words a day

    private func wordsADay(_ week: Stats.Week) -> some View {
        let top = max(week.daily.max() ?? 0, state.dailyGoal, 1)
        return Card {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Label { Text("Words a day").font(.geist(14, .semibold)) } icon: { HugeIcon("hi-chart", size: 16) }
                    Spacer()
                    Text("Goal \(state.dailyGoal.formatted())").font(.geist(12)).foregroundStyle(Palette.muted)
                }
                GeometryReader { geo in
                    let chart = geo.size.height - 22
                    ZStack(alignment: .bottomLeading) {
                        Rectangle()
                            .fill(Palette.line)
                            .frame(height: 2)
                            .offset(y: -21 - (chart - 2) * CGFloat(state.dailyGoal) / CGFloat(top)) // stays visible at the very top
                        HStack(alignment: .bottom, spacing: 8) {
                            ForEach(Array(week.daily.enumerated()), id: \.offset) { i, words in
                                VStack(spacing: 6) {
                                    RoundedRectangle(cornerRadius: 6)
                                        .fill(words >= state.dailyGoal ? Palette.accent : (words > 0 ? Palette.accentSoft : Palette.sunken))
                                        .frame(height: max(3, chart * CGFloat(words) / CGFloat(top)))
                                        .tip("\(words.formatted()) words")
                                    Text(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i])
                                        .font(.geist(11)).foregroundStyle(Palette.muted).frame(height: 16)
                                }
                                .frame(maxWidth: .infinity)
                            }
                        }
                    }
                    // Pinned to the whole chart area, bottom first, so the bars stand on the bottom and the goal
                    // line stays inside the chart. Before, this group was only as tall as the tallest bar and sat at
                    // the top, which pushed the goal line out of the card (Yves, 9 Nov 2026).
                    .frame(width: geo.size.width, height: geo.size.height, alignment: .bottomLeading)
                }
                .frame(height: 190)
                .clipped()
            }
        }
    }

    // MARK: Badges

    private var badges: some View {
        HStack(spacing: 10) {
            Text("Badges").font(.geist(12, .semibold)).foregroundStyle(Palette.muted).frame(width: 60, alignment: .leading)
            ForEach(stats.badges) { badge in
                HStack(spacing: 8) {
                    HugeIcon(badge.icon, size: 15)
                        .foregroundStyle(badge.earned ? Palette.accentText : Palette.muted)
                        .frame(width: 26, height: 26)
                        .background(Circle().fill(badge.earned ? Palette.accentSoft : Palette.sunken))
                    Text(badge.title).font(.geist(12, .semibold))
                }
                .padding(.leading, 7).padding(.trailing, 12).padding(.vertical, 7)
                .background(Capsule().fill(badge.earned ? Palette.surface : .clear))
                .overlay(Capsule().strokeBorder(Palette.line))
                .opacity(badge.earned ? 1 : 0.55)
            }
            Spacer()
        }
    }
}
