import SwiftUI

/// Settings and the pages behind it, ported from Android's Settings.kt. iPhone differences, in Android's style:
/// the two top tiles are the Sayd keyboard and Sessions (Android has the strip switch and Lower other sounds),
/// Shortcuts becomes Sessions (how a session works and when it ends), and General's Status lists the microphone,
/// the keyboard and Full Access. There is no update row: the App Store updates Sayd.
private let panes: [(Detail, String, String)] = [
    (.general, "hi_settings", "Your goal and what Sayd can use"),
    (.appearance, "hi_brush", "Light, dark, or match your iPhone"),
    (.sessions, "hi_keyboard", "How talking in other apps works"),
    (.styles, "hi_styles", "Each app can get its own style"),
    (.privacy, "hi_shield", "Where your words are polished, and what is kept"),
    (.account, "hi_crown", "Your plan, account and version"),
]

func detailTitle(_ d: Detail) -> String {
    switch d {
    case .general: "General"
    case .appearance: "Appearance"
    case .sessions: "Sessions"
    case .microphone: "Microphone"
    case .styles: "Writing styles"
    case .privacy: "AI and privacy"
    case .account: "Plan and account"
    case .dictionary: "Dictionary"
    case .appStyles: "Each app's style"
    case .progress: "Progress"
    case .log: "Test log"
    case .deleteAccount: "Delete account"
    }
}

private func detailSubtitle(_ d: Detail) -> String {
    if let p = panes.first(where: { $0.0 == d }) { return p.2 }
    switch d {
    case .dictionary: return "Names and words Sayd should spell your way"
    case .appStyles: return "Tap an app to choose its style"
    case .progress: return "Your level, your week and your badges"
    case .deleteAccount: return "Your account and what Sayd's server keeps"
    default: return ""
    }
}

private func sessionLabel(_ m: Int) -> String { m >= 60 ? "1 hour" : "\(m) minutes" }

private func openSettings() {
    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
}

struct SettingsScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Settings").sayd(40, c.ink, serif: true).padding(.leading, 4).padding(.top, 24).padding(.bottom, 18)
                    .accessibilityAddTraits(.isHeader)
                HStack(spacing: 10) {
                    SwitchTile(title: "Sayd keyboard", sub: state.keyboardOn ? "Added. Switch to it with the globe key" : "Off. Opens Settings",
                               on: state.keyboardOn) { if state.keyboardOn { openSettings() } else { state.startSetup(from: 1) } }
                    NavTile(icon: "hi_clock", title: "Sessions", sub: "End after \(sessionLabel(state.sessionMinutes)) quiet") { state.openDetail(.sessions) }
                }
                .padding(.bottom, 10)
                VStack(spacing: 0) {
                    ForEach(Array(panes.enumerated()), id: \.offset) { i, p in
                        SettingRow(icon: p.1, title: detailTitle(p.0), sub: p.2, divider: i < panes.count - 1, chevron: true) { state.openDetail(p.0) }
                    }
                }
                .padding(.vertical, 6).surfaceCard(c, radius: 24)
                Text("Sayd \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "") for iPhone, by Yves Kwameh")
                    .sayd(12, c.muted).padding(.leading, 4).padding(.top, 18)
                Spacer().frame(height: 120)
            }
            .padding(.horizontal, 16)
        }
        .scrollIndicators(.hidden)
        .background(c.bg)
    }
}

private struct SwitchTile: View {
    @Environment(\.c) var c
    let title: String, sub: String
    let on: Bool
    let action: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Toggle2(on: on, onHero: true)
            Spacer(minLength: 18)
            Text(title).sayd(15, on ? c.onHero : c.ink, .semibold)
            Text(sub).sayd(13, on ? c.onHeroMuted : c.muted)
        }
        .padding(16).frame(maxWidth: .infinity, minHeight: 112, alignment: .leading)
        .card(on ? c.hero : c.surface, radius: 24)
        .animation(.smooth(350), value: on)
        .tap(title, scale: 0.97, action)
        .accessibilityValue(on ? "On" : "Off")
    }
}

/// Sayd's switch: a pill track with a sliding knob. Never the system Toggle.
struct Toggle2: View {
    @Environment(\.c) var c
    let on: Bool
    var onHero = false
    var body: some View {
        ZStack(alignment: .leading) {
            Capsule().fill(on ? (onHero ? c.heroAccent : c.accent) : c.line)
            Circle().fill(on && onHero ? c.hero : c.surface).frame(width: 20, height: 20).padding(3).offset(x: on ? 18 : 0)
        }
        .frame(width: 44, height: 26)
        .animation(.springy(0.55, 500), value: on)
    }
}

