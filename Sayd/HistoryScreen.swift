import AVFoundation
import SwiftUI

/// History: everything you said, by day, with what you said next to what Sayd wrote.
struct HistoryScreen: View {
    @ObservedObject var state: AppState
    @ObservedObject private var player = RecordingPlayer.shared
    @State private var query = ""
    @State private var appFilter: String? = nil
    @State private var selectedID: UUID?
    @State private var showRaw = false
    @State private var justCopied: String?
    /// A restyled version on show, not saved until you press Keep (Pro).
    @State private var restyled: Restyled?
    @State private var restyling: WritingMode?
    @State private var restyleFailed = false

    private struct Restyled: Equatable {
        var id: UUID
        var mode: WritingMode
        var text: String
    }

    private var filtered: [HistoryEntry] {
        state.history.filter { entry in
            (appFilter == nil || entry.appName == appFilter)
                && (query.isEmpty
                    || entry.cleaned.localizedCaseInsensitiveContains(query)
                    || entry.raw.localizedCaseInsensitiveContains(query))
        }
    }

    /// The apps you use most, for the filter buttons.
    private var topApps: [(name: String, bundleID: String?)] {
        var counts: [String: (Int, String?)] = [:]
        for entry in state.history {
            guard let name = entry.appName else { continue }
            let current = counts[name] ?? (0, entry.bundleID)
            counts[name] = (current.0 + 1, current.1 ?? entry.bundleID)
        }
        return counts.sorted { $0.value.0 > $1.value.0 }.prefix(5).map { ($0.key, $0.value.1) }
    }

    private var selected: HistoryEntry? {
        filtered.first { $0.id == selectedID } ?? filtered.first
    }

    var body: some View {
        HStack(spacing: 0) {
            list
            Divider().overlay(Palette.line)
            detail.frame(width: 440)
        }
        .onAppear { openFocus(); state.pruneFailed() }
        .onChange(of: state.historyFocus) { openFocus() }
        .onChange(of: selected?.id) { restyled = nil; restyling = nil; restyleFailed = false }
    }

    /// Opens the dictation picked in Home's Recent card, with no search or app filter hiding it.
    private func openFocus() {
        guard let id = state.historyFocus else { return }
        query = ""
        appFilter = nil
        selectedID = id
        showRaw = false
        state.historyFocus = nil
    }

    // MARK: List

    private var list: some View {
        let stats = state.stats
        let week = stats.summary()
        return VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .lastTextBaseline) {
                Text("History").font(.serif(34)).tracking(-0.8)
                Spacer()
                Pill(icon: "hi-wave", text: "\(week.words.formatted()) words this week", iconColor: Palette.accentText,
                     background: Palette.accentSoft, foreground: Palette.accentText)
                Pill(icon: "hi-flash", text: "\(HomeScreen.duration(week.savedMinutes)) saved", iconColor: Palette.gold)
            }

