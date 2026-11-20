import SwiftUI

/// History, ported from Android's History.kt: on the deep green, search, a card for a dictation that didn't go
/// through, then the dictations by day. Tap one to see what you said next to what Sayd wrote.
struct HistoryScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @Binding var expanded: Int64
    let onRetry: () -> Void
    /// How far History has grown, 0 to 1: the list fades in after the first part, like Android.
    var progress: CGFloat = 1
    @State private var query = ""

    private var shown: [Store.Entry] {
        let q = query.trimmingCharacters(in: .whitespaces)
        if q.isEmpty { return state.history }
        return state.history.filter {
            $0.text.localizedCaseInsensitiveContains(q) || $0.raw.localizedCaseInsensitiveContains(q) || appName($0.app).localizedCaseInsensitiveContains(q)
        }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    Text("Your history").sayd(40, c.onHero, serif: true).padding(.top, 24).accessibilityAddTraits(.isHeader)
                    Text("Tap one to see what you said next to what Sayd wrote.").sayd(15, c.onHeroMuted, line: 21).padding(.top, 6)
                    if let f = state.failed { FailedCard(state: state, failed: f, onRetry: onRetry) }
                    if state.history.count > 3 { SearchField(query: $query) }
                    if !query.isEmpty && shown.isEmpty { Text("Nothing matches “\(query)”.").sayd(15, c.onHeroMuted).padding(.top, 20) }
                    if state.history.isEmpty {
                        Text("Nothing yet. Tap the mic and talk, or switch to the Sayd keyboard in any app.").sayd(15, c.onHeroMuted, line: 21).padding(.top, 28)
                    }
                    let list = shown
                    ForEach(Array(list.enumerated()), id: \.element.time) { i, e in
                        let day = dayLabel(e.date)
                        if i == 0 || dayLabel(list[i - 1].date) != day {
                            Label2(day, color: c.heroAccent).padding(.top, 24).padding(.bottom, 4)
                        }
                        HistoryRow(state: state, entry: e, open: expanded == e.time) {
                            animate(.smooth(350)) { expanded = expanded == e.time ? 0 : e.time }
                        }
                        .id(e.time)
                    }
                }
                .padding(.horizontal, 20).padding(.bottom, 120)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.immediately)
            .onAppear { if expanded != 0 { proxy.scrollTo(expanded, anchor: .top) } }
            .opacity(Double(max(0, min(1, (progress - 0.15) / 0.55))))
        }
        .background(c.hero.ignoresSafeArea())
    }
}

private struct FailedCard: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let failed: Store.Failed
    let onRetry: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            Hi("hi_alert", c.heroAccent, 20)
            VStack(alignment: .leading, spacing: 0) {
                Text("One didn't go through").sayd(15, c.onHero, .semibold)
                let t = time(failed.time)
                Text("\(appName(failed.app)), \(t == "Now" ? "just now" : "at \(t)"). Kept on this iPhone for 24 hours.").sayd(13, c.onHeroMuted, line: 18)
                TextLink("Delete", color: c.onHeroMuted) {
                    state.confirm = ConfirmRequest(icon: "hi_trash", title: "Delete this recording?",
                        message: "It didn't go through, so this is the only copy of what you said. Once it's deleted, you can't try it again.",
                        confirmTitle: "Delete") { Store.clearFailed(); state.refresh() }
                }
            }
            Spacer(minLength: 0)
            PrimaryButton("Try again", fill: c.heroAccent, ink: c.onHeroAccent, action: onRetry).fixedSize()
        }
        .padding(.leading, 16).padding(.trailing, 10).padding(.vertical, 12)
        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .padding(.top, 20)
    }
}

private struct HistoryRow: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let entry: Store.Entry
    let open: Bool
    let onToggle: () -> Void

    var body: some View {
        let e = entry
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                Circle().fill(c.heroAccent).frame(width: 10, height: 10).padding(.top, 5)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 0) {
                        Text(appName(e.app)).sayd(15, c.onHero, .semibold).lineLimit(1)
                        Text("  ·  \(time(e.time))  ·  \(Writer.shortTitle(e.mode))").sayd(12.5, c.onHeroMuted).lineLimit(1)
                    }
                    if !open { Text(e.text).sayd(15, c.onHero, line: 21).lineLimit(2).transition(.opacity) }
                }
                .padding(.leading, 12).padding(.trailing, 8)
                Spacer(minLength: 0)
                Hi("hi_arrow_down", c.onHeroMuted, 20).rotationEffect(.degrees(open ? 180 : 0))
            }
            .padding(.vertical, 14).frame(minHeight: 64)
            .tap(open ? "Close" : "Show what you said", scale: 0.99, onToggle)
            .accessibilityValue(open ? "Open" : "Closed")

            if open {
                VStack(alignment: .leading, spacing: 0) {
                    Text("You said").sayd(12, c.onHeroMuted, .semibold)
                    Text(e.raw).sayd(15, c.onHeroMuted, line: 22).padding(.top, 4).textSelection(.enabled)
                    Text("Sayd wrote, in \(Writer.shortTitle(e.mode))").sayd(12, c.heroAccent, .semibold).padding(.top, 14)
                    Text(e.text).sayd(15, c.onHero, line: 22).padding(.top, 4).textSelection(.enabled)
                    HStack(spacing: 12) {
                        PrimaryButton("Copy", icon: "hi_copy", fill: c.heroAccent, ink: c.onHeroAccent) {
                            state.copy(e.text)
                            state.toast = "Copied"
                        }
                        .fixedSize()
                        TextLink("Delete", color: c.onHeroMuted, icon: "hi_trash") {
                            state.confirm = ConfirmRequest(icon: "hi_trash", title: "Delete this dictation?",
                                message: "It's removed from History on this iPhone. This can't be undone.",
                                confirmTitle: "Delete") {
                                Store.removeEntry(e.time)
                                state.refresh()
                                state.toast = "Deleted"
                            }
                        }
                    }
                    .padding(.top, 14)
                }
                .padding(.bottom, 18)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
            Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1)
        }
        .clipped()
    }
}

private struct SearchField: View {
    @Environment(\.c) var c
    @Binding var query: String
    var body: some View {
        HStack(spacing: 10) {
            Hi("hi_search", c.onHeroMuted, 18)
            TextField("", text: $query, prompt: Text("Search what you said").foregroundStyle(c.onHeroMuted))
                .font(.geist(15)).foregroundStyle(c.onHero).tint(c.heroAccent)
                .accessibilityLabel("Search History")
            if !query.isEmpty {
                Hi("hi_close", c.onHeroMuted, 18).frame(width: 40, height: 40).tap("Clear the search") { query = "" }
            }
        }
        .padding(.horizontal, 14).frame(minHeight: 48)
        .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .padding(.top, 18)
    }
}

private func dayLabel(_ d: Date) -> String {
    let cal = Calendar.current
    if cal.isDateInToday(d) { return "Today" }
    if cal.isDateInYesterday(d) { return "Yesterday" }
    return d.formatted(.dateTime.weekday(.wide).day().month(.wide))
}