private struct NavTile: View {
    @Environment(\.c) var c
    let icon: String, title: String, sub: String
    let action: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Hi(icon, c.accentText, 24)
            Spacer(minLength: 18)
            Text(title).sayd(15, c.ink, .semibold)
            Text(sub).sayd(13, c.muted)
        }
        .padding(16).frame(maxWidth: .infinity, minHeight: 112, alignment: .leading)
        .surfaceCard(c, radius: 24)
        .tap("Open \(title)", scale: 0.97, action)
    }
}

/// One row in a group: icon in a soft square, title, subtitle, and a switch, a chevron or a small control.
struct SettingRow<Trailing: View>: View {
    @Environment(\.c) var c
    let icon: String
    let title: String
    var sub: String?
    var divider = true
    var chevron = false
    var switchOn: Bool?
    var trailing: Trailing
    var action: (() -> Void)?

    /// A row with a small control on the right (a stepper, a status pill). Not tappable as a whole.
    init(icon: String, title: String, sub: String? = nil, divider: Bool = true, @ViewBuilder trailing: () -> Trailing) {
        self.icon = icon; self.title = title; self.sub = sub; self.divider = divider
        self.trailing = trailing(); self.action = nil
    }

    var body: some View {
        VStack(spacing: 0) {
            let row = HStack(spacing: 12) {
                Hi(icon, c.accentText, 19).frame(width: 38, height: 38).background(c.accentSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).sayd(15, c.ink, .semibold)
                    if let sub { Text(sub).sayd(13, c.muted, line: 18) }
                }
                Spacer(minLength: 0)
                if let switchOn { Toggle2(on: switchOn) } else if chevron { Hi("hi_arrow", c.muted, 18) } else { trailing }
            }
            .padding(.horizontal, 14).padding(.vertical, 10).frame(minHeight: 64)
            if let action {
                row.tap(title, scale: 0.985, action).accessibilityValue(switchOn.map { $0 ? "On" : "Off" } ?? "")
            } else {
                row.accessibilityElement(children: .combine)
            }
            if divider { Rectangle().fill(c.line).frame(height: 1).padding(.leading, 64) }
        }
    }
}

extension SettingRow where Trailing == EmptyView {
    /// A plain row, or a tappable one with a chevron or a switch.
    init(icon: String, title: String, sub: String? = nil, divider: Bool = true, chevron: Bool = false, switchOn: Bool? = nil,
         action: (() -> Void)? = nil) {
        self.icon = icon; self.title = title; self.sub = sub; self.divider = divider; self.chevron = chevron
        self.switchOn = switchOn; self.trailing = EmptyView(); self.action = action
    }
}

/// A titled group of rows on a card.
private struct Group2<Content: View>: View {
    @Environment(\.c) var c
    let title: String
    @ViewBuilder let content: () -> Content
    init(_ title: String, @ViewBuilder content: @escaping () -> Content) { self.title = title; self.content = content }
    var body: some View {
        Label2(title).padding(.leading, 4).padding(.top, 18).padding(.bottom, 8)
        VStack(alignment: .leading, spacing: 0) { content() }
            .padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading)
            .surfaceCard(c, radius: 22)
    }
}

/// On the right of a Status row: a tick and "On" as plain text, or a green button when it's off.
private struct StatusPill: View {
    @Environment(\.c) var c
    let text: String
    let on: Bool
    var action: (() -> Void)?
    var body: some View {
        if on && action == nil {
            HStack(spacing: 4) {
                Hi("hi_tick", c.accentText, 16)
                Text(text).sayd(13, c.accentText, .semibold)
            }
            .frame(minHeight: 32).padding(.horizontal, 4)
        } else {
            Text(text).sayd(13, on ? c.accentText : c.onAccent, .semibold)
                .padding(.horizontal, 12).frame(minHeight: 32)
                .background(on ? c.accentSoft : c.accent, in: Capsule())
                .tap(text) { action?() }
        }
    }
}

