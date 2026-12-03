import SwiftUI
import AppKit
import UniformTypeIdentifiers
import Combine
import LocalAuthentication

/// Settings: seven sections down the left, the chosen one on the right.
struct SettingsScreen: View {
    @State private var learnStyle = StyleLearner.isOn
    @ObservedObject var state: AppState
    @State private var pane: Pane = .general
    @Namespace private var paneSlider
    @State private var appearance = AppearanceMode.saved
    @AppStorage("weeklyRecap") private var weeklyRecap = true
    @AppStorage("setupDone") private var setupDone = true
    @AppStorage("showInDock") private var showInDock = false
    @AppStorage("handsFreeAutoStop") private var handsFreeAutoStop = true
    @AppStorage("openWindowAtLaunch") private var openWindowAtLaunch = false
    /// Anonymous usage data (Telemetry.swift), on by default. Turning it off forgets what hasn't been sent.
    @AppStorage(Telemetry.enabledKey) private var shareUsageData = true
    @AppStorage(AudioDucker.modeKey) private var whileTalking = WhileTalking.lower.rawValue
    @AppStorage(AudioDucker.speakersOnlyKey) private var whileTalkingSpeakersOnly = true
    /// Hidden developer options: your own API keys and test mode. Only Sayd's admins can open them:
    /// tap Version 7 times, then confirm with Touch ID or the Mac's password.
    @AppStorage("developerMode") private var developerMode = false
    @ObservedObject private var accountState = Account.shared
    @State private var deletingAccount = false
    @State private var versionTaps = 0
    @State private var lastVersionTap = Date.distantPast
    @ObservedObject private var updates = Updates.shared

    enum Pane: String, CaseIterable, Identifiable {
        case general, appearance, shortcuts, microphone, styles, ai, account, developer
        var id: String { rawValue }

        var title: String {
            switch self {
            case .general: return "General"
            case .appearance: return "Appearance"
            case .shortcuts: return "Shortcuts"
            case .microphone: return "Microphone"
            case .styles: return "Writing styles"
            case .ai: return "AI and privacy"
            case .account: return "Plan and account"
            case .developer: return "Developer"
            }
        }

        var icon: String {
            switch self {
            case .general: return "hi-settings"
            case .appearance: return "hi-brush"
            case .shortcuts: return "hi-keyboard"
            case .microphone: return "hi-mic"
            case .styles: return "hi-styles"
            case .ai: return "hi-shield"
            case .account: return "hi-crown"
            case .developer: return "hi-code"
            }
        }

        var subtitle: String {
            switch self {
            case .general: return "The basics"
            case .appearance: return "Light, dark, or follow your Mac"
            case .shortcuts: return "Every key Sayd listens for"
            case .microphone: return "Pick what Sayd hears you through"
            case .styles: return "Each app can get its own style"
            case .ai: return "Where your words are polished, and what is kept"
            case .account: return "Your plan, version and feedback"
            case .developer: return "Your own API keys and test mode. Only you can see this"
            }
        }
    }

