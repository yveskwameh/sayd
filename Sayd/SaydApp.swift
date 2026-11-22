import SwiftUI

@main
struct SaydApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        MenuBarExtra {
            MenuPanel(state: appDelegate.state)
        } label: {
            MenuBarLabel(state: appDelegate.state)
        }
        .menuBarExtraStyle(.window)

        // Scenes can't check the macOS version, so whether the window shows at launch is decided in
        // AppDelegate (it hides the window straight away when it shouldn't open), on every macOS from 14.
        mainWindow
    }

    private var mainWindow: some Scene {
        Window("Sayd", id: "main") {
            MainWindow(state: appDelegate.state)
                .ignoresSafeArea(.container, edges: .top)
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1360, height: 900)
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    let state = AppState()
    private var windowObservers: [NSObjectProtocol] = []

    /// The main window opens with the app; when Sayd should start in the menu bar only, it is hidden
    /// before it can be seen (alpha 0 first, then closed once SwiftUI has made it).
    private func hideWindowAtLaunch() {
        hideObserver = NotificationCenter.default.addObserver(forName: NSWindow.didUpdateNotification, object: nil, queue: .main) { note in
            guard let window = note.object as? NSWindow, window.identifier?.rawValue == "main" else { return }
            window.alphaValue = 0
            window.close()
            window.alphaValue = 1
            MainActor.assumeIsolated { self.stopHidingWindow() }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.stopHidingWindow() }
    }

    private var hideObserver: NSObjectProtocol?
    private func stopHidingWindow() {
        if let hideObserver { NotificationCenter.default.removeObserver(hideObserver) }
        hideObserver = nil
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        CrashReports.update()
        Net.start()
        Typeface.register()
        AppearanceMode.saved.apply()
        AudioDucker.shared.recoverAfterCrash()
        Telemetry.shared.start()
        state.start()
        Updates.shared.start()
        watchWindows()
        if !SaydApp.windowAtLaunch { hideWindowAtLaunch() }
        DockIcon.update()
        Task { await Account.shared.refresh() }
    }

    /// Google's sign-in page (and Sign in with Apple, through Sayd's server) send you back to Sayd through these links.
    func application(_ application: NSApplication, open urls: [URL]) {
        for url in urls {
            if GoogleAuth.handle(url) { continue }
            // sayd://apple?state=…&code=… from Sayd's server after Sign in with Apple.
            if AppleAuth.handle(url) { continue }
            // sayd://gift?code=… from the gift page: open the gift (or keep it until sign-in).
            if url.scheme == "sayd", url.host == "gift",
               let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "code" })?.value {
                NSApp.activate()
                state.openMainWindow?()
                if Account.shared.user == nil { state.flash("Sign in, and your gift opens straight away") }
                Account.shared.receiveGift(code: code)
                continue
            }
            // sayd://upgraded from the checkout page: bring Sayd forward and pick up the new plan.
            if url.scheme == "sayd" {
                NSApp.activate()
                Account.shared.refreshAfterPayment()
            }
        }
    }

    /// Quitting while the sound is lowered for dictation puts it back first.
    func applicationWillTerminate(_ notification: Notification) {
        AudioDucker.shared.end()
    }

    /// Closing the window never quits Sayd. It keeps listening from the menu bar.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    /// Coming back to Sayd (for example after paying in the browser) checks the plan.
    func applicationDidBecomeActive(_ notification: Notification) {
        Account.shared.refreshAfterPayment()
    }

    /// Opening Sayd again (from Finder, Launchpad or Spotlight) while it runs shows the window.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { state.openMainWindow?() }
        return true
    }

    private func watchWindows() {
        let names: [Notification.Name] = [
            NSWindow.didBecomeKeyNotification, NSWindow.willCloseNotification,
            NSWindow.didMiniaturizeNotification, NSWindow.didDeminiaturizeNotification,
        ]
        for name in names {
            windowObservers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in
                // Wait a moment so a closing window has really gone.
                DispatchQueue.main.async { DockIcon.update() }
            })
        }
    }
}