            HStack(spacing: 8) {
                HStack(spacing: 8) {
                    HugeIcon("hi-search", size: 16).foregroundStyle(Palette.muted)
                    TextField("Search what you said", text: $query)
                        .textFieldStyle(.plain)
                        .font(.geist(13))
                    if !query.isEmpty {
                        Button { query = "" } label: { HugeIcon("hi-close", size: 14).foregroundStyle(Palette.muted) }
                            .buttonStyle(.pointer)
                    }
                }
                .padding(.horizontal, 12)
                .frame(height: 36)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))

                HStack(spacing: 4) {
                    filterButton(nil, label: "All") { HugeIcon("hi-history", size: 15) }
                    ForEach(topApps, id: \.name) { app in
                        filterButton(app.name, label: "") { AppIconView(bundleID: app.bundleID, name: app.name, size: 18) }
                    }
                }
                .padding(3)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
            }

            if filtered.isEmpty && failedShown.isEmpty {
                empty
            } else {
                SaydScroll {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        // Dictations that didn't go through come first, so they're easy to try again.
                        if !failedShown.isEmpty {
                            SectionLabel(text: "Didn't go through").padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
                            ForEach(failedShown) { item in failedRow(item) }
                        }
                        ForEach(groups, id: \.label) { group in
                            SectionLabel(text: group.label).padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
                            ForEach(Array(group.entries.enumerated()), id: \.element.id) { index, entry in
                                row(entry).rise(min(Double(index), 10) * 0.03)
                            }
                        }
                    }
                    .padding(.bottom, 20)
                }
            }
        }
        .padding(.top, 28)
        .padding(.horizontal, 32)
    }

    private func filterButton<Icon: View>(_ app: String?, label: String, @ViewBuilder icon: () -> Icon) -> some View {
        let on = appFilter == app
        return Button { appFilter = app } label: {
            HStack(spacing: 6) {
                icon()
                if !label.isEmpty { Text(label).font(.geist(12, .semibold)) }
            }
            .foregroundStyle(on ? Palette.ink : Palette.muted)
            .padding(.horizontal, 9)
            .frame(height: 30)
            .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.surface : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .tip(app ?? "All apps")
    }

    /// Failed dictations, hidden while you search or filter by app, since they have no text to match.
    private var failedShown: [FailedDictation] {
        query.isEmpty && appFilter == nil ? state.failed : []
    }

    private func failedRow(_ item: FailedDictation) -> some View {
        HStack(spacing: 12) {
            AppIconView(bundleID: item.bundleID, name: item.appName, size: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.heard.isEmpty ? "Your \(Self.length(item.speakSeconds)) recording" : item.heard)
                    .font(.geist(13))
                    .lineLimit(1)
                    .truncationMode(.tail)
                Text(item.reason == "No internet connection"
                     ? "No internet connection. Check your Wi-Fi, then try again. Kept on this Mac until you do."
                     : "\(item.reason). Kept on this Mac until you try again or delete it.")
                    .font(.geist(11.5))
                    .foregroundStyle(Palette.muted)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(item.date.shortTime)
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
            // Listen to it, or save it to Downloads (3 Dec 2026): it's the only copy of what was said.
            let playingThis = player.playing != nil && player.playing == RecordingStore.wavIfMade(for: item)
            Button { if let url = RecordingStore.wav(for: item) { player.toggle(url) } } label: {
                HugeIcon(playingThis ? "hi-pause" : "hi-play", size: 15)
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 28, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.pointer)
            .tip(playingThis ? "Pause" : "Play the recording")
            Button {
                if let url = RecordingStore.wav(for: item) {
                    state.flash(RecordingStore.saveToDownloads(url, date: item.date) ? "Saved to Downloads" : "Couldn't save to Downloads.")
                }
            } label: {
                HugeIcon("hi-download", size: 15)
                    .foregroundStyle(Palette.muted)
                    .frame(width: 28, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.pointer)
            .tip("Save the recording to Downloads")
            Button { state.retry(item.id, fromPill: false) } label: {
                HStack(spacing: 5) {
                    HugeIcon("hi-refresh", size: 14)
                    Text("Try again").font(.geist(12, .semibold))
                }
                .foregroundStyle(Palette.accentText)
                .padding(.horizontal, 10)
                .frame(height: 28)
                .background(Capsule().fill(Palette.accentSoft))
            }
            .buttonStyle(.pointer)
            .disabled(state.phase != .idle)
            Button { state.removeFailed(item.id) } label: {
                HugeIcon("hi-trash", size: 15)
                    .foregroundStyle(Palette.muted)
                    .frame(width: 28, height: 28)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.pointer)
            .tip("Delete the recording")
            if item.reason != "No internet connection" {
                Button { state.openFeedback(.failed, style: item.mode.title, app: item.appName) } label: {
                    HugeIcon("hi-message", size: 15)
                        .foregroundStyle(Palette.muted)
                        .frame(width: 28, height: 28)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .tip("Tell us what went wrong")
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.warnBg.opacity(0.55)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.warnText.opacity(0.18)))
        .padding(.bottom, 4)
    }

    /// "0:12" for a recording's length.
    static func length(_ seconds: Double?) -> String {
        let total = Int((seconds ?? 0).rounded())
        return String(format: "%d:%02d", total / 60, total % 60)
    }

    private var groups: [(label: String, entries: [HistoryEntry])] {
        let calendar = Calendar.current
        var result: [(label: String, entries: [HistoryEntry])] = []
        // One label per day, worked out once (formatting a date for every dictation was slow).
        var labels: [Date: String] = [:]
        for entry in filtered {
            let day = calendar.startOfDay(for: entry.date)
            let label: String
            if let known = labels[day] { label = known } else {
                if calendar.isDateInToday(day) { label = "Today" }
                else if calendar.isDateInYesterday(day) { label = "Yesterday" }
                else { label = day.formatted(.dateTime.weekday(.wide).day().month(.wide)) }
                labels[day] = label
            }
            // History is newest first, so a day's dictations sit together.
            if result.last?.label == label {
                result[result.count - 1].entries.append(entry)
            } else if let index = result.firstIndex(where: { $0.label == label }) {
                result[index].entries.append(entry)
            } else {
                result.append((label, [entry]))
            }
        }
        return result
    }

    private func row(_ entry: HistoryEntry) -> some View {
        let on = entry.id == selected?.id
        // Like Home's Recent rows: click the row to open it, and the copy button copies (Yves, 11 Nov 2026).
        return HStack(spacing: 12) {
                AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
                Text(entry.cleaned.replacingOccurrences(of: "\n", with: " "))
                    .font(.geist(13))
                    .lineLimit(1)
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
            .padding(10)
            .hoverRow()
            .background(RoundedRectangle(cornerRadius: 12).fill(on ? Palette.surface : .clear))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? Palette.accent : .clear))
            .contentShape(Rectangle())
            .onTapGesture { selectedID = entry.id; showRaw = false }
            .linkPointer()
            .accessibilityElement(children: .contain)
            .accessibilityLabel(entry.cleaned)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { selectedID = entry.id; showRaw = false }
    }

    private var empty: some View {
        VStack(spacing: 14) {
            HugeIcon(query.isEmpty ? "hi-history" : "hi-search", size: 40)
                .foregroundStyle(Palette.accentText)
                .frame(width: 96, height: 96)
                .background(Circle().fill(Palette.accentSoft))
            Text(query.isEmpty ? "Nothing said yet" : "No match for that").font(.serif(30))
            Text(query.isEmpty
                 ? "Every dictation is kept here on your Mac, with what you said next to what Sayd wrote."
                 : "Try fewer words, or pick a different app.")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 380)
            if !query.isEmpty || appFilter != nil {
                Button("Clear search") { query = ""; appFilter = nil }.buttonStyle(PrimaryButton(color: Palette.ink, text: Palette.bg))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
        .padding(.bottom, 24)
    }

    // MARK: Detail

    @ViewBuilder
    private var detail: some View {
        if let entry = selected {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 34)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(entry.appName ?? "Unknown app").font(.geist(14, .semibold))
                        Text(when(entry)).font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
                    }
                    Spacer()
                    if let mode = entry.mode {
                        Pill(icon: mode.icon, text: mode.shortTitle, iconColor: Palette.accentText,
                             background: Palette.accentSoft, foreground: Palette.accentText)
                    }
                }

                // The recording sits at the top, so it's always in reach however long the dictation (4 Dec 2026).
                // The text below scrolls in its own box. Kept on this Mac for the chosen time (Settings › AI and privacy).
                if RecordingStore.has(entry.id) {
                    RecordingBar(state: state, url: RecordingStore.url(entry.id), date: entry.date, seconds: entry.speakSeconds)
                        .id(entry.id)
                }

                Segmented(options: [(value: false, label: "Sayd", icon: Optional("hi-sparkles")),
                                    (value: true, label: "What you said", icon: Optional("hi-mic"))],
                          selection: $showRaw)
                    .fixedSize()

                SaydScroll {
                    Group {
                        if showRaw {
                            DiffText(raw: entry.raw, cleaned: entry.cleaned)
                        } else {
                            Text(shownText(entry))
                        }
                    }
                    .font(.geist(15))
                    .lineSpacing(5)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(18)
                }
                .background(RoundedRectangle(cornerRadius: 14).fill(Palette.bg))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(current(entry) == nil ? Palette.line : Palette.accent))
                .animation(.easeOut(duration: 0.2), value: restyled)

                restyleBar(entry)

                if NoteSummaryView.worthIt(entry) {
                    NoteSummaryView(state: state, entry: entry)
                }

                HStack(spacing: 8) {
                    stat("hi-flash", entry.seconds.map { String(format: "%.1fs", $0) } ?? "–", "to write", Palette.gold)
                    stat("hi-check", "\(max(0, Stats.words(entry.raw) - Stats.words(entry.cleaned)))", "slips removed", Palette.accentText)
                    stat("hi-mic", entry.speakSeconds.map { "\(Int($0.rounded()))s" } ?? "~\(max(1, Int((Double(Stats.words(entry.raw)) / 150 * 60).rounded())))s", "of talking", Palette.muted)
                }

                HStack(spacing: 8) {
                    Button { copied("clean", shownText(entry)) } label: {
                        HStack(spacing: 7) {
                            HugeIcon(justCopied == "clean" ? "hi-check" : "hi-copy", size: 16)
                                .scaleEffect(justCopied == "clean" ? 1.2 : 1)
                            Text(justCopied == "clean" ? "Copied" : "Copy")
                                .contentTransition(.interpolate)
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButton())
                    Button { copied("raw", entry.raw) } label: {
                        HStack(spacing: 7) {
                            HugeIcon(justCopied == "raw" ? "hi-check" : "hi-mic", size: 16)
                                .scaleEffect(justCopied == "raw" ? 1.2 : 1)
                            Text(justCopied == "raw" ? "Copied" : "Copy original")
                        }
                    }
                    .buttonStyle(SecondaryButton())
                    Button { askDelete(entry) } label: {
                        HugeIcon("hi-trash", size: 16).foregroundStyle(Palette.warnText)
                    }
                    .buttonStyle(SecondaryButton())
                    .tip("Delete")
                }
            }
            .padding(28)
            .frame(maxHeight: .infinity, alignment: .top)
            .background(Palette.surface)
        } else {
            Palette.surface
        }
    }

    // MARK: Restyle (Pro)

    private func current(_ entry: HistoryEntry) -> Restyled? {
        restyled?.id == entry.id ? restyled : nil
    }

    private func shownText(_ entry: HistoryEntry) -> String {
        current(entry)?.text ?? entry.cleaned
    }

    /// "Restyle" with the other styles. Picking one writes the dictation again from what you said;
    /// Keep saves it in History, Back shows the saved version again.
    @ViewBuilder
    private func restyleBar(_ entry: HistoryEntry) -> some View {
        let isPro = Account.shared.isPro
        if let shown = current(entry) {
            HStack(spacing: 8) {
                HugeIcon(shown.mode.icon, size: 15).foregroundStyle(Palette.accentText)
                Text("Restyled as \(shown.mode.shortTitle)").font(.geist(13, .semibold)).foregroundStyle(Palette.accentText)
                Spacer()
                Button("Back") { withAnimation(.snappy) { restyled = nil } }
                    .buttonStyle(SoftButton())
                Button {
                    state.keepRestyle(entry, text: shown.text, mode: shown.mode)
                    withAnimation(.snappy) { restyled = nil }
                } label: {
                    HStack(spacing: 6) { HugeIcon("hi-check", size: 14); Text("Keep this") }
                }
                .buttonStyle(PrimaryButton())
            }
            .transition(.opacity)
        } else {
            VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Text("Restyle").font(.geist(12, .semibold)).foregroundStyle(Palette.muted).padding(.trailing, 2).fixedSize()
                ForEach(WritingMode.allCases.filter { $0 != (entry.mode ?? .instant) }) { mode in
                    Button { restyle(entry, to: mode) } label: {
                        HStack(spacing: 5) {
                            if restyling == mode { Spinner(size: 12, color: Palette.accentText) } else { HugeIcon(mode.icon, size: 13) }
                            Text(mode.shortTitle).font(.geist(12, .semibold)).lineLimit(1)
                        }
                        .fixedSize()
                        .foregroundStyle(Palette.ink)
                        .padding(.horizontal, 10)
                        .frame(height: 28)
                        .background(Capsule().fill(Palette.sunken))
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.pointer)
                    .disabled(restyling != nil)
                    .tip(isPro ? "Write it again as \(mode.title)" : "Restyling is part of Pro")
                }
                if !isPro { ProBadge() }
                Spacer(minLength: 0)
            }
            // On its own line, so the styles never get squeezed and the whole message can be read.
            if restyleFailed {
                Text("That restyle didn't go through. Try it again in a moment.")
                    .font(.geist(12)).foregroundStyle(Palette.warnText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            }
            .transition(.opacity)
        }
    }

    private func restyle(_ entry: HistoryEntry, to mode: WritingMode) {
        guard Account.shared.isPro else { state.openSettings(.account); return }
        restyling = mode
        restyleFailed = false
        let id = entry.id
        Task {
            do {
                let text = try await state.restyle(entry, to: mode)
                if selected?.id == id { withAnimation(.snappy) { restyled = Restyled(id: id, mode: mode, text: text) } }
            } catch {
                debugLog("Sayd: restyle failed:", error)
                restyleFailed = true
            }
            restyling = nil
        }
    }

    private func askDelete(_ entry: HistoryEntry) {
        state.confirm = ConfirmRequest(
            title: "Delete this dictation?",
            message: "It's removed from this Mac, and its words stop counting toward your streak and progress. This can't be undone.",
            confirmTitle: "Delete"
        ) { [state] in
            state.deleteHistory(entry)
        }
    }

    private func copied(_ tag: String, _ text: String) {
        state.copy(text)
        withAnimation(.spring(duration: 0.35, bounce: 0.5)) { justCopied = tag }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
            if justCopied == tag { withAnimation(.spring(duration: 0.3)) { justCopied = nil } }
        }
    }

    private func stat(_ icon: String, _ value: String, _ label: String, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                HugeIcon(icon, size: 15).foregroundStyle(color)
                Text(value).font(.geist(17, .semibold))
            }
            Text(label).font(.geist(11)).foregroundStyle(Palette.muted)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.sunken))
    }

    private func when(_ entry: HistoryEntry) -> String {
        let day = Calendar.current.isDateInToday(entry.date) ? "Today" : entry.date.formatted(.dateTime.day().month())
        var parts = ["\(day), \(entry.date.shortTime)"]
        if let engine = entry.engine {
            // Cloud entries are saved as "Provider, model". Only admins with developer options on see the provider.
            if engine.contains(",") {
                parts.append(Account.developerOptionsOn
                             ? String(engine.split(separator: ",")[0]).trimmingCharacters(in: .whitespaces)
                             : "Cloud")
            } else {
                parts.append("This Mac")
            }
        }
        return parts.joined(separator: "  ·  ")
    }
}