    var body: some View {
        HStack(spacing: 0) {
            sidebar
            Divider().overlay(Palette.line)
            SaydScroll {
                VStack(alignment: .leading, spacing: 20) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(pane.title).font(.serif(34)).tracking(-0.8)
                        Text(pane.subtitle).font(.geist(13)).foregroundStyle(Palette.muted)
                    }
                    .rise(0)
                    content.rise(0.08)
                }
                .frame(maxWidth: 760, alignment: .leading)
                .padding(.horizontal, 40)
                .padding(.vertical, 28)
                .frame(maxWidth: .infinity, alignment: .center)
                .id(pane)
                .transition(.opacity.combined(with: .offset(y: 10)))
            }
        }
        .onChange(of: showInDock) { _, _ in DockIcon.update() }
        .onAppear(perform: takePaneRequest)
        .onChange(of: state.settingsPaneRequest) { _, _ in takePaneRequest() }
    }

    private func takePaneRequest() {
        guard let request = state.settingsPaneRequest else { return }
        pane = request
        state.settingsPaneRequest = nil
    }

    // MARK: Sidebar

    private var sidebar: some View {
        VStack(alignment: .leading, spacing: 2) {
            SectionLabel(text: "Settings").padding(.horizontal, 10).padding(.bottom, 6)
            ForEach(Pane.allCases.filter { $0 != .developer || (developerMode && accountState.isAdmin) }) { item in
                let on = item == pane
                Button {
                    withAnimation(.snappy(duration: 0.25)) { pane = item }
                } label: {
                    HStack(spacing: 10) {
                        HugeIcon(item.icon, size: 16).foregroundStyle(on ? Palette.accentText : Palette.muted)
                        Text(item.title)
                            .font(.geist(13, on ? .semibold : .medium))
                            .foregroundStyle(on ? Palette.ink : Palette.muted)
                        Spacer()
                    }
                    .padding(.horizontal, 10)
                    .frame(height: 34)
                    .background {
                        if on {
                            RoundedRectangle(cornerRadius: 9)
                                .fill(Palette.sunken)
                                .matchedGeometryEffect(id: "pane", in: paneSlider)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
            }
            Spacer()
            Text("Sayd \(AppInfo.version), by Yves Kwameh")
                .font(.geist(11))
                .foregroundStyle(Palette.muted)
                .padding(.horizontal, 10)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 24)
        .frame(width: 230)
    }

    @ViewBuilder
    private var content: some View {
        switch pane {
        case .general: general
        case .appearance: appearancePane
        case .shortcuts: shortcuts
        case .microphone: microphone
        case .styles: styles
        case .ai: ai
        case .account: account
        case .developer: developer
        }
    }

    // MARK: General

    private var general: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup {
                SettingRow(icon: "hi-laptop", title: "Open at login", sub: "Sayd is ready the moment your Mac is") {
                    SwitchToggle(isOn: $state.launchAtLogin)
                }
                SettingRow(icon: "hi-home", title: "Open this window when Sayd starts", sub: "Off: Sayd starts quietly in the menu bar") {
                    SwitchToggle(isOn: $openWindowAtLaunch)
                }
                SettingRow(icon: "hi-computer", title: "Show in the Dock", sub: "Off: the Dock icon only shows while this window is open") {
                    SwitchToggle(isOn: $showInDock)
                }
                SettingRow(icon: "hi-volume", title: "Start and stop sounds", sub: "A soft click when Sayd starts and stops listening") {
                    SwitchToggle(isOn: $state.playSounds)
                }
                SettingRow(icon: "hi-wave", title: "Show the pill", sub: "See when Sayd is listening. Problems still show.") {
                    SwitchToggle(isOn: $state.showPill)
                }
                SettingRow(icon: "hi-copy", title: "Copy instead of paste", sub: "Put the text on the clipboard only") {
                    SwitchToggle(isOn: $state.copyOnly)
                }
                SettingRow(icon: "hi-bell", title: "Weekly recap", sub: "A short card on Home every Monday", divider: false) {
                    SwitchToggle(isOn: $weeklyRecap)
                }
            }
            SettingsGroup(title: "While you talk") {
                whileTalkingRow(.lower, icon: "hi-sliders", title: "Lower other sounds",
                                sub: "Music and videos keep playing, too quietly for the mic to hear")
                whileTalkingRow(.mute, icon: "hi-volume", title: "Mute other sounds",
                                sub: "Silence everything until you let go")
                whileTalkingRow(.pause, icon: "hi-pause", title: "Pause what's playing",
                                sub: "Music and videos pause, then carry on when you finish")
                whileTalkingRow(.nothing, icon: "hi-close", title: "Leave my sound alone",
                                sub: "Sayd doesn't touch your volume or music")
                SettingRow(icon: "hi-computer", title: "Only when using speakers",
                           sub: "Music in headphones barely reaches the mic, so Sayd leaves it playing",
                           divider: whileTalkingSpeakersOnly) {
                    SwitchToggle(isOn: $whileTalkingSpeakersOnly)
                }
                if whileTalkingSpeakersOnly { OutputKindRow() }
            }
            if whileTalking == WhileTalking.lower.rawValue {
                SettingsGroup { SafeLevelRow() }
            }
            SettingsGroup {
                SettingRow(icon: "hi-target", title: "Daily word goal", sub: "Hit it to keep your streak", divider: false) {
                    Segmented(options: [500, 1500, 3000].map { (value: $0, label: $0.formatted(), icon: String?.none) },
                              selection: $state.dailyGoal)
                        .fixedSize()
                }
            }
            SettingsGroup(title: "Status") {
                SettingRow(icon: "hi-mic", title: "Microphone access",
                           sub: state.micGranted ? "Sayd can hear you" : "Sayd can't hear you yet") {
                    if state.micGranted { StatusTag(text: "Allowed") } else {
                        Button("Allow") { state.requestMicrophone() }.buttonStyle(PrimaryButton())
                    }
                }
                SettingRow(icon: "hi-shield", title: "Accessibility access",
                           sub: state.accessibilityGranted ? "Sayd can hear the shortcut and paste" : "Needed for the shortcut and pasting",
                           divider: false) {
                    if state.accessibilityGranted { StatusTag(text: "Allowed") } else {
                        Button("Allow") { state.requestAccessibility() }.buttonStyle(PrimaryButton())
                    }
                }
            }
        }
    }

    private func whileTalkingRow(_ mode: WhileTalking, icon: String, title: String, sub: String) -> some View {
        let on = whileTalking == mode.rawValue
        return Button {
            withAnimation(.snappy(duration: 0.2)) { whileTalking = mode.rawValue }
        } label: {
            SettingRow(icon: icon, title: title, sub: sub) { Radio(on: on) }
                .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }

    private func tidy(_ text: String, _ prefix: String) -> String {
        let rest = text.replacingOccurrences(of: prefix, with: "")
        return rest.prefix(1).uppercased() + rest.dropFirst()
    }

    // MARK: Appearance

    private var appearancePane: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup(title: "Theme") {
                HStack(spacing: 12) {
                    ForEach([AppearanceMode.light, .dark, .system]) { mode in themeCard(mode) }
                }
                .padding(16)
            }
            SettingsGroup(title: "Where the pill shows") {
                HStack(spacing: 12) {
                    ForEach(PillSpot.allCases) { spot in spotCard(spot) }
                }
                .padding(16)
            }
        }
    }

    private func themeCard(_ mode: AppearanceMode) -> some View {
        let on = appearance == mode
        return Button {
            appearance = mode
            mode.apply()
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 0) {
                    if mode != .dark { miniWindow(dark: false) }
                    if mode != .light { miniWindow(dark: true) }
                }
                .frame(height: 84)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                HStack(spacing: 6) {
                    HugeIcon(mode.icon, size: 15)
                    Text(mode.title).font(.geist(13, .semibold))
                    Spacer()
                    if on { HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accentText) }
                }
            }
            .choiceCard(on: on)
        }
        .buttonStyle(.pointer)
    }

    private func miniWindow(dark: Bool) -> some View {
        let bg = Color(nsColor: NSColor(hex: dark ? 0x09100C : 0xF7FAF7))
        let card = Color(nsColor: NSColor(hex: dark ? 0x16231A : 0xFFFFFF))
        let ink = Color(nsColor: NSColor(hex: dark ? 0xEEF6F0 : 0x0F1A14))
        let accent = Color(nsColor: NSColor(hex: dark ? 0x4ADE80 : 0x14804A))
        return ZStack(alignment: .topLeading) {
            bg
            VStack(alignment: .leading, spacing: 6) {
                Capsule().fill(ink.opacity(0.8)).frame(width: 34, height: 5)
                RoundedRectangle(cornerRadius: 5).fill(card).frame(height: 26)
                HStack(spacing: 4) {
                    Capsule().fill(accent).frame(width: 20, height: 5)
                    Capsule().fill(ink.opacity(0.3)).frame(width: 28, height: 5)
                }
            }
            .padding(10)
        }
        .frame(maxWidth: .infinity)
    }

    private func spotCard(_ spot: PillSpot) -> some View {
        let on = state.pillSpot == spot
        return Button { state.pillSpot = spot } label: {
            VStack(alignment: .leading, spacing: 10) {
                ZStack(alignment: spot == .top ? .top : .bottom) {
                    RoundedRectangle(cornerRadius: 10).fill(Palette.sunken)
                    Capsule()
                        .fill(Palette.ink)
                        .frame(width: 44, height: 12)
                        .padding(spot == .top ? .top : .bottom, 10)
                        .offset(x: spot == .cursor ? 26 : 0, y: spot == .cursor ? -22 : 0)
                }
                .frame(height: 84)
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                HStack {
                    Text(spot.title).font(.geist(13, .semibold))
                    Spacer()
                    if on { HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accentText) }
                }
            }
            .choiceCard(on: on)
        }
        .buttonStyle(.pointer)
    }

    // MARK: Shortcuts

    private var shortcuts: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup {
                SettingRow(icon: "hi-mic", title: "Push to talk",
                           sub: state.pushKey.usesFn
                               ? "Hold to talk, let go to paste. In System Settings, Keyboard, set \"Press fn key to\" to \"Do Nothing\" so macOS doesn't open its own dictation."
                               : "Hold to talk, let go to paste. A quick tap does nothing.",
                           divider: true) {
                    KeyCap(text: state.pushKey.short)
                }
                KeyboardPicker(state: state, unit: 38)
                    .padding(16)
                    .frame(maxWidth: .infinity)
            }
            SettingsGroup(title: "Anywhere") {
                SettingRow(icon: "hi-lock", title: "Hands-free", sub: "Tap your talk key twice, then talk without holding. Press it again or click Done to finish.") {
                    HStack(spacing: 4) { KeyCap(text: state.pushKey.short); KeyCap(text: "×2") }
                }
                SettingRow(icon: "hi-pause", title: "Stop hands-free after quiet", sub: "Finishes and pastes after 10 seconds of silence") {
                    SwitchToggle(isOn: $handsFreeAutoStop)
                }
                SettingRow(icon: "hi-close", title: "Cancel", sub: "Esc in hands-free. While holding, press any other key.") {
                    KeyCap(text: "Esc")
                }
                SettingRow(icon: "hi-copy", title: "Paste last dictation", sub: "Pastes it again where your cursor is") {
                    HStack(spacing: 4) { KeyCap(text: "⌃"); KeyCap(text: "⌥"); KeyCap(text: "V") }
                }
                SettingRow(icon: "hi-styles", title: "Switch writing style",
                           sub: "1 Instant, 2 Polish, 3 Structure, 4 Pidgin. Changes the app you're in if it has its own style.",
                           divider: false) {
                    HStack(spacing: 4) { KeyCap(text: "⌃"); KeyCap(text: "⌥"); KeyCap(text: "1 to 4") }
                }
            }
            SettingsGroup(title: "In the Sayd window") {
                SettingRow(icon: "hi-search", title: "Search everything you said", sub: "In the Sayd window") {
                    HStack(spacing: 4) { KeyCap(text: "⌘"); KeyCap(text: "K") }
                }
                SettingRow(icon: "hi-settings", title: "Open Settings", sub: "In the Sayd window", divider: false) {
                    HStack(spacing: 4) { KeyCap(text: "⌘"); KeyCap(text: ",") }
                }
            }
        }
    }

    // MARK: Microphone

    private var microphone: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup {
                micRow(uid: "", name: "Automatic", sub: "The built-in mic when there is one. Fastest and most reliable.",
                       last: state.microphones.isEmpty)
                ForEach(state.microphones) { mic in
                    micRow(uid: mic.uid, name: mic.name,
                           sub: mic.isBuiltIn ? "Built in" : "External. Bluetooth mics can add a short delay.",
                           last: mic.id == state.microphones.last?.id)
                }
            }
            HStack(spacing: 6) {
                HugeIcon("hi-check", size: 14).foregroundStyle(Palette.accentText)
                Text("Using \(state.activeMicrophoneName) now").font(.geist(12)).foregroundStyle(Palette.muted)
            }
            .padding(.leading, 4)
        }
    }

    private func micRow(uid: String, name: String, sub: String, last: Bool) -> some View {
        let on = state.selectedMicrophoneUID == uid
        return Button { state.selectedMicrophoneUID = uid } label: {
            SettingRow(icon: uid.isEmpty ? "hi-sparkles" : "hi-mic", title: name, sub: sub, divider: !last) {
                Radio(on: on)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }

    // MARK: Writing styles

    private var styles: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup(title: "Default style") {
                VStack(alignment: .leading, spacing: 10) {
                    Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) },
                              selection: $state.writingMode)
                        .fixedSize()
                    Text(state.writingMode.summary).font(.geist(12)).foregroundStyle(Palette.muted)
                    if !Account.shared.isPro && state.writingMode != .instant {
                        ProStyleNote(state: state, mode: state.writingMode).padding(.top, 2)
                    } else if state.writingMode.usesAI && !state.aiAvailable {
                        Text("This style needs an AI model. Set one up in AI and privacy. Until then Sayd uses Instant.")
                            .font(.geist(12))
                            .foregroundStyle(Palette.warnText)
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            SettingsGroup(title: "Per app") {
                ForEach(styledApps, id: \.self) { bundleID in
                    appRow(bundleID)
                }
                Button(action: addApp) {
                    HStack(spacing: 10) {
                        HugeIcon("hi-plus", size: 16)
                            .frame(width: 28, height: 28)
                            .background(RoundedRectangle(cornerRadius: 8).fill(Palette.sunken))
                        Text("Add an app").font(.geist(13, .semibold))
                        Spacer()
                    }
                    .foregroundStyle(Palette.accentText)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
            }

            SettingsGroup(title: "Learns how you write") {
                learnStyleRow
            }

            if !Account.shared.isPro {
                HStack(spacing: 8) {
                    ProBadge()
                    Text("Your own style settings below (tone, length, lists, sign-off) apply with Pro.")
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                }
                .padding(.leading, 4)
                .padding(.bottom, -8)
            }
            StyleEditor(state: state)
        }
    }

    /// Apps with their own style first, then the apps you dictate into most.
    private var styledApps: [String] {
        var ids = state.appStyles.keys.sorted { AppNames.name(for: $0) < AppNames.name(for: $1) }
        var seen = Set(ids)
        for entry in state.history {
            guard ids.count < 8 else { break }
            if let id = entry.bundleID, !seen.contains(id) {
                ids.append(id)
                seen.insert(id)
            }
        }
        return ids
    }

    /// Sayd learns from your History on this Mac how you write in each app (Pro). Shows what it has learned so far.
    @ViewBuilder
    private var learnStyleRow: some View {
        if Account.shared.isPro {
            SettingRow(icon: "hi-sparkles", title: "Learn how I write",
                       sub: StyleLearner.isOn
                           ? StyleLearner.shared.summary(appName: { AppNames.name(for: $0) })
                           : "Off. Polish and Structure write the same way in every app.",
                       divider: StyleLearner.isOn) {
                SaydSwitch(isOn: Binding(
                    get: { learnStyle },
                    set: { on in
                        learnStyle = on
                        StyleLearner.isOn = on
                        if on { StyleLearner.shared.learn(from: state.history, force: true) }
                    }))
            }
            if learnStyle {
                SettingRow(title: "Forget what Sayd learned", sub: "Starts again from your next dictations. Your History stays.", divider: false) {
                    Button("Forget") {
                        StyleLearner.shared.reset()
                        StyleLearner.shared.learn(from: state.history, force: true)
                        state.flash("Sayd will learn again from your History")
                    }
                    .buttonStyle(SoftButton())
                }
            }
        } else {
            SettingRow(icon: "hi-sparkles", title: "Learn how I write",
                       sub: "Sayd learns from your dictations on this Mac how you write in each app, like short messages in Slack or greetings in email. Part of Pro.",
                       divider: false) {
                Button { state.openSettings(.account) } label: { ProBadge() }
                    .buttonStyle(.pointer)
            }
        }
    }

    private func appRow(_ bundleID: String) -> some View {
        let name = AppNames.name(for: bundleID)
        let custom = state.appStyles[bundleID]
        return VStack(spacing: 0) {
            HStack(spacing: 12) {
                AppIconView(bundleID: bundleID, name: name, size: 28)
                VStack(alignment: .leading, spacing: 2) {
                    Text(name).font(.geist(13, .semibold))
                    Text(custom == nil ? "Uses your default style"
                         : (Account.shared.allows(custom!) ? custom!.summary : "\(custom!.shortTitle) is part of Pro. Uses Instant on Free."))
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }
                Spacer(minLength: 12)
                SaydDropdown(
                    label: custom?.shortTitle ?? "Default",
                    icon: (custom ?? state.writingMode).icon,
                    options: [DropdownOption(id: "default", title: "Default (\(state.writingMode.shortTitle))", subtitle: "Follows your default style", icon: "hi-sparkles")]
                        + WritingMode.allCases.map { DropdownOption(id: $0.rawValue, title: $0.title,
                                                                    subtitle: Account.shared.allows($0) ? $0.summary : "Pro. \($0.summary)",
                                                                    icon: $0.icon) },
                    selected: custom?.rawValue ?? "default"
                ) { id in
                    state.appStyles[bundleID] = WritingMode(rawValue: id)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            Divider().overlay(Palette.line).padding(.leading, 16)
        }
    }

    private func addApp() {
        state.pickingApp = true
    }

    // MARK: AI and privacy

    private var ai: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup(title: "Turning speech into words") {
                SettingRow(icon: "hi-mic", title: "Speech engine", sub: speechSubtitle, divider: false) {
                    Segmented(options: [(value: SpeechChoice.whisper, label: "Whisper", icon: String?.none),
                                        (value: SpeechChoice.apple, label: "Apple", icon: String?.none)],
                              selection: $state.speechChoice)
                        .fixedSize()
                }
            }
            SectionLabel(text: "Polishing your words").padding(.leading, 4).padding(.bottom, -12)
            HStack(spacing: 12) {
                engineCard(cloud: true)
                engineCard(cloud: false)
            }
            if !state.cloud.enabled {
                SettingsGroup(title: "On this Mac") {
                    if state.appleAIAvailable {
                        SettingRow(icon: "hi-laptop", title: "Apple AI", sub: "Built into macOS, nothing to download", divider: false) {
                            StatusTag(text: "Ready")
                        }
                    } else {
                        SettingRow(icon: "hi-sliders", title: "Model", sub: "Bigger writes better, smaller is faster") {
                            QwenSizePicker(qwen: state.qwen)
                        }
                        QwenStatusRow(state: state, qwen: state.qwen)
                    }
                }
            }
            SettingsGroup(title: "History") {
                SettingRow(icon: "hi-history", title: "Keep history for", sub: "Stored only on this Mac") {
                    Segmented(options: [(value: 0, label: "Off", icon: String?.none),
                                        (value: 30, label: "30 days", icon: String?.none),
                                        (value: 365, label: "1 year", icon: String?.none),
                                        (value: -1, label: "Always", icon: String?.none)],
                              selection: keepBinding)
                        .fixedSize()
                }
                // Recordings (3 Dec 2026): kept with each dictation on this Mac, so they can be played and saved from History.
                SettingRow(icon: "hi-mic", title: "Keep recordings for", sub: "Play or save them from History. Only on this Mac.") {
                    Segmented(options: [(value: 0, label: "Off", icon: String?.none),
                                        (value: 7, label: "7 days", icon: String?.none),
                                        (value: 30, label: "30 days", icon: String?.none),
                                        (value: -1, label: "Always", icon: String?.none)],
                              selection: $state.recordingKeepDays)
                        .fixedSize()
                }
                SettingRow(icon: "hi-trash", title: "Delete recordings", sub: "Recordings use \(ByteCountFormatter.string(fromByteCount: RecordingStore.bytesUsed, countStyle: .file)) on this Mac. Ones that didn't go through stay.") {
                    Button("Delete") {
                        state.confirm = ConfirmRequest(
                            title: "Delete your recordings?",
                            message: "The recordings kept with your dictations are deleted from this Mac. What Sayd wrote stays in History. This can't be undone.",
                            confirmTitle: "Delete recordings"
                        ) { [state] in
                            RecordingStore.deleteAll()
                            state.flash("Recordings deleted")
                        }
                    }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-trash", title: "Clear history", sub: "\(state.history.count) dictations on this Mac", divider: false) {
                    Button("Clear") {
                        state.confirm = ConfirmRequest(
                            title: "Clear all history?",
                            message: "This deletes all \(state.history.count) dictations and their recordings from this Mac. Your streak and progress start again. This can't be undone.",
                            confirmTitle: "Clear history"
                        ) { [state] in
                            state.clearHistory()
                        }
                    }
                        .buttonStyle(SecondaryButton())
                        .disabled(state.history.isEmpty)
                }
            }
            SettingsGroup(title: "Helping Sayd get better") {
                SettingRow(icon: "hi-chart", title: "Share anonymous usage data", sub: "Counts such as how many dictations and which features, and crash reports. Never your words, your account or this Mac's name.", divider: false) {
                    SwitchToggle(isOn: $shareUsageData)
                        .onChange(of: shareUsageData) { _, on in
                            if !on { Telemetry.shared.clear() }
                            CrashReports.update()
                        }
                }
            }
            HStack(alignment: .top, spacing: 8) {
                HugeIcon("hi-lock", size: 14).foregroundStyle(Palette.muted)
                Text("Your history and dictionary never leave this Mac. With Fast on, only the text of each dictation is sent to the cloud model to be polished.")
                    .font(.geist(12))
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.leading, 4)
        }
    }

    private var speechSubtitle: String {
        switch state.speechChoice {
        case .whisper:
            return WhisperCloud.isReady
                ? "Whisper large-v3-turbo in the cloud. Best with accents, names and fast speech. Apple's engine runs alongside as a backup if the internet drops."
                : "Not connected on this Mac yet, so Sayd uses Apple's engine for now."
        case .apple:
            return "Apple's engine on this Mac. Private and works offline, but weaker with accents and names."
        }
    }

    private var keepBinding: Binding<Int> {
        Binding(
            get: { state.historyKeepDays },
            set: { days in
                let count = removedCount(days)
                guard count > 0 else {
                    state.historyKeepDays = days
                    return
                }
                state.confirm = ConfirmRequest(
                    icon: "hi-history",
                    title: "Delete older dictations?",
                    message: "Keeping \(days == 0 ? "no history" : "\(days) days") deletes \(count) \(count == 1 ? "dictation" : "dictations") from this Mac. This can't be undone.",
                    confirmTitle: "Delete \(count)"
                ) { [state] in
                    state.historyKeepDays = days
                }
            }
        )
    }

    private func removedCount(_ days: Int) -> Int {
        guard days >= 0 else { return 0 }
        let cutoff = Date().addingTimeInterval(-Double(days) * 86_400)
        return state.history.filter { $0.date < cutoff }.count
    }

    private func engineCard(cloud: Bool) -> some View {
        let on = state.cloud.enabled == cloud
        let status: String
        if cloud {
            // Connected means signed in (or an admin key with developer options), whether or not Fast is the one picked.
            status = !(SaydAPI.token != nil || state.cloud.usesOwnKey) ? "Not connected on this Mac yet"
                : (developerMode ? state.cloud.label : "Fastest models, about a second")
        } else if state.appleAIAvailable {
            status = "Apple AI, nothing to download"
        } else {
            status = state.qwen.isDownloaded ? "Model downloaded" : "\(state.qwen.downloadSize) download"
        }
        return Button { state.cloud.enabled = cloud } label: {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    HugeIcon(cloud ? "hi-cloud" : "hi-laptop", size: 18)
                        .foregroundStyle(on ? Palette.accentText : Palette.ink)
                        .frame(width: 36, height: 36)
                        .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : Palette.sunken))
                    Spacer()
                    if on { HugeIcon("hi-check", size: 16).foregroundStyle(Palette.accentText) }
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(cloud ? "Fast" : "Private").font(.geist(15, .semibold))
                    Text(cloud ? "Polished in the cloud" : "Polished on this Mac").font(.geist(12)).foregroundStyle(Palette.muted)
                }
                HStack(spacing: 6) {
                    HugeIcon(cloud ? "hi-flash" : "hi-lock", size: 13)
                    Text(status).lineLimit(1)
                }
                .font(.geist(12, .medium))
                .foregroundStyle(Palette.muted)
            }
            .padding(6)
            .choiceCard(on: on)
        }
        .buttonStyle(.pointer)
    }

    // MARK: Developer (hidden)

    /// Seven quick taps on Version show or hide the Developer pane, like Android's build number.
    /// For anyone who isn't an admin the taps do nothing at all, so there's nothing to find.
    private func tapVersion() {
        if Date().timeIntervalSince(lastVersionTap) > 2 { versionTaps = 0 }
        lastVersionTap = Date()
        versionTaps += 1
        guard accountState.isAdmin else {
            // Not an admin as far as this Mac knows yet. On the 7th tap, ask the server once, without
            // showing anything, in case this account became an admin since Sayd last checked.
            if versionTaps >= 7 {
                versionTaps = 0
                Task {
                    await accountState.refresh()
                    if accountState.isAdmin && !developerMode { unlockDeveloperOptions() }
                }
            }
            return
        }
        let left = 7 - versionTaps
        if left <= 0 {
            versionTaps = 0
            if developerMode {
                withAnimation(.snappy(duration: 0.25)) { developerMode = false }
                state.flash("Developer options are hidden")
            } else {
                unlockDeveloperOptions()
            }
        } else if left <= 3 {
            state.flash("\(left) more \(left == 1 ? "tap" : "taps") to \(developerMode ? "hide" : "show") developer options")
        }
    }

    /// Asks once, in Sayd's own dialog, then deletes the account on the server and signs out here.
    private func askToDeleteAccount() {
        let plan: String
        switch accountState.plan {
        case .pro: plan = accountState.onPass ? " Your Pro pass ends today." : " Your Pro subscription stops today and you won't be charged again."
        case .founder: plan = " You give up your founding member place and Pro for life."
        case .free: plan = ""
        }
        var request = ConfirmRequest(
            title: "Delete your account?",
            message: "This deletes your Sayd account and signs you out.\(plan) Your history, Dictionary and settings stay on this Mac. Changed your mind? Write to hello@getsayd.xyz within 30 days and we can bring it back on the free plan. After that it's erased for good.",
            confirmTitle: "Delete account"
        ) {}
        request.choices = [("too_expensive", "Too expensive"), ("not_accurate", "Not accurate enough"), ("not_using", "I don't use it enough"),
                           ("switching", "Switching to another app"), ("privacy", "Privacy worries"), ("other", "Something else")]
        request.noteChoice = "other"
        request.notePrompt = "Tell us what happened. We read every one."
        request.choiceAction = { reason, note in
            deletingAccount = true
            Task {
                do {
                    try await accountState.deleteAccount(reason: reason, note: note)
                    state.flash("Your account is deleted")
                } catch {
                    state.flash(error.localizedDescription)
                }
                deletingAccount = false
            }
        }
        state.confirm = request
    }

    /// Touch ID or the Mac's password, so nobody else at this Mac can open them.
    private func unlockDeveloperOptions() {
        let context = LAContext()
        var problem: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &problem) else {
            state.flash("Set a password on this Mac to use developer options")
            return
        }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "turn on developer options") { ok, _ in
            Task { @MainActor in
                if ok {
                    withAnimation(.snappy(duration: 0.25)) { developerMode = true }
                    state.flash("Developer options are on")
                } else {
                    state.flash("Developer options stay off")
                }
            }
        }
    }

    private var developer: some View {
        VStack(alignment: .leading, spacing: 20) {
            CloudSettings(cloud: state.cloud)
            Text("Whisper uses the Groq key. Keys stay in this Mac's Keychain and never ship with the app.")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .padding(.leading, 4)
                .padding(.top, -12)
            AccountTestMode()
            TestEmailsRow()
            SettingsGroup(title: "Testing") {
                SettingRow(icon: "hi-sparkles", title: "Preview celebrations", sub: "Level up, streak, new badge, goal hit and Welcome to Pro, one after another") {
                    Button("Play") { state.previewCelebrations() }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-gift", title: "Preview an opened gift", sub: "The moment someone opens a gift, with sample details. Nothing changes on your account") {
                    Button("Show") {
                        state.giftOpened = Account.GiftOpened(months: 3, endsAt: Date().addingTimeInterval(92 * 86_400), fromName: "Tunde", extended: false)
                    }
                    .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-user", title: "See Sayd as Free", sub: accountState.viewAsFree ? "On. Styles, Pro chips and the taste of Pro show as on Free. Nothing changes on your account" : "Check the Free plan's styles, Pro chips and the weekly taste of Pro") {
                    SaydSwitch(isOn: $accountState.viewAsFree)
                }
                SettingRow(icon: "hi-sparkles", title: "Taste of Pro", sub: "\(accountState.tasteWords) of \(Account.weeklyProTaste) Pro words used this week (Free only)") {
                    HStack(spacing: 8) {
                        Button("Almost used") { Account.shared.resetTaste(used: Account.weeklyProTaste - 30) }
                            .buttonStyle(SecondaryButton())
                        Button("Reset") { Account.shared.resetTaste() }
                            .buttonStyle(SecondaryButton())
                    }
                }
                SettingRow(icon: "hi-note", title: "Writing test", sub: state.writingTestProgress.map { "Running, \($0)" } ?? "Runs writing-test.json from a folder you pick through Sayd's cloud and saves writing-results.json beside it") {
                    Button("Run") {
                        let panel = NSOpenPanel()
                        panel.canChooseDirectories = true
                        panel.canChooseFiles = false
                        panel.prompt = "Run test"
                        panel.message = "Pick the folder with writing-test.json"
                        if panel.runModal() == .OK, let folder = panel.url {
                            Task { await state.runWritingTest(folder: folder) }
                        }
                    }
                    .buttonStyle(SecondaryButton())
                    .disabled(state.writingTestProgress != nil)
                }
                SettingRow(icon: "hi-mic", title: "Speech comparison",
                           sub: (SpeechCompare.blocker(state: state.speechChoice) ?? "\(SpeechCompare.samples.count) dictations recorded.")
                               + " Apple's confidence against how much Whisper disagreed, numbers only."
                               + (UserDefaults.standard.string(forKey: "speechCompareFolder") != nil
                                  ? " Kept up to date in the folder you saved it to." : " Save it once to the project's Backups folder; it then stays up to date there.")) {
                    HStack(spacing: 8) {
                        Button("Clear") { SpeechCompare.clear(); state.flash("Speech comparison cleared") }
                            .buttonStyle(SoftButton())
                        Button("Save") {
                            let panel = NSOpenPanel()
                            panel.canChooseDirectories = true
                            panel.canChooseFiles = false
                            panel.prompt = "Save here"
                            panel.message = "Pick the folder for speech-compare.json and speech-compare.txt"
                            if panel.runModal() == .OK, let folder = panel.url {
                                state.flash(SpeechCompare.export(to: folder) ? "Saved speech-compare.json and .txt" : "Couldn't save the speech comparison")
                            }
                        }
                        .buttonStyle(SecondaryButton())
                    }
                }
                SettingRow(icon: "hi-mic", title: "Make the next dictation fail", sub: state.failNextDictation ? "On. Dictate once to see Try again in the pill and in History" : "Tests Try again without switching the internet off") {
                    Button(state.failNextDictation ? "Cancel" : "Turn on") { state.failNextDictation.toggle() }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-message", title: "Ask the week question", sub: "Shows \"How was this week with Sayd?\" now, without waiting for a success moment") {
                    Button("Show") { state.feedback = .week(moment: "test") }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-thumb-up", title: "Ask with thumbs after the next paste", sub: "The pill asks \"Did this come out right?\" once") {
                    Button("Turn on") {
                        UserDefaults.standard.set(true, forKey: "feedback.thumbsNext")
                        state.flash("The next paste asks with thumbs")
                    }
                    .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-refresh", title: "Run setup again", sub: "Walk through access, your key, practice and styles") {
                    Button("Start") { setupDone = false }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-shield", title: "Send a test crash report", sub: "Checks that crash reports reach Sentry. Nothing crashes.") {
                    Button("Send") { CrashReports.sendTest() }
                        .buttonStyle(SecondaryButton())
                }
                SettingRow(icon: "hi-keyboard", title: "Shortcut", sub: tidy(state.hotkeyStatus, "Shortcut: ")) { EmptyView() }
                SettingRow(icon: "hi-wave", title: "Speech model", sub: tidy(state.speechStatus, "Speech model: "), divider: false) { EmptyView() }
            }
            SettingsGroup {
                SettingRow(icon: "hi-close", title: "Hide developer options",
                           sub: "Tap Version in Plan and account 7 times to bring them back", divider: false) {
                    Button("Hide") {
                        withAnimation(.snappy(duration: 0.25)) {
                            developerMode = false
                            pane = .account
                        }
                    }
                    .buttonStyle(SecondaryButton())
                }
            }
        }
    }

    // MARK: Plan and account

    private var account: some View {
        VStack(alignment: .leading, spacing: 20) {
            PlanAccountPane(state: state)
                // Opening Plan and account always shows the latest plan, words and admin status.
                .task { await accountState.refresh() }

            // Gifts (Yves, 9 Nov 2026): give a pass on the website, or open one with its code.
            SettingsGroup {
                SettingRow(icon: "hi-gift", title: "Give Pro as a gift", sub: "3 or 12 months for someone else, paid once. We email it, or you hand it over", divider: accountState.user != nil) {
                    Button("Give") { NSWorkspace.shared.open(Account.giftPage) }
                        .buttonStyle(SecondaryButton())
                }
                if accountState.user != nil {
                    SettingRow(icon: "hi-key", title: "Have a code?", sub: "A gift, or a free Pro code someone gave you. Pro starts straight away", divider: false) {
                        Button("Enter code") { state.enteringGiftCode = true }
                            .buttonStyle(SecondaryButton())
                    }
                }
            }

            // Help (Android build 22): feedback goes to the dashboard and Yves's email, with Rate Sayd once Sayd has
            // a public review page for the Mac (Feedback.reviewURL).
            SettingsGroup(title: "Help") {
                SettingRow(icon: "hi-message", title: "Send feedback", sub: "Tell us what to fix or add. Yves reads every message",
                           divider: Feedback.reviewURL != nil) {
                    Button("Write") {
                        if accountState.user != nil { state.openFeedback(.settings) }
                        else if let url = URL(string: "mailto:hello@getsayd.xyz?subject=Sayd%20feedback%20(\(AppInfo.version.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""))") {
                            NSWorkspace.shared.open(url)
                        }
                    }
                    .buttonStyle(SecondaryButton())
                }
                if Feedback.reviewURL != nil {
                    SettingRow(icon: "hi-star", title: "Rate Sayd", sub: "A public review helps other people find Sayd", divider: false) {
                        Button("Rate") { Feedback.openReview() }
                            .buttonStyle(SecondaryButton())
                    }
                }
            }

            SettingsGroup {
                SettingRow(icon: "hi-info", title: "Version", sub: "Sayd \(AppInfo.version). \(updates.statusLine)", divider: false) {
                    switch updates.now {
                    case .ready:
                        Button("Restart to update") { updates.restart() }.buttonStyle(PrimaryButton())
                    case .checking, .downloading, .notInstalled:
                        EmptyView()
                    default:
                        Button("Check for updates") { updates.check(manual: true) }.buttonStyle(SecondaryButton())
                    }
                }
                    .contentShape(Rectangle())
                    .onTapGesture(perform: tapVersion)
            }

            if accountState.user != nil {
                SettingsGroup {
                    SettingRow(icon: "hi-trash", title: "Delete account",
                               sub: "Removes your account and everything Sayd keeps about it", divider: false) {
                        Button(action: askToDeleteAccount) {
                            HStack(spacing: 6) {
                                if deletingAccount { Spinner() }
                                Text("Delete")
                            }
                        }
                        .buttonStyle(SecondaryButton())
                        .disabled(deletingAccount)
                    }
                }
            }

            // Credit
            HStack(spacing: 16) {
                Image("Wordmark").resizable().scaledToFit().frame(height: 22)
                Rectangle().fill(Palette.line).frame(width: 1, height: 36)
                VStack(alignment: .leading, spacing: 3) {
                    Text("Designed and built by Yves Kwameh").font(.geist(13, .semibold))
                    Text("Builder of Sayd").font(.geist(12)).foregroundStyle(Palette.muted)
                }
                Spacer()
                Button {
                    if let url = URL(string: "https://yveskwameh.com") { NSWorkspace.shared.open(url) }
                } label: {
                    HStack(spacing: 6) {
                        Text("yveskwameh.com")
                        HugeIcon("hi-arrow", size: 13).rotationEffect(.degrees(-45))
                    }
                }
                .buttonStyle(SecondaryButton())
                .tip("Opens Yves's website")
            }
            .padding(18)
            .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
            .hoverLift()
        }
    }
}