/// Sayd lives in the menu bar. Its Dock icon (and ⌘Tab) only appear while the main window is open,
/// or always if you switch on "Show in the Dock".
@MainActor
enum DockIcon {
    static var alwaysShow: Bool { UserDefaults.standard.bool(forKey: "showInDock") }

    static var mainWindowOpen: Bool {
        NSApp.windows.contains { window in
            // The menu bar panel and the pill are panels, so only the real Sayd window counts.
            !(window is NSPanel) && window.styleMask.contains(.titled) && window.isVisible && !window.isMiniaturized
        }
    }

    static func update() {
        let policy: NSApplication.ActivationPolicy = (alwaysShow || mainWindowOpen) ? .regular : .accessory
        if NSApp.activationPolicy() != policy { NSApp.setActivationPolicy(policy) }
    }

    /// Call just before opening the window, so it comes to the front with its Dock icon.
    static func showForWindow() {
        if NSApp.activationPolicy() != .regular { NSApp.setActivationPolicy(.regular) }
    }

    /// Puts the Sayd window in front of every other app and gives it focus.
    /// macOS sometimes ignores the first try right after Sayd gets its Dock icon back,
    /// so it tries again a moment later.
    static func bringToFront() {
        for delay in [0.0, 0.12, 0.35] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                NSApp.activate(ignoringOtherApps: true)
                guard let window = NSApp.windows.first(where: { !($0 is NSPanel) && $0.styleMask.contains(.titled) }) else { return }
                if window.isMiniaturized { window.deminiaturize(nil) }
                window.makeKeyAndOrderFront(nil)
                window.orderFrontRegardless()
            }
        }
    }
}

extension SaydApp {
    /// The window opens by itself at launch only until setup is done, or if you asked for it in Settings.
    /// Otherwise Sayd starts quietly in the menu bar.
    static var windowAtLaunch: Bool {
        let defaults = UserDefaults.standard
        return !defaults.bool(forKey: "setupDone") || defaults.bool(forKey: "openWindowAtLaunch")
    }

    /// The sayd wordmark, sized for the menu bar. Template images turn black or white with the menu bar.
    static let menuBarLogo: NSImage = {
        let image = NSImage(named: "MenuBarLogo") ?? NSImage()
        let height: CGFloat = 15
        let ratio = image.size.height > 0 ? image.size.width / image.size.height : 2.5
        image.size = NSSize(width: height * ratio, height: height)
        image.isTemplate = true
        return image
    }()
}

/// The sayd wordmark in the menu bar. Also gives the rest of the app a way to open the main window.
struct MenuBarLabel: View {
    let state: AppState
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Image(nsImage: SaydApp.menuBarLogo)
            .onAppear {
                state.openMainWindow = {
                    DockIcon.showForWindow()
                    openWindow(id: "main")
                    DockIcon.bringToFront()
                }
            }
    }
}

