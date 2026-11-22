import SwiftUI
import AppKit

/// The main Sayd window: one keyboard-first screen with tabs across the top (design B1, Evergreen).
struct MainWindow: View {
    @ObservedObject var state: AppState
    @State private var searching = false
    @Namespace private var tabSlider

    enum Page: String, CaseIterable, Identifiable {
        case home = "Home"
        case history = "History"
        case dictionary = "Dictionary"
        case progress = "Progress"
        case settings = "Settings"
        var id: String { rawValue }

        var icon: String {
            switch self {
            case .home: return "hi-home"
            case .history: return "hi-history"
            case .dictionary: return "hi-dictionary"
            case .progress: return "hi-chart"
            case .settings: return "hi-settings"
            }
        }

        static var tabs: [Page] { [.home, .history, .dictionary, .progress] }
    }

    @AppStorage("setupDone") private var setupDone = false
    @ObservedObject private var account = Account.shared
    @ObservedObject private var updates = Updates.shared

    var body: some View {
        Group {
            if setupDone && account.signedIn {
                mainContent
            } else if !setupDone {
                SetupView(state: state, finish: {
                    setupDone = true
                    state.page = .home
                })
                .frame(minWidth: 1000, minHeight: 680)
            } else if !account.signedIn {
                // Signed out (or an install from before accounts): sign in before anything else.
                SignInScreen().frame(minWidth: 1000, minHeight: 680)
            }
        }
        .background(WindowChrome(headerHeight: 52))
        .floatingLayer()
    }

    /// Levels and streaks can be shared from their celebration.
    private func shareAction(_ moment: Celebration) -> (() -> Void)? {
        let place: SharePlace
        switch moment {
        case .levelUp: place = .level
        case .streak: place = .streak
        default: return nil
        }
        return {
            state.celebrationDone()
            state.share(place)
        }
    }

