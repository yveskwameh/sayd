import SwiftUI

/// The whole app: sign-in, setup or the tabs, with the talk screen, the toast and questions on top.
/// A port of Android's SaydApp (App.kt).
struct RootView: View {
    @Bindable var state: SaydState
    @Environment(\.colorScheme) private var system
    @State private var talk = TalkController()
    @State private var talkShown = false

    private var dark: Bool {
        switch state.appearance {
        case "light": false
        case "dark": true
        default: system == .dark
        }
    }

    var body: some View {
        let colors = dark ? SaydColors.dark : SaydColors.light
        ZStack {
            colors.bg.ignoresSafeArea()
            Group {
                switch state.screen {
                case .signIn:
                    SignInScreen { token, email in
                        Store.setToken(token, email: email)
                        // Every sign-in goes through setup, which shows only what's still off.
                        Store.setupDone = false
                        state.refresh(initial: true)
                    }
                case .setup:
                    SetupScreen(state: state, onFirstTalk: { talk.start(state, first: true) })
                case .main:
                    MainScreens(state: state, onTalk: { talk.start(state, first: false) }, onRetry: { talk.retryFailed(state) })
                }
            }
            .accessibilityHidden(state.talk != .closed || state.confirm != nil)

            if SessionEngine.shared.showScreen && state.screen == .main {
                SessionScreen(state: state) { animate(.smooth(300)) { SessionEngine.shared.showScreen = false } }
                    .transition(.opacity)
                    .zIndex(4)
            }

            if talkShown {
                // Grows out of the mic and shrinks back into it when it closes (Android's flood).
                TalkScreen(state: state, talk: talk) { talkShown = false }
                    .zIndex(5)
            }

            if let toast = state.toast {
                VStack {
                    Spacer()
                    Text(toast).font(.geist(14, .medium)).foregroundStyle(colors.bg)
                        .padding(.horizontal, 18).padding(.vertical, 12)
                        .background(colors.ink, in: Capsule())
                        .padding(.horizontal, 24).padding(.bottom, 104)
                        .accessibilityAddTraits(.updatesFrequently)
                }
                .transition(.opacity.combined(with: .move(edge: .bottom)))
                .zIndex(6)
                .task(id: toast) {
                    UIAccessibility.post(notification: .announcement, argument: toast)
                    try? await Task.sleep(for: .milliseconds(1800))
                    animate(.smooth(250)) { state.toast = nil }
                }
            }

            if let req = state.confirm {
                ConfirmDialog(request: req) { if state.confirm?.id == req.id { state.confirm = nil } }
                    .zIndex(7)
            }
        }
        .environment(\.c, colors)
        .preferredColorScheme(state.appearance == "system" ? nil : (dark ? .dark : .light))
        .onChange(of: state.talk == .closed) { _, closed in if !closed { talkShown = true } }
        .animation(.smooth(250), value: state.toast)
    }
}