private struct GoalStepper: View {
    @Environment(\.c) var c
    let goal: Int
    let onChange: (Int) -> Void
    var body: some View {
        HStack(spacing: 0) {
            step("hi_minus", "Lower the goal", goal > 250) { onChange(max(250, goal - 250)) }
            Text(goal.formatted()).sayd(15, c.ink, .semibold).frame(width: 56).accessibilityLabel("\(goal) words a day")
            step("hi_plus", "Raise the goal", goal < 10_000) { onChange(min(10_000, goal + 250)) }
        }
    }
    private func step(_ icon: String, _ label: String, _ enabled: Bool, _ action: @escaping () -> Void) -> some View {
        Hi(icon, enabled ? c.accentText : c.muted, 18).frame(width: 34, height: 34)
            .background(enabled ? c.accentSoft : c.sunken, in: Circle())
            .frame(width: 48, height: 48)
            .tap(label) { if enabled { action() } }
    }
}

/// A round radio for pickers.
private struct Radio: View {
    @Environment(\.c) var c
    let on: Bool
    var body: some View {
        Circle().strokeBorder(on ? c.accent : c.muted, lineWidth: 2).frame(width: 22, height: 22)
            .overlay(Circle().fill(on ? c.accent : .clear).padding(5))
    }
}

/// The pages behind Settings and the Home cards. They slide in from the right.
struct DetailScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let detail: Detail
    let backTo: String

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Hi("hi_arrow_left", c.ink, 22)
                Text(backTo).sayd(15, c.ink, .medium)
            }
            .padding(.trailing, 8).frame(minHeight: 48)
            .tap("Back to \(backTo)") { state.backDetail() }
            .padding(.top, 8)
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Text(detailTitle(detail)).sayd(34, c.ink, serif: true).padding(.leading, 4).padding(.top, 8).accessibilityAddTraits(.isHeader)
                    let sub = detailSubtitle(detail)
                    if !sub.isEmpty { Text(sub).sayd(14, c.muted, line: 20).padding(.leading, 4).padding(.top, 4) }
                    page
                    Spacer().frame(height: 40)
                }
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(c.bg.ignoresSafeArea())
        .gesture(DragGesture().onEnded { v in if v.startLocation.x < 30 && v.translation.width > 80 { state.backDetail() } })
    }

    @ViewBuilder private var page: some View {
        switch detail {
        case .general: GeneralPage(state: state)
        case .appearance:
            Group2("Theme") {
                VStack(alignment: .leading, spacing: 10) {
                    let values = ["system", "light", "dark"]
                    Segmented(options: ["Match my iPhone", "Light", "Dark"], selected: max(0, values.firstIndex(of: state.appearance) ?? 0), labelPrefix: "Appearance ") {
                        Store.appearance = values[$0]
                        state.appearance = values[$0]
                    }
                    Text("Same colours as Sayd on your computer.").sayd(13, c.muted).padding(.leading, 4)
                }
                .padding(12)
            }
        case .sessions: SessionsPage(state: state)
        case .microphone, .styles: StylesPage(state: state)
        case .privacy: PrivacyPage(state: state)
        case .account: AccountPage(state: state)
        case .progress: ProgressPage(stats: state.stats)
        case .deleteAccount: DeleteAccountPage(state: state)
        case .dictionary: DictionaryPage(state: state)
        case .appStyles: AppStylesPage(state: state)
        case .log: Text("Empty").sayd(12, c.ink)
        }
    }
}

private struct GeneralPage: View {
    @Bindable var state: SaydState
    var body: some View {
        Group2("Your goal") {
            SettingRow(icon: "hi_target", title: "Daily word goal", sub: "Hit it to keep your streak", divider: false, trailing: {
                GoalStepper(goal: state.goal) { Store.goal = $0; state.refresh() }
            })
        }
        Group2("Status") {
            SettingRow(icon: "hi_mic", title: "Microphone access", sub: state.micOn ? "Sayd can hear you" : "Needed to hear you", trailing: {
                StatusPill(text: state.micOn ? "On" : "Allow", on: state.micOn, action: state.micOn ? nil : {
                    Task { if !(await Recorder.askPermission()) { openSettings() }; state.refresh() }
                })
            })
            SettingRow(icon: "hi_keyboard", title: "Sayd keyboard", sub: state.keyboardOn ? "Added to your keyboards" : "Needed to talk in other apps", trailing: {
                StatusPill(text: state.keyboardOn ? "On" : "Add", on: state.keyboardOn, action: state.keyboardOn ? nil : openSettings)
            })
            SettingRow(icon: "hi_lock", title: "Full Access", sub: state.fullAccessOn ? "The keyboard can reach the Sayd app" : "Needed for the keyboard to reach the app", trailing: {
                StatusPill(text: state.fullAccessOn ? "On" : "Allow", on: state.fullAccessOn, action: state.fullAccessOn ? nil : openSettings)
            })
            SettingRow(icon: "hi_security_check", title: "Run setup again", sub: "Walks through each step", divider: false, chevron: true) {
                state.closeDetails()
                state.skipDone = false
                state.setupStep = 0
                state.screen = .setup
            }
        }
    }
}

