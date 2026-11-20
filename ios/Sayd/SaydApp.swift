import SwiftUI

@main
struct SaydApp: App {
    @State private var state = SaydState()
    @Environment(\.scenePhase) private var phase

    init() { Fonts.register() }

    var body: some Scene {
        WindowGroup {
            RootView(state: state)
                .onOpenURL { url in
                    // sayd://session, from the Sayd keyboard: start a session and show the session screen.
                    guard url.scheme == "sayd", url.host == "session", Store.token != nil else { return }
                    SessionEngine.shared.showScreen = true
                    Task { await SessionEngine.shared.start() }
                }
                .onAppear {
                    state.refresh(initial: true)
                    SessionEngine.shared.onSaved = { [state] in state.refresh() }
                    Billing.shared.changed = { [state] in state.refresh() }
                    Task { await Billing.shared.resend() }
                    Task { await refreshAccount() }
                }
                .onChange(of: phase) { _, now in
                    guard now == .active else { return }
                    state.refresh()
                    state.recheckSetup()
                    Task { await refreshAccount() }
                }
        }
    }

    @MainActor
    private func refreshAccount() async {
        guard Store.token != nil else { return }
        if !(await Api.refreshAccount()) {
            Store.setToken(nil, email: nil)
            Account.shared.forget()
            state.refresh()
        }
    }
}

/// The Geist files ship in the app (Sayd/Fonts) and are registered here, so Info.plist needs no font list.
enum Fonts {
    static func register() {
        for name in ["geist_regular", "geist_medium", "geist_semibold", "geist_serif_regular"] {
            guard let url = Bundle.main.url(forResource: name, withExtension: "ttf") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }
}
