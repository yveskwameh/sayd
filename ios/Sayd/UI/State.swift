import SwiftUI
import Observation

enum Screen { case signIn, setup, main }
enum Tab: Hashable { case home, history, settings }
/// Pages that slide in over the tabs, the same list as Android's Detail.
enum Detail: Hashable {
    case general, appearance, sessions, microphone, styles, privacy, account, dictionary, appStyles, progress, log, deleteAccount
}

/// What the talk screen is doing.
enum Talk: Equatable {
    case closed
    case listening
    case writing(mode: String)
    case result(raw: String, text: String, mode: String, note: String?)
    case problem(String)
}

/// Everything the screens read, a port of Android's SaydState. refresh() re-reads the iPhone.
@Observable
@MainActor
final class SaydState {
    var screen: Screen = .signIn
    var tab: Tab = .home
    /// Open pages, the top one last.
    var details: [Detail] = []
    var detail: Detail? { details.last }
    func openDetail(_ d: Detail) { if details.last != d { details.append(d) } }
    func backDetail() { _ = details.popLast() }
    func closeDetails() { details = [] }

    var signedIn = false
    var email: String?
    var planTitle = "Free"
    var isPro = false
    var cloudLeft = Account.freeCloudWords

    var micOn = false
    /// The Sayd keyboard is in Settings › General › Keyboard › Keyboards.
    var keyboardOn = false
    /// Full Access is on for the Sayd keyboard (the keyboard writes this to the App Group when it opens).
    var fullAccessOn = false

    /// Setup card on top: 0 microphone, 1 the keyboard, 2 Full Access, 3 "You're set".
    var setupStep = 0
    /// True when setup skips what's on (after a sign-in, from Home's card). Run setup again shows every card.
    var skipDone = false

    var mode = "polish"
    var history: [Store.Entry] = []
    var stats = Stats([])
    var goal = 1500
    var failed: Store.Failed?
    var dictionary: [String] = []
    var appearance = "system"
    var appStyles: [String: String] = [:]
    var sessionMinutes = 15
    var shareCrashReports = true

    var talk: Talk = .closed
    /// The first dictation after setup.
    var firstTalk = false
    /// Time of a dictation that just landed in Recent, so it drops in.
    var justAdded: Int64 = 0

    var toast: String?
    var confirm: ConfirmRequest?

    init() {
        Account.shared.changed = { [weak self] in self?.readAccount() }
    }

    private func readAccount() {
        planTitle = Account.shared.planTitle
        isPro = Account.shared.isPro
        cloudLeft = Account.shared.cloudLeft
    }

    /// Re-reads the iPhone. Only the first call (and signing out) decides which screen shows.
    func refresh(initial: Bool = false) {
        signedIn = Store.token != nil
        email = Store.email
        readAccount()
        micOn = Recorder.permitted
        keyboardOn = KeyboardCheck.added
        fullAccessOn = Store.defaults.bool(forKey: "keyboardFullAccess")
        mode = Store.mode
        let h = Store.history
        let g = Store.goal
        if h != history || g != goal { history = h; goal = g; stats = Stats(h, goal: g) }
        failed = Store.failed?.0
        dictionary = Store.dictionary
        appearance = Store.appearance
        appStyles = Store.appStyles
        sessionMinutes = Store.sessionMinutes
        shareCrashReports = Store.shareCrashReports
        if initial || !signedIn || screen == .signIn {
            if !signedIn { screen = .signIn }
            else if !Store.setupDone { startSetup() }
            else { screen = .main }
        }
    }

    func granted(_ step: Int) -> Bool {
        switch step {
        case 0: micOn
        case 1: keyboardOn
        case 2: fullAccessOn
        default: true
        }
    }

    /// The first card from `from` whose permission is still off, or 3 ("You're set") when they're all on.
    func nextNeeded(_ from: Int) -> Int { (from...2).first { !granted($0) } ?? 3 }

    /// When the app comes back to the front, setup moves past any card that turned on meanwhile.
    func recheckSetup() {
        guard screen == .setup, skipDone, setupStep < 3 else { return }
        if granted(setupStep) { startSetup(from: nextNeeded(setupStep)) }
    }

    func startSetup(from: Int? = nil) {
        skipDone = true
        let first = from ?? nextNeeded(0)
        if first == 3 && !history.isEmpty {
            Store.setupDone = true
            screen = .main
            tab = .home
            toast = "Welcome back. Everything is already on"
            return
        }
        setupStep = first
        screen = .setup
    }

    func advanceIfGranted() { if setupStep < 3 && granted(setupStep) { moveOn() } }

    func moveOn() {
        let next = setupStep + 1 > 2 ? 3 : nextNeeded(setupStep + 1)
        if next == 3 && skipDone && !history.isEmpty {
            Store.setupDone = true
            screen = .main
            tab = .home
            toast = missing.isEmpty ? "All set" : nil
            return
        }
        animate(.springy(0.8, 260)) { setupStep = next }
    }

    /// What's off right now, for the card on Home.
    var missing: [Int] { (0...2).filter { !granted($0) } }

    func pickMode(_ m: String) {
        mode = m
        Store.mode = m
    }

    func copy(_ text: String) { UIPasteboard.general.string = text }

    /// Words said since Monday 00:00 on this iPhone.
    func weekWords() -> Int { stats.summary().words }

    func styleName(_ m: String) -> String { Writer.shortTitle(m) }
}

/// A question before anything that can't be taken back (Confirm.swift), the same fields as Android's.
struct ConfirmRequest: Identifiable {
    let id = UUID()
    let icon: String
    let title: String
    let message: String
    let confirmTitle: String
    var destructive = true
    let onConfirm: () -> Void
}

/// Whether the Sayd keyboard has been added in Settings. iOS has no public call for this, so it looks for
/// Sayd's keyboard among the active input modes, the check other keyboard apps use.
enum KeyboardCheck {
    static var added: Bool {
        let id = "com.yveskwameh.sayd.keyboard"
        if let list = UserDefaults.standard.object(forKey: "AppleKeyboards") as? [String], list.contains(where: { $0.hasPrefix(id) }) { return true }
        return UITextInputMode.activeInputModes.contains { mode in
            (mode.value(forKey: "identifier") as? String)?.hasPrefix(id) == true
        }
    }
}
