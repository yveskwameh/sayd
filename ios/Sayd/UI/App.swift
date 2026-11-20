import SwiftUI

/// The whole app: sign-in, setup or the tabs, with the talk screen, the toast and questions on top.
/// A port of Android's SaydApp (App.kt).
struct RootView: View {
    @Bindable var state: SaydState
    @Environment(\.colorScheme) private var system
    @State private var talk = TalkController()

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

            if state.talk != .closed {
                TalkScreen(state: state, talk: talk)
                    .transition(.opacity.combined(with: .scale(scale: 0.98)))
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
        .animation(.smooth(300), value: state.talk == .closed)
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

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                switch state.tab {
                case .home:
                    HomeScreen(state: state,
                               onOpenHistory: { expanded = 0; pick(.history) },
                               onOpenEntry: { expanded = $0; pick(.history) })
                        .transition(.opacity.combined(with: .offset(y: -24)))
                case .history:
                    HistoryScreen(state: state, expanded: $expanded, onRetry: onRetry)
                        .transition(.opacity.combined(with: .scale(scale: 0.96, anchor: .bottom)))
                case .settings:
                    SettingsScreen(state: state)
                        .transition(.opacity.combined(with: .offset(y: 30)))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityHidden(state.detail != nil)

            HStack(spacing: 12) {
                Dock(tab: state.tab) { pick($0) }
                MicButton(onDark: state.tab == .history, action: onTalk)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 8)
            .accessibilityHidden(state.detail != nil)

            if let d = state.detail {
                DetailScreen(state: state, detail: d, backTo: backTo)
                    .id(d)
                    .transition(.move(edge: .trailing))
                    .zIndex(4)
            }
        }
        .animation(.smooth(420), value: state.details)
    }

    private var backTo: String {
        if state.details.count > 1 { return detailTitle(state.details[state.details.count - 2]) }
        return switch state.tab { case .home: "Home"; case .history: "History"; case .settings: "Settings" }
    }

    private func pick(_ t: Tab) {
        state.closeDetails()
        if t == .history && state.tab != .history { }
        animate(.smooth(480)) { state.tab = t }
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