// MARK: Building blocks

enum AppInfo {
    static var version: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "1.0"
        let build = info?["CFBundleVersion"] as? String ?? "1"
        return "\(short) (\(build))"
    }
}

/// Finds an app's name from its bundle ID.
enum AppNames {
    static func name(for bundleID: String) -> String {
        if bundleID.hasPrefix("site:") {
            let domain = String(bundleID.dropFirst(5))
            return Sites.site(forHost: domain)?.name ?? domain
        }
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleID) {
            return FileManager.default.displayName(atPath: url.path).replacingOccurrences(of: ".app", with: "")
        }
        return bundleID
    }
}

/// A white card holding rows, with an optional label above it.
struct SettingsGroup<Content: View>: View {
    var title: String? = nil
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let title { SectionLabel(text: title).padding(.leading, 4) }
            VStack(spacing: 0) { content }
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
        }
    }
}

/// One settings row: icon, title, a line of help, and a control on the right.
struct SettingRow<Trailing: View>: View {
    var icon: String? = nil
    let title: String
    var sub: String? = nil
    var divider: Bool = true
    @ViewBuilder var trailing: Trailing

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                if let icon {
                    HugeIcon(icon, size: 16)
                        .foregroundStyle(Palette.ink)
                        .frame(width: 32, height: 32)
                        .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.geist(13, .semibold))
                    if let sub {
                        Text(sub)
                            .font(.geist(12))
                            .foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 12)
                trailing
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            if divider { Divider().overlay(Palette.line).padding(.leading, 16) }
        }
    }
}