/// The tabs, the dock and the pages that slide over them.
struct MainScreens: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let onTalk: () -> Void
    let onRetry: () -> Void
    @State private var expanded: Int64 = 0
    /// History opening: 0 is the history card on Home (or the History tab in the dock), 1 is the whole screen.
    @State private var histP: CGFloat = 0
    @State private var histShown = false
    @State private var histFromHome = true
    /// History stays under Settings while Settings rises over it, then goes (Android's leavingToSettings).
    @State private var leavingToSettings = false
    @State private var tapeFrame = CGRect.zero
    @State private var dockFrame = CGRect.zero

    var body: some View {
        ZStack(alignment: .bottom) {
            ZStack {
                if state.tab == .home || histShown {
                    HomeScreen(state: state,
                               onOpenHistory: { expanded = 0; pick(.history) },
                               onOpenEntry: { expanded = $0; pick(.history) })
                        // Back from Settings, Home settles down into place from just above (Android, 12 Nov 2026).
                        .transition(.asymmetric(insertion: .opacity.combined(with: .offset(y: -32)), removal: .opacity))
                        .zIndex(0)
                }
                if histShown {
                    GeometryReader { g in
                        let origin = g.frame(in: .global).origin
                        let full = CGRect(x: -g.safeAreaInsets.leading, y: -g.safeAreaInsets.top,
                                          width: g.size.width + g.safeAreaInsets.leading + g.safeAreaInsets.trailing,
                                          height: g.size.height + g.safeAreaInsets.top + g.safeAreaInsets.bottom)
                        HistoryScreen(state: state, expanded: $expanded, onRetry: onRetry, progress: histP)
                            .mask(GrowShape(from: source.offsetBy(dx: -origin.x, dy: -origin.y), to: full, progress: histP))
                    }
                    // History reaches the bottom edge, under the dock, like Android.
                    .ignoresSafeArea(edges: .bottom)
                    .zIndex(leavingToSettings || state.tab == .settings ? 0.5 : 2)
                }
                if state.tab == .settings {
                    SettingsScreen(state: state)
                        .transition(.asymmetric(insertion: .opacity.combined(with: .offset(y: 40)), removal: .move(edge: .bottom).combined(with: .opacity)))
                        .zIndex(1)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .onPreferenceChange(TapeFrameKey.self) { tapeFrame = $0 }
            .accessibilityHidden(state.detail != nil)

            HStack(spacing: 12) {
                Dock(tab: state.tab) { pick($0) }
                    .background(GeometryReader { g in Color.clear.onAppear { dockFrame = g.frame(in: .global) }.onChange(of: g.frame(in: .global)) { _, f in dockFrame = f } })
                MicButton(onDark: state.tab == .history, action: onTalk)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
            .accessibilityHidden(state.detail != nil)
            .zIndex(3)

            if let d = state.detail {
                DetailScreen(state: state, detail: d, backTo: backTo)
                    .id(d)
                    .transition(.asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .move(edge: .trailing)))
                    .zIndex(4)
            }
        }
        .animation(.smooth(420), value: state.details)
    }

    /// Where History grows from: the history card when it opens from Home, the History tab in the dock otherwise.
    private var source: CGRect {
        if histFromHome && tapeFrame != .zero { return tapeFrame }
        if dockFrame != .zero {
            return CGRect(x: dockFrame.minX + dockFrame.width / 3, y: dockFrame.minY, width: dockFrame.width / 3, height: dockFrame.height)
        }
        return CGRect(x: 0, y: 300, width: 400, height: 140)
    }

    private var backTo: String {
        if state.details.count > 1 { return detailTitle(state.details[state.details.count - 2]) }
        return switch state.tab { case .home: "Home"; case .history: "History"; case .settings: "Settings" }
    }

    private func pick(_ t: Tab) {
        let from = state.tab
        state.closeDetails()
        guard t != from else { return }
        if t == .history {
            histFromHome = from == .home
            leavingToSettings = false
            histShown = true
            animate(.smooth(480)) { state.tab = .history }
            // One frame later, so History is laid out before it starts growing.
            DispatchQueue.main.async { animate(.smooth(560)) { histP = 1 } }
        } else if from == .history {
            if t == .home {
                // History shrinks back into the history card.
                histFromHome = true
                animate(.smooth(480)) { histP = 0; state.tab = .home }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { if state.tab != .history { histShown = false } }
            } else {
                // To Settings: History stays under Settings while it rises, then goes.
                leavingToSettings = true
                animate(.smooth(420)) { state.tab = t }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                    if state.tab != .history { histShown = false; histP = 0 }
                    leavingToSettings = false
                }
            }
        } else {
            animate(.smooth(480)) { state.tab = t }
        }
    }
}

/// The frame of the history card on Home, so History can grow out of it.
struct TapeFrameKey: PreferenceKey {
    static let defaultValue = CGRect.zero
    static func reduce(value: inout CGRect, nextValue: () -> CGRect) { let n = nextValue(); if n != .zero { value = n } }
}

/// A rounded rectangle that grows from one frame to another; only this clip moves, so nothing is laid out again.
struct GrowShape: Shape {
    var from: CGRect
    var to: CGRect
    var progress: CGFloat
    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }
    func path(in _: CGRect) -> Path {
        let p = max(0, min(1, progress))
        let r = CGRect(x: from.minX + (to.minX - from.minX) * p, y: from.minY + (to.minY - from.minY) * p,
                       width: from.width + (to.width - from.width) * p, height: from.height + (to.height - from.height) * p)
        return Path(roundedRect: r, cornerRadius: max(0.5, 28 * (1 - p)), style: .continuous)
    }
}