/// iPhone only, in Android's style: how a session works and when it ends.
private struct SessionsPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        Group2("How it works") {
            SettingRow(icon: "hi_mic", title: "Start a session", sub: "Open Sayd once. Then the Sayd keyboard's mic works in every app.")
            SettingRow(icon: "hi_wave", title: "Between dictations", sub: "The orange dot stays on, but Sayd only keeps what you say after you tap the mic.")
            SettingRow(icon: "hi_clock", title: "When it ends", sub: "After the quiet time below, or when you end it on the Lock Screen. Then open Sayd again.", divider: false)
        }
        Group2("Now") {
            let engine = SessionEngine.shared
            SettingRow(icon: "hi_mic", title: engine.on ? "A session is on" : "No session right now",
                       sub: engine.on ? "Tap to end it now" : "Tap to start one. The Sayd keyboard's mic works until it ends.",
                       divider: false) {
                if engine.on { engine.end() } else { Task { await engine.start() } }
            }
        }
        Group2("End a session after") {
            VStack(alignment: .leading, spacing: 10) {
                let values = [5, 15, 60]
                Segmented(options: ["5 minutes", "15 minutes", "1 hour"], selected: values.firstIndex(of: state.sessionMinutes) ?? 1, labelPrefix: "End after ") {
                    Store.sessionMinutes = values[$0]
                    state.sessionMinutes = values[$0]
                }
                Text("Of no dictations. A longer session drains a little more battery.").sayd(13, c.muted).padding(.leading, 4)
            }
            .padding(12)
        }
        Group2("In the Sayd app") {
            SettingRow(icon: "hi_mic", title: "The mic next to the tabs", sub: "Talk, then copy what Sayd wrote", divider: false)
        }
    }
}

private struct StylesPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        Group2("Default style") {
            VStack(alignment: .leading, spacing: 10) {
                StylePill(mode: state.mode) { state.pickMode($0) }
                Text("Used in every app unless you pick one for that app.").sayd(13, c.muted).padding(.leading, 4)
            }
            .padding(12)
        }
        Group2("Per app") {
            SettingRow(icon: "hi_styles", title: "Each app's style",
                       sub: state.appStyles.isEmpty ? "Every app uses your default" : state.appStyles.count == 1 ? "1 app set" : "\(state.appStyles.count) apps set",
                       divider: false, chevron: true) { state.openDetail(.appStyles) }
        }
        Group2("Your words") {
            SettingRow(icon: "hi_dictionary", title: "Dictionary", sub: "\(state.dictionary.count) words Sayd spells your way", divider: false, chevron: true) { state.openDetail(.dictionary) }
        }
    }
}

private struct PrivacyPage: View {
    @Bindable var state: SaydState
    var body: some View {
        Group2("How Sayd listens") {
            SettingRow(icon: "hi_wave", title: "Your iPhone's microphone", sub: "While a session is on. Only what you say after tapping the mic is used.")
            SettingRow(icon: "hi_volume", title: "Silence stays on your iPhone", sub: "A recording with no sound is never sent", divider: false)
        }
        Group2("Helping Sayd get better") {
            SettingRow(icon: "hi_chart", title: "Share crash reports",
                       sub: "Where in Sayd's code it broke, Sayd's version and iOS's. Never your words, your account or your iPhone's name.",
                       divider: false, switchOn: state.shareCrashReports) {
                Store.shareCrashReports.toggle()
                state.shareCrashReports = Store.shareCrashReports
            }
        }
        Group2("Turning speech into words") {
            SettingRow(icon: "hi_cloud", title: "Sayd cloud", sub: "Your recording goes to Sayd's server to become words, then it's written in your style.", divider: false)
        }
        Group2("History") {
            SettingRow(icon: "hi_history", title: "Kept on this iPhone", sub: "Your last 500 dictations.")
            SettingRow(icon: "hi_alert", title: "One that didn't go through", sub: "Kept on this iPhone for 24 hours so you can try again")
            SettingRow(icon: "hi_trash", title: "Clear history", sub: "\(state.history.count) dictations on this iPhone", divider: false,
                       action: state.history.isEmpty ? nil : {
                let n = state.history.count
                state.confirm = ConfirmRequest(icon: "hi_trash", title: "Clear your history?",
                    message: "All \(n) \(n == 1 ? "dictation" : "dictations") on this iPhone are deleted, with what you said and what Sayd wrote. Your streak and stats start again. This can't be undone.",
                    confirmTitle: "Clear history") {
                    Store.clearHistory(); state.refresh(); state.toast = "History cleared"
                }
            })
        }
    }
}