struct SwitchToggle: View {
    @Binding var isOn: Bool
    var body: some View {
        SaydSwitch(isOn: $isOn)
    }
}

struct KeyCap: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.geist(12, .semibold))
            .padding(.horizontal, 7)
            .frame(minWidth: 26, minHeight: 26)
            .background(RoundedRectangle(cornerRadius: 7).fill(Palette.bg))
            .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(Palette.line))
    }
}

struct StatusTag: View {
    let text: String
    var body: some View {
        HStack(spacing: 5) {
            HugeIcon("hi-check", size: 13)
            Text(text).font(.geist(12, .semibold))
        }
        .foregroundStyle(Palette.accentText)
        .padding(.horizontal, 9)
        .frame(height: 26)
        .background(Capsule().fill(Palette.accentSoft))
    }
}

struct Radio: View {
    let on: Bool
    var body: some View {
        ZStack {
            Circle().strokeBorder(on ? Palette.accent : Palette.line, lineWidth: 2)
            if on { Circle().fill(Palette.accent).frame(width: 8, height: 8) }
        }
        .frame(width: 18, height: 18)
    }
}

extension View {
    /// A pickable card with a green border when chosen.
    func choiceCard(on: Bool) -> some View {
        self
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14).fill(on ? Palette.accentSoft.opacity(0.45) : Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(on ? Palette.accent : Palette.line, lineWidth: on ? 2 : 1))
            .contentShape(Rectangle())
    }
}