/// Recording, writing and copying for the talk screen, Android's startTalk, finishTalk, restyle and copyAndClose.
@Observable
@MainActor
final class TalkController {
    var recorder: Recorder?
    private var engine = "Instant"
    private var spokeSecs = 0.0

    func start(_ state: SaydState, first: Bool) {
        Task {
            if !Recorder.permitted {
                guard await Recorder.askPermission() else {
                    state.refresh()
                    state.toast = "Sayd needs the microphone. Turn it on in Settings, under Sayd"
                    return
                }
                state.refresh()
            }
            state.firstTalk = first
            SessionEngine.shared.end()
            let r = Recorder()
            do {
                try r.start()
                recorder = r
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                state.talk = .listening
            } catch {
                state.talk = .problem("Sayd couldn't start the microphone. Try again.")
            }
        }
    }

    func cancel(_ state: SaydState) {
        recorder?.cancel()
        recorder = nil
        state.talk = .closed
    }

    func finish(_ state: SaydState) {
        guard let r = recorder else { return }
        recorder = nil
        let (wav, secs) = r.stop()
        spokeSecs = secs
        if secs < 0.4 { state.talk = .problem("That was too short. Hold on a moment longer and try again."); return }
        guard Store.token != nil else { state.talk = .problem("Sign in to Sayd again."); return }
        state.talk = .writing(mode: Store.mode)
        Task {
            do {
                let res = try await Dictation.run(wav, app: nil)
                engine = res.engine
                state.talk = .result(raw: res.raw, text: res.text, mode: res.mode, note: res.note)
                if state.firstTalk { state.screen = .main; state.tab = .home }
            } catch is Dictation.NothingHeard {
                state.talk = .problem("Sayd didn't catch any words. Try again.")
            } catch let e as ApiError {
                state.talk = .problem(e.message)
            } catch {
                Store.saveFailed(wav, Store.Failed(app: nil, mode: Store.mode, reason: "No connection", time: Store.now()))
                state.refresh()
                state.talk = .problem("That didn't go through. It's kept in History for 24 hours so you can try again.")
            }
        }
    }

    func restyle(_ state: SaydState, _ m: String) {
        guard case let .result(raw, _, _, _) = state.talk else { return }
        state.pickMode(m)
        state.talk = .writing(mode: m)
        Task {
            let r = await Dictation.restyle(raw, mode: m)
            engine = r.engine
            state.talk = .result(raw: r.raw, text: r.text, mode: r.mode, note: r.note)
        }
    }

    func copyAndClose(_ state: SaydState) {
        guard case let .result(raw, text, mode, _) = state.talk else { return }
        let now = Store.now()
        state.copy(text)
        Store.add(Store.Entry(time: now, app: nil, mode: mode, raw: raw, text: text, how: "copied in Sayd", engine: engine, secs: spokeSecs))
        if state.firstTalk { Store.setupDone = true }
        state.refresh()
        state.justAdded = now
        state.tab = .home
        state.talk = .closed
        state.toast = "Copied. Paste it anywhere"
    }

    func retryFailed(_ state: SaydState) {
        guard let (f, wav) = Store.failed else { return }
        state.toast = "Trying again"
        Task {
            do {
                let r = try await Dictation.run(wav, app: f.app)
                state.copy(r.text)
                Store.add(Store.Entry(time: Store.now(), app: f.app, mode: r.mode, raw: r.raw, text: r.text, how: "copied after trying again", engine: r.engine))
                Store.clearFailed()
                state.toast = "Copied. Paste it where you need it"
            } catch is Dictation.NothingHeard {
                Store.clearFailed()
                state.toast = "Sayd didn't catch any words in that one, so it's gone"
            } catch let e as ApiError {
                state.toast = e.message
            } catch {
                state.toast = "It still didn't go through. Try again in a moment"
            }
            state.refresh()
        }
    }
}