/// The menu bar panel: status and today's goal, style switcher, the last dictation, and shortcuts into the app.
struct MenuPanel: View {
    @ObservedObject var state: AppState
    @ObservedObject private var updates = Updates.shared
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        let stats = state.stats
        VStack(alignment: .leading, spacing: 6) {
            // Status and today's goal
            HStack(spacing: 12) {
                ZStack {
                    Ring(progress: stats.goalProgress, lineWidth: 4)
                    HugeIcon("hi-mic", size: 18)
                }
                .frame(width: 44, height: 44)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Circle().fill(statusColor).frame(width: 7, height: 7)
                        Text(statusTitle).font(.geist(13, .semibold))
                    }
                    HStack(spacing: 0) {
                        Text("Hold ")
                        Text(state.pushKey.short).font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
                        Text(" and talk")
                    }
                    .font(.geist(12))
                    .foregroundStyle(Palette.muted)
                }
                Spacer()
                Pill(icon: "hi-fire", text: "\(stats.streak)", iconColor: Palette.fire)
                    .help("Day streak")
            }
            .padding(10)

            if updates.cardVisible { UpdateCard(compact: true) }

            // Writing style
            HStack(spacing: 4) {
                ForEach(WritingMode.allCases) { mode in
                    let on = state.writingMode == mode
                    Button { state.writingMode = mode } label: {
                        VStack(spacing: 3) {
                            HugeIcon(mode.icon, size: 16)
                            Text(mode.shortTitle).font(.geist(10, .semibold))
                        }
                        .foregroundStyle(on ? Palette.ink : Palette.muted)
                        .frame(maxWidth: .infinity)
                        .frame(height: 42)
                        .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.surface : .clear)
                            .shadow(color: .black.opacity(on ? 0.1 : 0), radius: 1, y: 1))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.pointer)
                    .help(mode.title)
                }
            }
            .padding(4)
            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
            .padding(.horizontal, 6)

            // Last dictation
            if let last = state.history.first {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        HStack(spacing: 5) {
                            AppIconView(bundleID: last.bundleID, name: last.appName, size: 16)
                            Text("Last, in \(last.appName ?? "an app")").lineLimit(1)
                        }
                        Spacer()
                        Text(last.date.shortTime)
                    }
                    .font(.geist(11))
                    .foregroundStyle(Palette.muted)
                    Text(last.cleaned)
                        .font(.geist(13))
                        .lineSpacing(2)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 6) {
                        Button {
                            state.copy(last.cleaned)
                            closePanel()
                        } label: {
                            HStack(spacing: 5) { HugeIcon("hi-copy", size: 14); Text("Copy") }.frame(maxWidth: .infinity)
                        }
                        .buttonStyle(MenuButton(primary: true))
                        Button {
                            closePanel()
                            state.pasteAgain(last.cleaned)
                        } label: {
                            HStack(spacing: 5) { HugeIcon("hi-undo", size: 14); Text("Paste again") }.frame(maxWidth: .infinity)
                        }
                        .buttonStyle(MenuButton(primary: false))
                    }
                }
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                .padding(.horizontal, 6)
                .padding(.top, 2)
            }

            Divider().overlay(Palette.line).padding(.horizontal, 8).padding(.vertical, 2)

            VStack(spacing: 0) {
                if !state.micGranted {
                    MenuRow(icon: "hi-mic", title: "Allow microphone", warn: true) { state.requestMicrophone() }
                }
                if !state.accessibilityGranted {
                    MenuRow(icon: "hi-shield", title: "Allow Accessibility", warn: true) { state.requestAccessibility() }
                }
                MenuRow(icon: "hi-home", title: "Open Sayd", meta: "⌘,") { open(.home) }
                MenuRow(icon: "hi-mic", title: "Microphone", meta: micName, chevron: showMics ? "hi-up" : "hi-down") {
                    withAnimation(.spring(duration: 0.3, bounce: 0.2)) { showMics.toggle() }
                }
                if showMics {
                    VStack(spacing: 0) {
                        micChoice(uid: "", name: "Automatic", sub: "Built-in mic, fastest")
                        ForEach(state.microphones) { mic in
                            micChoice(uid: mic.uid, name: mic.name, sub: mic.isBuiltIn ? "Built in" : "External")
                        }
                    }
                    .padding(.leading, 26)
                    .transition(.opacity.combined(with: .offset(y: -6)))
                }
                MenuRow(icon: state.cloud.isReady ? "hi-cloud" : "hi-laptop", title: "AI", meta: aiSummary) {
                    state.settingsPaneRequest = .ai
                    open(.settings)
                }
                MenuRow(icon: Account.shared.isPro ? "hi-sparkles" : "hi-crown",
                        title: Account.shared.isPro ? "Sayd Pro" : "Cloud words", meta: planSummary) {
                    state.settingsPaneRequest = .account
                    open(.settings)
                }
            }
            Divider().overlay(Palette.line).padding(.horizontal, 8).padding(.vertical, 2)
            if let until = state.pausedUntil {
                MenuRow(icon: "hi-play", title: "Resume Sayd", meta: "Paused until \(until.shortTime)") { state.resume() }
            } else {
                MenuRow(icon: "hi-pause", title: "Pause for 1 hour") { state.pause(hours: 1) }
            }
            MenuRow(icon: "hi-logout", title: "Quit Sayd", meta: "⌘Q") { NSApp.terminate(nil) }
                .keyboardShortcut("q")
        }
        .padding(6)
        .frame(width: 320)
        .background(Palette.bg)
        .foregroundStyle(Palette.ink)
        .font(.geist(13))
    }

    @State private var showMics = false

    private var needsAccess: Bool { !state.micGranted || !state.accessibilityGranted }

    private var micName: String {
        state.selectedMicrophoneUID.isEmpty ? "Automatic" : state.activeMicrophoneName
    }

    /// "2,760 left this week", "Private until Monday" or "Unlimited".
    private var planSummary: String {
        let account = Account.shared
        if account.isPro { return "Unlimited" }
        if account.limitReached { return "Private until Monday" }
        return "\(account.cloudLeft.formatted()) left this week"
    }

    /// "Cloud, 0.8s" style summary: where polishing happens and how long it took lately.
    private var aiSummary: String {
        let place = state.cloud.isReady ? "Cloud" : (state.aiAvailable ? "This Mac" : "Instant only")
        let recent = state.history.prefix(20).filter { $0.engine != nil }.compactMap(\.seconds)
        guard !recent.isEmpty else { return place }
        let average = recent.reduce(0, +) / Double(recent.count)
        return place + String(format: ", %.1fs", average)
    }

    private func micChoice(uid: String, name: String, sub: String) -> some View {
        let on = state.selectedMicrophoneUID == uid
        return Button {
            state.selectedMicrophoneUID = uid
            withAnimation(.spring(duration: 0.3)) { showMics = false }
        } label: {
            HStack(spacing: 10) {
                Radio(on: on)
                VStack(alignment: .leading, spacing: 0) {
                    Text(name).font(.geist(12, on ? .semibold : .regular)).lineLimit(1)
                    Text(sub).font(.geist(10)).foregroundStyle(Palette.muted)
                }
                Spacer()
            }
            .padding(.horizontal, 10)
            .frame(height: 34)
            .hoverRow(cornerRadius: 7)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }

    private var statusTitle: String {
        if needsAccess { return "Needs access" }
        if state.pausedUntil != nil { return "Paused" }
        switch state.phase {
        case .idle: return "Ready"
        case .listening: return "Listening"
        case .transcribing: return "Writing"
        case .polishing: return "Polishing"
        case .error: return "Something went wrong"
        }
    }

    private var statusColor: Color {
        if needsAccess { return Palette.warnText }
        if state.pausedUntil != nil { return Palette.gold }
        switch state.phase {
        case .listening: return Palette.record
        case .error: return Palette.warnText
        default: return Palette.accent
        }
    }

    private func open(_ page: MainWindow.Page) {
        state.page = page
        closePanel()
        DockIcon.showForWindow()
        openWindow(id: "main")
        DockIcon.bringToFront()
    }

    /// Closes the menu bar panel.
    private func closePanel() {
        NSApp.keyWindow?.close()
    }
}