// MARK: AI pieces

/// Cloud AI for the Fast option: provider, model, your own key (kept in the Keychain) and a speed test.
struct CloudSettings: View {
    @ObservedObject var cloud: CloudAI
    @State private var keyInput = ""
    @State private var modelInput = ""

    var body: some View {
        SettingsGroup(title: "Cloud model") {
            SettingRow(icon: "hi-cloud", title: "Provider", sub: cloud.provider.note) {
                SaydDropdown(
                    label: cloud.provider.title,
                    options: CloudProvider.allCases.map { DropdownOption(id: $0.rawValue, title: $0.title, subtitle: cloud.hasKey($0) ? "Key saved" : nil) },
                    selected: cloud.provider.rawValue
                ) { id in
                    if let provider = CloudProvider(rawValue: id) { cloud.provider = provider }
                }
            }
            SettingRow(icon: "hi-ai", title: "Model", sub: "Leave empty for \(cloud.provider.defaultModel)") {
                HStack(spacing: 8) {
                    TextField("", text: $modelInput, prompt: Text(cloud.provider.defaultModel))
                        .saydField()
                        .frame(width: 210)
                    Button("Save") { cloud.setModel(modelInput, for: cloud.provider) }
                        .buttonStyle(SecondaryButton())
                }
            }
            SettingRow(icon: "hi-key", title: "Your API key",
                       sub: cloud.hasKey(cloud.provider) ? "Saved in your Mac's Keychain" : "Saved only in your Mac's Keychain, never in Sayd's files") {
                if cloud.hasKey(cloud.provider) {
                    Button("Remove key") { cloud.removeKey(for: cloud.provider) }
                        .buttonStyle(SecondaryButton())
                } else {
                    HStack(spacing: 8) {
                        SecureField("Paste your key", text: $keyInput)
                            .saydField()
                            .frame(width: 190)
                        Button("Save") {
                            cloud.saveKey(keyInput, for: cloud.provider)
                            keyInput = ""
                        }
                        .buttonStyle(SecondaryButton())
                        .disabled(keyInput.trimmingCharacters(in: .whitespaces).isEmpty)
                        Link("Get one", destination: cloud.provider.keyPage)
                            .font(.geist(12, .semibold))
                    }
                }
            }
            SettingRow(icon: "hi-flash", title: "Test speed",
                       sub: cloud.testResult.isEmpty ? "Sends one short test sentence" : cloud.testResult,
                       divider: false) {
                Button("Test") { Task { await cloud.test() } }
                    .buttonStyle(SecondaryButton())
                    .disabled(!cloud.hasKey(cloud.provider))
            }
        }
        .onAppear { modelInput = cloud.model(for: cloud.provider) }
        .onChange(of: cloud.provider) { _, newValue in
            modelInput = cloud.model(for: newValue)
            cloud.testResult = ""
            keyInput = ""
        }
    }
}