    private var mainContent: some View {
        let stats = state.stats
        return ZStack {
            VStack(spacing: 0) {
                header(stats)
                Divider().overlay(Palette.line)
                Group {
                    switch state.page {
                    case .home: HomeScreen(state: state, stats: stats, go: { state.page = $0 })
                    case .history: HistoryScreen(state: state)
                    case .dictionary: DictionaryScreen(state: state)
                    case .progress: ProgressScreen(state: state, stats: stats)
                    case .settings: SettingsScreen(state: state)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .id(state.page)
                .transition(AnyTransition.asymmetric(
                    insertion: AnyTransition.opacity
                        .combined(with: AnyTransition.offset(y: 28))
                        .combined(with: AnyTransition.scale(scale: 0.98)),
                    removal: AnyTransition.opacity.combined(with: AnyTransition.scale(scale: 1.01))))
                .animation(.spring(duration: 0.45, bounce: 0.2), value: state.page)
            }
            if searching {
                SearchPalette(state: state, close: { searching = false }, go: { state.page = $0 })
                    .transition(.opacity)
            }
        }
        .background(Palette.bg)
        .foregroundStyle(Palette.ink)
        .font(.geist(13))
        .frame(minWidth: 1000, minHeight: 680)
        .animation(.snappy(duration: 0.18), value: searching)
        .overlay(alignment: .bottom) {
            if let toast = state.toast {
                Toast(text: toast)
                    .padding(.bottom, 28)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.snappy(duration: 0.22), value: state.toast)
        .overlay {
            if let request = state.confirm {
                ConfirmDialog(request: request) { state.confirm = nil }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: state.confirm?.id)
        .overlay {
            if state.enteringGiftCode {
                GiftCodeDialog { state.enteringGiftCode = false }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: state.enteringGiftCode)
        .overlay {
            if let opened = state.giftOpened {
                GiftOpenedModal(opened: opened, share: {
                    state.giftOpened = nil
                    state.share(.gift, gift: opened)
                }) { state.giftOpened = nil }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: state.giftOpened?.id)
        .overlay {
            if let moment = state.celebration, case .pro(let founder, let seat) = moment {
                ProWelcomeModal(founder: founder, seat: seat, tryPolish: { state.tryPolishAfterUpgrade() }) { state.celebrationDone() }
                    .transition(.opacity)
            } else if let moment = state.celebration, moment.isBig {
                CelebrationModal(celebration: moment, stats: stats, share: shareAction(moment)) { state.celebrationDone() }
                    .transition(.opacity)
            }
        }
        .overlay(alignment: .topTrailing) {
            if let moment = state.celebration, !moment.isBig {
                CelebrationToast(celebration: moment) { state.celebrationDone() }
                    .padding(.top, 66)
                    .padding(.trailing, 20)
            }
        }
        .overlay {
            if let request = state.sharing {
                ShareStudio(state: state, request: request) { state.sharing = nil }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: state.sharing?.id)
        .overlay {
            if account.limitSheetShowing {
                LimitSheet(state: state) { account.limitSheetShowing = false }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: account.limitSheetShowing)
        .overlay {
            // Too old to work with the server: can't be closed until the update is installed.
            if updates.required { UpdateRequiredSheet().transition(.opacity) }
        }
        .animation(.easeOut(duration: 0.18), value: updates.required)
        .overlay { FeedbackHost(state: state) }
        .animation(.easeOut(duration: 0.18), value: state.feedback)
        .onAppear {
            account.refreshWeek()
            state.showNextCelebration()
            state.askWeekIfDue()
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            state.showNextCelebration()
            state.askWeekIfDue()
        }
        .overlay {
            if state.pickingApp {
                AppPicker(state: state) { state.pickingApp = false }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.18), value: state.pickingApp)
        .background(
            // ⌘K opens search from anywhere in the window.
            ZStack {
                Button("") { searching.toggle() }
                    .keyboardShortcut("k", modifiers: .command)
                Button("") { state.page = .settings }
                    .keyboardShortcut(",", modifiers: .command)
            }
            .opacity(0)
        )
    }

    private func header(_ stats: Stats) -> some View {
        HStack {
            // Leaves room for the window's own close, minimise and zoom buttons.
            Color.clear.frame(width: 260, height: 1)
            Spacer()
            HStack(spacing: 4) {
                ForEach(Page.tabs) { tab in
                    Button {
                        withAnimation(.spring(duration: 0.4, bounce: 0.3)) { state.page = tab }
                    } label: {
                        HStack(spacing: 7) {
                            HugeIcon(tab.icon, size: 16)
                            Text(tab.rawValue).font(.geist(13, .medium))
                        }
                        .foregroundStyle(state.page == tab ? Palette.ink : Palette.muted)
                        .padding(.horizontal, 12)
                        .frame(height: 32)
                        .background {
                            if state.page == tab {
                                RoundedRectangle(cornerRadius: 9)
                                    .fill(Palette.sunken)
                                    .matchedGeometryEffect(id: "tab", in: tabSlider)
                            }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.pointer)
                }
            }
            Spacer()
            HStack(spacing: 6) {
                Pill(icon: "hi-fire", text: "\(stats.streak)", iconColor: Palette.fire)
                    .tip("Day streak")
                Pill(icon: "hi-crown", text: "Lv \(stats.level)", iconColor: Palette.gold)
                    .tip(stats.levelTitle)
                headerButton("hi-search", help: "Search  ⌘K") { searching = true }
                headerButton("hi-settings", help: "Settings  ⌘,", on: state.page == .settings) { state.page = .settings }
            }
            .frame(width: 260, alignment: .trailing)
        }
        .padding(.horizontal, 16)
        .frame(height: 52)
    }

    private func headerButton(_ icon: String, help: String, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HugeIcon(icon, size: 18)
                .foregroundStyle(on ? Palette.ink : Palette.muted)
                .frame(width: 32, height: 32)
                .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.sunken : .clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .tip(help)
    }
}

/// Lines the close, minimise and zoom buttons up with the tabs, and gives the window
/// its first size the first time it opens.
struct WindowChrome: NSViewRepresentable {
    let headerHeight: CGFloat

    func makeNSView(context: Context) -> ChromeView {
        let view = ChromeView()
        view.headerHeight = headerHeight
        return view
    }

    func updateNSView(_ view: ChromeView, context: Context) {
        view.headerHeight = headerHeight
        view.align()
    }
}

final class ChromeView: NSView {
    var headerHeight: CGFloat = 52
    private var nativeGap: CGFloat?
    private var observers: [NSObjectProtocol] = []

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers = []
        guard let window else { return }
        let names: [Notification.Name] = [
            NSWindow.didResizeNotification, NSWindow.didEndLiveResizeNotification,
            NSWindow.didBecomeKeyNotification, NSWindow.didResignKeyNotification,
            NSWindow.didExitFullScreenNotification,
        ]
        for name in names {
            observers.append(NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.align() }
            })
        }
        sizeOnce(window)
        DispatchQueue.main.async { [weak self] in self?.align() }
    }

    /// The first time, open at a comfortable size for the screen, about 1360 by 900.
    private func sizeOnce(_ window: NSWindow) {
        let key = "windowSizedV2"
        guard !UserDefaults.standard.bool(forKey: key), let screen = window.screen ?? NSScreen.main else { return }
        UserDefaults.standard.set(true, forKey: key)
        let visible = screen.visibleFrame
        let width = min(1360, visible.width * 0.94)
        let height = min(900, visible.height * 0.94)
        let frame = NSRect(x: visible.midX - width / 2, y: visible.midY - height / 2, width: width, height: height)
        window.setFrame(frame, display: true)
    }

    func align() {
        guard let window, !window.styleMask.contains(.fullScreen),
              let close = window.standardWindowButton(.closeButton),
              let titlebar = close.superview,
              let container = titlebar.superview else { return }
        var frame = container.frame
        frame.size.height = headerHeight
        frame.origin.y = window.frame.height - headerHeight
        container.frame = frame
        titlebar.frame = container.bounds

        let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap { window.standardWindowButton($0) }
        // Keep macOS's own spacing between the three buttons.
        if nativeGap == nil, buttons.count == 3 {
            nativeGap = max(4, buttons[1].frame.minX - buttons[0].frame.maxX)
        }
        let gap = nativeGap ?? 6
        var x: CGFloat = 20
        for button in buttons {
            let y = (titlebar.bounds.height - button.frame.height) / 2
            button.setFrameOrigin(NSPoint(x: x, y: y))
            x += button.frame.width + gap
        }
    }
}