private struct AccountPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("You're on \(state.planTitle)").sayd(15, c.onHero, .semibold)
            Text(state.isPro ? "Unlimited words and every style" : "\(state.cloudLeft.formatted()) cloud words left this week").sayd(13, c.onHeroMuted)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .card(c.hero, radius: 24).padding(.top, 18)
        if !state.isPro {
            let taste = Account.shared.tasteLeft ?? Account.weeklyProTaste
            Text("Free gives you \(Account.freeCloudWords.formatted()) cloud words a week. \(taste.formatted()) of \(Account.weeklyProTaste.formatted()) Pro words are left to try Polish and Structure, then Instant until Monday.")
                .sayd(13, c.muted, line: 19).padding(.leading, 4).padding(.top, 12)
        }
        StorePro(state: state)
        Group2("Account") {
            SettingRow(icon: "hi_user", title: state.email ?? "Signed in", sub: "Your Sayd account")
            SettingRow(icon: "hi_logout", title: "Sign out", sub: "Your History stays on this iPhone") {
                state.confirm = ConfirmRequest(icon: "hi_logout", title: "Sign out of Sayd?",
                    message: "The Sayd keyboard stops working until you sign in again with your email code. Your History, Dictionary and settings stay on this iPhone.",
                    confirmTitle: "Sign out") {
                    Store.setToken(nil, email: nil)
                    Account.shared.forget()
                    state.closeDetails()
                    Task { await Api.signOut() }
                    state.refresh()
                }
            }
            SettingRow(icon: "hi_trash", title: "Delete account", sub: "Deletes it from Sayd's server", divider: false, chevron: true) { state.openDetail(.deleteAccount) }
        }
        Group2("About") {
            SettingRow(icon: "hi_info", title: "Version",
                       sub: "Sayd \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "") for iPhone. Updates come from the App Store.", divider: false)
        }
    }
}