struct MenuRow: View {
    let icon: String
    let title: String
    var meta: String? = nil
    var chevron: String? = nil
    var warn = false
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                HugeIcon(icon, size: 16)
                    .foregroundStyle(hovering ? Palette.onAccent : (warn ? Palette.warnText : Palette.muted))
                Text(title)
                    .foregroundStyle(hovering ? Palette.onAccent : (warn ? Palette.warnText : Palette.ink))
                Spacer()
                if let meta {
                    Text(meta)
                        .font(.geist(12))
                        .foregroundStyle(hovering ? Palette.onAccent.opacity(0.85) : Palette.muted)
                        .lineLimit(1)
                }
                if let chevron {
                    HugeIcon(chevron, size: 12).foregroundStyle(hovering ? Palette.onAccent : Palette.muted)
                }
            }
            .font(.geist(13))
            .padding(.horizontal, 10)
            .frame(height: 32)
            .background(RoundedRectangle(cornerRadius: 7).fill(hovering ? Palette.accent : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .onHover { hovering = $0 }
    }
}

struct MenuButton: ButtonStyle {
    let primary: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(12, .semibold))
            .foregroundStyle(primary ? Palette.onAccent : Palette.ink)
            .frame(height: 28)
            .background(RoundedRectangle(cornerRadius: 7).fill(primary ? Palette.accent : Palette.sunken))
            .opacity(configuration.isPressed ? 0.8 : 1)
            .linkPointer()
    }
}