struct QwenSizePicker: View {
    @ObservedObject var qwen: QwenEngine
    var body: some View {
        SaydDropdown(
            label: qwen.size.title,
            options: QwenEngine.Size.allCases.map { DropdownOption(id: $0.rawValue, title: $0.title) },
            selected: qwen.size.rawValue
        ) { id in
            if let size = QwenEngine.Size(rawValue: id) { qwen.size = size }
        }
    }
}

/// Download, load and status for Qwen, the free model that runs on this Mac.
struct QwenStatusRow: View {
    @ObservedObject var state: AppState
    @ObservedObject var qwen: QwenEngine

    var body: some View {
        SettingRow(icon: "hi-download", title: "Writing model", sub: subtitle, divider: false) {
            switch qwen.status {
            case .downloading(let fraction):
                ProgressView(value: fraction).tint(Palette.accent).frame(width: 140)
            case .loading:
                ProgressView().controlSize(.small)
            case .ready:
                StatusTag(text: "Ready")
            case .failed:
                Button("Try again") { state.downloadQwen() }.buttonStyle(SecondaryButton())
            case .notDownloaded:
                Button(qwen.isDownloaded ? "Load now" : "Download") { state.downloadQwen() }
                    .buttonStyle(PrimaryButton())
            }
        }
    }