/// Pro bought on iPhone through the App Store, Android's PlayPro in Sayd's style: the plans, what Pro adds, one button.
/// Prices come from the App Store in the person's own currency. No money-back line: refunds go through Apple.
private struct StorePro: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @State private var pick = Billing.Plan.yearly
    private let billing = Billing.shared

    var body: some View {
        if state.isPro {
            if billing.ownsAppStore {
                Group2("Your subscription") {
                    SettingRow(icon: "hi_crown", title: "Manage in the App Store", sub: "Change your plan or cancel", divider: false, chevron: true) {
                        if let url = URL(string: "https://apps.apple.com/account/subscriptions") { UIApplication.shared.open(url) }
                    }
                }
            }
        } else {
            let plans: [(Billing.Plan, String, String?)] = [
                (.yearly, "Yearly", billing.products[.yearly].map { "\($0.displayPrice) a year, 25% less than monthly" }),
                (.monthly, "Monthly", billing.products[.monthly].map { "\($0.displayPrice) a month" }),
                (.founder, "Founding member", billing.products[.founder].map { "\($0.displayPrice) once. Pro for life." }),
            ].filter { $0.2 != nil }
            Group2("Sayd Pro") {
                if plans.isEmpty { Text("Loading prices from the App Store.").sayd(14, c.muted).padding(16) }
                ForEach(Array(plans.enumerated()), id: \.offset) { i, p in
                    let picked = pick == p.0
                    HStack(spacing: 14) {
                        Radio(on: picked)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(p.1).sayd(15, c.ink, .semibold)
                            Text(p.2 ?? "").sayd(13, c.muted, line: 18)
                        }
                        Spacer()
                    }
                    .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 60)
                    .tap(p.1, scale: 0.985) { pick = p.0 }
                    .accessibilityAddTraits(picked ? .isSelected : [])
                    if i < plans.count - 1 { Rectangle().fill(c.line).frame(height: 1).padding(.leading, 52) }
                }
            }
            Group2("What Pro adds") {
                SettingRow(icon: "hi_check", title: "No weekly word limit", sub: "Free stops cloud words at \(Account.freeCloudWords.formatted()) a week")
                SettingRow(icon: "hi_check", title: "Polish and Structure every time", sub: "Free gets a taste of them each week")
                SettingRow(icon: "hi_check", title: "Pidgin laid out like Structure", sub: "Paragraphs and lists, not a plain translation")
                SettingRow(icon: "hi_check", title: "Pro on your computer too", sub: "The same account on Mac, Windows and Android", divider: false)
            }
            if let m = billing.message { Text(m).sayd(14, c.ink, .semibold, line: 20).padding(.leading, 4).padding(.top, 14) }
            PrimaryButton(billing.busy ? "Waiting for the App Store" : pick == .founder ? "Become a founding member" : "Get Pro", icon: "hi_crown") {
                guard !billing.busy, !plans.isEmpty else { return }
                Task { await billing.buy(pick) }
            }
            .padding(.top, 16)
            Text(pick == .founder ? "Paid once through the App Store." : "Billed by the App Store. Renews until you cancel, which you can do anytime in Settings, under your name, then Subscriptions.")
                .sayd(13, c.muted, line: 18).padding(.leading, 4).padding(.top, 10)
            HStack(spacing: 14) {
                TextLink("Restore purchases") { Task { await billing.restore() } }
                Spacer()
                TextLink("Terms") { if let u = URL(string: "https://getsayd.xyz/terms") { UIApplication.shared.open(u) } }
                TextLink("Privacy") { if let u = URL(string: "https://getsayd.xyz/privacy") { UIApplication.shared.open(u) } }
            }
            .padding(.top, 4)
            .task { await billing.load() }
        }
    }
}

private struct DeleteAccountPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @State private var reason: String?
    @State private var note = ""
    @State private var busy = false
    @State private var problem: String?
    private let reasons = [("too_expensive", "Too expensive"), ("not_accurate", "Not accurate enough"), ("not_using", "I don't use it enough"),
                           ("switching", "Switching to another app"), ("privacy", "Privacy worries"), ("other", "Something else")]

    var body: some View {
        Text("This deletes your Sayd account and signs you out on every device." + (state.isPro ? " Your Pro plan stops today and you won't be charged again." : "") +
             " Your History, Dictionary and settings stay on this iPhone." + (Billing.shared.ownsAppStore ? " Apple doesn't let us stop an App Store subscription, so cancel it in Settings, under your name, then Subscriptions." : "") + " Changed your mind? Write to hello@getsayd.xyz within 30 days and we can bring it back on the free plan. After that it's erased for good.")
            .sayd(15, c.ink, line: 22).padding(.leading, 4).padding(.top, 16)
        Group2("Why are you leaving? (optional)") {
            ForEach(Array(reasons.enumerated()), id: \.offset) { i, r in
                let picked = reason == r.0
                HStack(spacing: 14) {
                    Radio(on: picked)
                    Text(r.1).sayd(15, c.ink, picked ? .semibold : .regular)
                    Spacer()
                }
                .padding(.horizontal, 16).frame(minHeight: 52)
                .tap(r.1, scale: 0.985) { reason = picked ? nil : r.0 }
                .accessibilityAddTraits(picked ? .isSelected : [])
                if i < reasons.count - 1 { Rectangle().fill(c.line).frame(height: 1).padding(.leading, 16) }
            }
        }
        if reason == "other" {
            Text("Tell us what happened. We read every one.").sayd(14, c.muted).padding(.leading, 4).padding(.top, 14).padding(.bottom, 8)
            TextField("", text: $note, axis: .vertical)
                .font(.geist(15)).foregroundStyle(c.ink).tint(c.accent).lineLimit(4...8)
                .padding(14).frame(minHeight: 96, alignment: .topLeading).surfaceCard(c, radius: 18)
                .onChange(of: note) { _, n in if n.count > 500 { note = String(n.prefix(500)) } }
                .accessibilityLabel("What happened")
        }
        if let problem { Text(problem).sayd(14, c.ink, .semibold).padding(.leading, 4).padding(.top, 14) }
        PrimaryButton(busy ? "Deleting" : "Delete account", icon: "hi_trash", fill: c.record, ink: c.onRecord) {
            guard !busy else { return }
            state.confirm = ConfirmRequest(icon: "hi_trash", title: "Delete your account?",
                message: "You're signed out on every device and Sayd stops working until you make a new account." + (state.isPro ? " Pro stops today." : "") +
                    " Your account can only come back if you write to hello@getsayd.xyz within 30 days.",
                confirmTitle: "Delete account") { delete() }
        }
        .padding(.top, 18).padding(.bottom, 24)
    }

    private func delete() {
        busy = true; problem = nil
        Task {
            do {
                try await Api.deleteAccount(reason: reason, note: note)
            } catch let e as ApiError where e.status == 401 {
            } catch let e as ApiError {
                problem = e.message; busy = false; return
            } catch {
                problem = "Couldn't reach Sayd. Check your connection and try again."; busy = false; return
            }
            Store.setToken(nil, email: nil)
            Account.shared.forget()
            state.closeDetails()
            state.refresh()
            state.toast = "Your account is deleted"
            busy = false
        }
    }
}