/// Plays one recording at a time, for History's recording bars.
@MainActor
final class RecordingPlayer: NSObject, ObservableObject, AVAudioPlayerDelegate {
    static let shared = RecordingPlayer()
    @Published private(set) var playing: URL?
    @Published var position: Double = 0
    @Published private(set) var duration: Double = 0
    private(set) var loaded: URL?
    private var player: AVAudioPlayer?
    private var timer: Timer?

    func toggle(_ url: URL) {
        if playing == url { player?.pause(); playing = nil; timer?.invalidate(); return }
        if loaded != url || player == nil {
            player?.stop()
            guard let p = try? AVAudioPlayer(contentsOf: url) else { return }
            p.delegate = self
            p.prepareToPlay()
            player = p
            loaded = url
            duration = p.duration
            position = 0
        }
        player?.play()
        playing = url
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.position = self?.player?.currentTime ?? 0 }
        }
    }

    func seek(_ url: URL, to fraction: Double) {
        if loaded != url { toggle(url) }
        guard let p = player else { return }
        p.currentTime = max(0, min(1, fraction)) * p.duration
        position = p.currentTime
    }

    func stop(_ url: URL) {
        guard loaded == url else { return }
        player?.stop(); player = nil; loaded = nil; playing = nil; timer?.invalidate(); position = 0
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in
            self.playing = nil
            self.timer?.invalidate()
            self.position = 0
            self.player?.currentTime = 0
        }
    }
}