    private var subtitle: String {
        switch qwen.status {
        case .downloading(let fraction): return "Downloading, \(Int(fraction * 100))%"
        case .loading: return "Loading into memory"
        case .ready: return "Ready, works offline"
        case .failed(let message): return message
        case .notDownloaded:
            return qwen.isDownloaded ? "Downloaded, loads when you dictate" : "One download of \(qwen.downloadSize), then it works offline"
        }
    }
}


/// Shows the sound output in use right now and lets you say whether it's speakers or headphones.
/// Sayd guesses (AirPods count as headphones, a Bluetooth speaker as speakers), and your choice wins.
struct OutputKindRow: View {
    @State private var device: OutputDevice? = OutputDevice.current()
    @State private var kind: OutputDevice.Kind = .speakers
    private let tick = Timer.publish(every: 2, on: .main, in: .common).autoconnect()

    var body: some View {
        SettingRow(icon: "hi-volume", title: device?.name ?? "No sound output",
                   sub: "Playing through this now. Sayd treats it as \(kind == .speakers ? "speakers" : "headphones").",
                   divider: false) {
            if device != nil {
                Segmented(options: [(value: OutputDevice.Kind.speakers, label: "Speakers", icon: String?.none),
                                    (value: OutputDevice.Kind.headphones, label: "Headphones", icon: String?.none)],
                          selection: Binding(get: { kind }, set: { new in
                              kind = new
                              if let uid = device?.uid { OutputDevice.saveKind(new, for: uid) }
                          }))
                    .fixedSize()
            }
        }
        .onAppear(perform: refresh)
        .onReceive(tick) { _ in refresh() }
    }

    private func refresh() {
        let now = OutputDevice.current()
        if now?.uid != device?.uid || device == nil { device = now }
        if let now { kind = now.isSpeakers ? .speakers : .headphones }
    }
}