private struct DictionaryPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @State private var word = ""
    var body: some View {
        Text("For example Sajib, Dribbble or Pennivault. Sayd writes them this way from then on.").sayd(14, c.muted, line: 20)
            .padding(.leading, 4).padding(.top, 16).padding(.bottom, 10)
        HStack(spacing: 10) {
            TextField("", text: $word, prompt: Text("Add a word").foregroundStyle(c.muted))
                .font(.geist(16)).foregroundStyle(c.ink).tint(c.accent)
                .submitLabel(.done).onSubmit(add)
                .padding(.horizontal, 14).frame(minHeight: 52).surfaceCard(c, radius: 14)
                .onChange(of: word) { _, w in if w.count > 60 { word = String(w.prefix(60)) } }
            PrimaryButton("Add", action: add).fixedSize()
        }
        if state.dictionary.isEmpty {
            Text("No words yet.").sayd(15, c.muted).padding(.leading, 4).padding(.top, 18)
        } else {
            Group2(state.dictionary.count == 1 ? "1 word" : "\(state.dictionary.count) words") {
                ForEach(Array(state.dictionary.enumerated()), id: \.offset) { i, w in
                    HStack {
                        Text(w).sayd(15, c.ink, .semibold).lineLimit(1)
                        Spacer()
                        Hi("hi_close", c.muted, 18).frame(width: 44, height: 44).tap("Remove \(w)") {
                            var list = state.dictionary
                            list.remove(at: i)
                            save(list)
                        }
                    }
                    .padding(.leading, 16).padding(.trailing, 4).frame(minHeight: 52)
                    if i < state.dictionary.count - 1 { Rectangle().fill(c.line).frame(height: 1).padding(.leading, 16) }
                }
            }
        }
    }
    private func add() {
        let w = word.trimmingCharacters(in: .whitespaces)
        guard !w.isEmpty else { return }
        if !state.dictionary.contains(where: { $0.caseInsensitiveCompare(w) == .orderedSame }) { save(state.dictionary + [w]) }
        word = ""
    }
    private func save(_ list: [String]) { Store.dictionary = list; state.refresh(); state.toast = "Saved" }
}