/// A kept recording: play and pause, a line to click and jump, its length, and Save to Downloads.
struct RecordingBar: View {
    @ObservedObject var state: AppState
    let url: URL
    let date: Date
    let seconds: Double?
    @ObservedObject private var player = RecordingPlayer.shared

    var body: some View {
        let playing = player.playing == url
        let loaded = player.loaded == url
        let dur = loaded && player.duration > 0 ? player.duration : (seconds ?? 0)
        let pos = loaded ? player.position : 0
        HStack(spacing: 12) {
            Button { player.toggle(url) } label: {
                HugeIcon(playing ? "hi-pause" : "hi-play", size: 15)
                    .foregroundStyle(Palette.onAccent)
                    .frame(width: 32, height: 32)
                    .background(Circle().fill(Palette.accent))
            }
            .buttonStyle(.plain)
            .linkPointer()
            .tip(playing ? "Pause" : "Play your recording")
            .accessibilityLabel(playing ? "Pause the recording" : "Play the recording")
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.line).frame(height: 4)
                    Capsule().fill(Palette.accent).frame(width: g.size.width * CGFloat(dur > 0 ? min(1, pos / dur) : 0), height: 4)
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
                .onTapGesture { p in player.seek(url, to: Double(p.x / max(1, g.size.width))) }
            }
            .frame(height: 20)
            Text("\(RecordingStore.length(pos)) / \(RecordingStore.length(dur))")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .monospacedDigit()
            Button {
                state.flash(RecordingStore.saveToDownloads(url, date: date) ? "Saved to Downloads" : "Couldn't save to Downloads.")
            } label: {
                HStack(spacing: 6) { HugeIcon("hi-download", size: 15); Text("Save") }
            }
            .buttonStyle(SoftButton())
            .tip("Save the recording to Downloads")
        }
        .padding(.leading, 8).padding(.trailing, 6).padding(.vertical, 6)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.sunken))
        .onDisappear { player.stop(url) }
    }
}