private struct AppStylesPage: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    @State private var openApp: String?
    var body: some View {
        let apps = Array(NSOrderedSet(array: state.history.compactMap(\.app) + state.appStyles.keys.sorted())).compactMap { $0 as? String }.prefix(20)
        Text("Apps show up here once you've dictated in them.").sayd(14, c.muted).padding(.leading, 4).padding(.top, 16).padding(.bottom, 10)
        if apps.isEmpty { Text("None yet. Use the Sayd keyboard in any app and it shows up here.").sayd(15, c.muted) }
        ForEach(Array(apps), id: \.self) { app in
            let own = state.appStyles[app]
            let isOpen = openApp == app
            VStack(spacing: 0) {
                HStack {
                    Text(app).sayd(15, c.ink, .semibold)
                    Spacer()
                    Text(own.map(Writer.shortTitle) ?? "Same as default").sayd(13, c.accentText, .semibold)
                        .padding(.horizontal, 12).padding(.vertical, 6).background(c.accentSoft, in: Capsule())
                }
                .padding(.horizontal, 16).frame(minHeight: 56)
                .tap(isOpen ? "Close" : "Choose a style for \(app)", scale: 0.98) { animate(.smooth(300)) { openApp = isOpen ? nil : app } }
                if isOpen {
                    Rectangle().fill(c.line).frame(height: 1).padding(.horizontal, 16)
                    ForEach([nil] + Writer.modes.map { Optional($0) }, id: \.self) { m in
                        let picked = m == own
                        HStack(spacing: 12) {
                            Radio(on: picked)
                            Text(m.map(Writer.shortTitle) ?? "Same as default").sayd(15, c.ink, picked ? .semibold : .regular)
                            Spacer()
                        }
                        .padding(.horizontal, 16).frame(minHeight: 48)
                        .tap(m.map(Writer.shortTitle) ?? "Same as default", scale: 0.985) {
                            Store.setAppStyle(app, m); state.refresh(); openApp = nil
                        }
                    }
                    .padding(.bottom, 6)
                }
            }
            .surfaceCard(c, radius: 18).padding(.bottom, 8)
        }
    }
}

private struct ProgressPage: View {
    let stats: Stats
    @Environment(\.c) var c
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .lastTextBaseline, spacing: 10) {
                Text("Level \(stats.level)").sayd(34, c.onHero, serif: true)
                Text(stats.levelTitle).sayd(15, c.onHeroMuted)
            }
            Bar(progress: stats.levelProgress, track: c.heroFaint, fill: c.heroAccent).padding(.top, 14)
            Text("\(stats.xp.formatted()) XP. \(stats.xpToNext.formatted()) more to level \(stats.level + 1).").sayd(13, c.onHeroMuted).padding(.top, 8)
            Text("One point for every word, and 50 for every day you talk.").sayd(13, c.onHeroMuted).padding(.top, 2)
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading).card(c.hero, radius: 24).padding(.top, 18)
        HStack(spacing: 10) {
            number(stats.totalWords.formatted(), "words in all")
            number("\(stats.daysTalked)", stats.daysTalked == 1 ? "day talked" : "days talked")
        }
        .padding(.top, 10)
        HStack(spacing: 10) {
            number("\(stats.streak)", "day streak")
            number("\(stats.bestStreak)", "best streak")
        }
        .padding(.top, 10)
        let week = stats.summary()
        Group2("This week") {
            VStack(alignment: .leading, spacing: 6) {
                let top = max(week.daily.max() ?? 1, 1)
                HStack(alignment: .bottom, spacing: 8) {
                    ForEach(Array(week.daily.enumerated()), id: \.offset) { _, w in
                        GeometryReader { g in
                            VStack { Spacer(minLength: 0)
                                RoundedRectangle(cornerRadius: 6, style: .continuous).fill(w > 0 ? c.accent : c.sunken)
                                    .frame(height: g.size.height * max(0.05, CGFloat(w) / CGFloat(top)))
                            }
                        }
                    }
                }
                .frame(height: 96)
                HStack(spacing: 8) {
                    ForEach(Array(["M", "T", "W", "T", "F", "S", "S"].enumerated()), id: \.offset) { _, d in
                        Text(d).sayd(11.5, c.muted).frame(maxWidth: .infinity)
                    }
                }
                Text("\(week.words.formatted()) words in \(week.count) dictations. About \(Stats.duration(week.savedMinutes)) saved.").sayd(13, c.muted).padding(.top, 6)
            }
            .padding(16)
        }
        Group2("Badges") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3), spacing: 16) {
                ForEach(stats.badges) { b in
                    VStack(spacing: 0) {
                        Hi(b.icon, b.earned ? c.accentText : c.muted, 24).frame(width: 52, height: 52).background(b.earned ? c.accentSoft : c.sunken, in: Circle())
                        Text(b.title).sayd(12.5, b.earned ? c.ink : c.muted, .medium).multilineTextAlignment(.center).padding(.top, 6)
                        Text(b.earned ? "Earned" : b.how).sayd(11.5, c.muted, line: 15).multilineTextAlignment(.center)
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(b.title + (b.earned ? ", earned" : ", not yet. \(b.how)"))
                }
            }
            .padding(.horizontal, 8).padding(.vertical, 12)
        }
    }
    private func number(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value).sayd(26, c.ink, serif: true)
            Text(label).sayd(13, c.muted)
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).surfaceCard(c, radius: 20)
    }
}
