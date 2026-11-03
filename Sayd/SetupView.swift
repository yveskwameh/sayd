import SwiftUI
import AVFoundation

/// The first-run setup: ten short screens in four phases. Allow, set up, practice, make it yours.
struct SetupView: View {
    @ObservedObject var state: AppState
    let finish: () -> Void

    @State private var step: Step = .welcome
    @State private var keyTested = false
    @State private var rep1: PracticeResult?
    @State private var rep2: PracticeResult?
    @State private var apps: Set<String> = ["Slack", "AI chats", "Email"]
    @State private var newWord = ""
    @State private var axOpened = false

    enum Step: Int, CaseIterable {
        case welcome, mic, ax, key, engine, rep1, rep2, apps, words, done
    }

    private struct Phase {
        let label: String
        let steps: [Step]
    }

    private let phases = [
        Phase(label: "Allow", steps: [.mic, .ax]),
        Phase(label: "Set up", steps: [.key, .engine]),
        Phase(label: "Practice", steps: [.rep1, .rep2]),
        Phase(label: "Make it yours", steps: [.apps, .words, .done]),
    ]

    var body: some View {
        VStack(spacing: 0) {
            topBar
            Divider().overlay(Palette.line)
            SaydScroll {
                content
                    .frame(maxWidth: 680)
                    .padding(.vertical, 40)
                    .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
            Divider().overlay(Palette.line)
            footer
        }
        .background(Palette.bg)
        .foregroundStyle(Palette.ink)
        .font(.geist(13))
        .onAppear { enter(step) }
        .onDisappear { leaveSetup() }
        .onChange(of: step) { _, newStep in enter(newStep) }
        .onChange(of: state.micGranted) { _, granted in
            if granted && step == .mic { state.startMicTest() }
        }
        .onChange(of: state.accessibilityGranted) { _, granted in
            if granted && step == .ax {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { if step == .ax { step = .key } }
            }
        }
        .onChange(of: state.keyTestHits) { _, _ in keyTested = true }
        .onChange(of: state.practiceResult) { _, result in
            guard let result else { return }
            if step == .rep1 { rep1 = result }
            if step == .rep2 { rep2 = result }
        }
    }

    // MARK: Frame

    private var topBar: some View {
        HStack(spacing: 0) {
            // Room for the window's close, minimise and zoom buttons.
            Color.clear.frame(width: 84, height: 1)
            Image("Wordmark").resizable().scaledToFit().frame(height: 18)
            Spacer()
            HStack(spacing: 22) {
                ForEach(phases.indices, id: \.self) { i in
                    let phase = phases[i]
                    let active = phase.steps.contains(step)
                    let past = (phase.steps.last?.rawValue ?? 0) < step.rawValue
                    VStack(alignment: .leading, spacing: 6) {
                        Text(phase.label)
                            .font(.geist(12, .semibold))
                            .foregroundStyle(active ? Palette.ink : (past ? Palette.accentText : Palette.muted))
                        HStack(spacing: 4) {
                            ForEach(phase.steps, id: \.self) { s in
                                Capsule()
                                    .fill(s.rawValue <= step.rawValue ? Palette.accent : Palette.line)
                                    .frame(width: s == step ? 26 : 14, height: 4)
                            }
                        }
                    }
                }
            }
            Spacer()
            HStack(spacing: 8) {
                Text(timeLeft).font(.geist(12)).foregroundStyle(Palette.muted)
                Pill(icon: "hi-star", text: "\(xp) XP", iconColor: Palette.gold)
            }
            .frame(width: 200, alignment: .trailing)
        }
        .padding(.horizontal, 16)
        .frame(height: 52)
        .animation(.snappy(duration: 0.2), value: step)
    }

    private var timeLeft: String {
        let seconds = [90, 80, 65, 50, 40, 30, 20, 12, 6, 0][step.rawValue]
        return seconds > 0 ? "About \(seconds)s left" : "Done"
    }

    private var xp: Int {
        (state.micGranted ? 10 : 0) + (state.accessibilityGranted ? 10 : 0) + (keyTested ? 10 : 0)
            + (rep1 != nil ? 50 : 0) + (rep2 != nil ? 30 : 0) + (step == .done ? 20 : 0)
    }

    private var footer: some View {
        HStack(spacing: 10) {
            if step != .welcome {
                Button("Back") { step = Step(rawValue: step.rawValue - 1) ?? .welcome }
                    .buttonStyle(SecondaryButton())
            }
            Spacer()
            if canSkip {
                Button("Skip for now") { advance() }
                    .buttonStyle(.pointer)
                    .font(.geist(13, .semibold))
                    .foregroundStyle(Palette.muted)
                    .padding(.horizontal, 8)
            }
            Button(nextLabel) { next() }
                .buttonStyle(PrimaryButton(color: blocked ? Palette.sunken : Palette.ink, text: blocked ? Palette.muted : Palette.bg))
                .disabled(blocked)
                .keyboardShortcut(.defaultAction)
        }
        .padding(.horizontal, 28)
        .frame(height: 68)
    }

    private var blocked: Bool {
        switch step {
        case .mic: return !state.micGranted
        case .ax: return !state.accessibilityGranted
        case .key: return !keyTested
        case .rep1: return rep1 == nil
        case .rep2: return rep2 == nil
        default: return false
        }
    }

    private var canSkip: Bool {
        [Step.key, .rep1, .rep2, .apps, .words].contains(step)
    }

    private var nextLabel: String {
        switch step {
        case .welcome: return "Get started"
        case .rep1: return "Next practice"
        case .done: return "Start talking"
        default: return "Continue"
        }
    }

    private func next() {
        guard !blocked else { return }
        if step == .apps { applyApps() }
        if step == .done {
            leaveSetup()
            finish()
            return
        }
        advance()
    }

    private func advance() {
        if let following = Step(rawValue: step.rawValue + 1) { step = following }
    }

    /// Switches the test modes on and off as you move between screens.
    private func enter(_ s: Step) {
        if s == .mic && state.micGranted { state.startMicTest() } else { state.stopMicTest() }
        state.keyTesting = s == .key
        state.practicing = s == .rep1 || s == .rep2
        state.practiceStyle = (s == .rep2 && state.aiAvailable) ? .polish : nil
        state.practiceResult = nil
    }

    private func leaveSetup() {
        state.stopMicTest()
        state.keyTesting = false
        state.practicing = false
        state.practiceStyle = nil
        state.practiceResult = nil
    }

    @ViewBuilder
    private var content: some View {
        switch step {
        case .welcome: welcome
        case .mic: mic
        case .ax: accessibility
        case .key: key
        case .engine: engine
        case .rep1:
            practice(result: rep1, badge: "Practice 1 of 2", title: "Say a quick message",
                     hint: "Anything you would really send today.",
                     script: "Try: \"Hey, can we push the review to 3pm?\"",
                     win: "First dictation, +50 XP")
        case .rep2:
            practice(result: rep2, badge: "Practice 2 of 2", title: "Change your mind mid-sentence",
                     hint: state.aiAvailable ? "Say the wrong thing, then fix it. Sayd keeps the fix."
                                             : "Say the wrong thing, then fix it. Once an AI model is set up, Sayd keeps only the fix.",
                     script: "Try: \"Let's meet Tuesday, no, Wednesday at 10.\"",
                     win: "Self-correction unlocked, +30 XP")
        case .apps: appsStep
        case .words: words
        case .done: done
        }
    }

    // MARK: Screens

    private var welcome: some View {
        VStack(spacing: 30) {
            HStack(spacing: 0) {
                Text("Talk. ")
                Text("Sayd").foregroundStyle(Palette.accentText)
                Text(" writes it.")
            }
            .font(.serif(60))
            .tracking(-1.8)

            VStack(alignment: .leading, spacing: 14) {
                SectionLabel(text: "You say")
                DiffText(raw: "Um, so send it Friday, no wait, Monday, like first thing",
                         cleaned: "Send it Monday, first thing.")
                    .font(.geist(17))
                Divider().overlay(Palette.line)
                SectionLabel(text: "Sayd writes")
                Text("Send it Monday, first thing.").font(.geist(20, .medium))
            }
            .padding(24)
            .frame(maxWidth: 520, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))

            HStack(spacing: 8) {
                Pill(icon: "hi-flash", text: "About 90 seconds", iconColor: Palette.accentText)
                Pill(icon: "hi-shield", text: "Audio never saved", iconColor: Palette.accentText)
                Pill(icon: "hi-lock", text: "History stays on your Mac", iconColor: Palette.accentText)
            }
        }
    }

    private var micDenied: Bool {
        let status = AVCaptureDevice.authorizationStatus(for: .audio)
        return status == .denied || status == .restricted
    }

    private var mic: some View {
        let on = state.micGranted
        let denied = !on && micDenied
        return VStack(spacing: 22) {
            HugeIcon(on ? "hi-wave" : (denied ? "hi-lock" : "hi-mic"), size: 44)
                .foregroundStyle(on ? Palette.onAccent : (denied ? Palette.warnText : Palette.bg))
                .frame(width: 120, height: 120)
                .background(Circle().fill(on ? Palette.accent : (denied ? Palette.warnBg : Palette.ink)))
                .padding(14)
                .background(Circle().fill(on ? Palette.accentSoft : .clear))

            Text(on ? "Say hello. See the bars move?" : (denied ? "Sayd can't hear you yet" : "Sayd needs to hear you"))
                .font(.serif(40))
                .tracking(-1)
                .multilineTextAlignment(.center)

            if on {
                VStack(spacing: 10) {
                    MicTestBars(meter: state.meter)
                    Label { Text(state.activeMicrophoneName) } icon: { HugeIcon("hi-mic", size: 14) }
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                }
            } else if denied {
                VStack(spacing: 12) {
                    Text("macOS blocked the mic. Switch on Sayd in Privacy and Security, Microphone.")
                        .font(.geist(13))
                        .foregroundStyle(Palette.warnText)
                        .multilineTextAlignment(.center)
                    Button("Open Settings") { Permissions.openMicrophoneSettings() }
                        .buttonStyle(PrimaryButton())
                }
            } else {
                Button {
                    state.requestMicrophone()
                } label: {
                    HStack(spacing: 7) { HugeIcon("hi-mic", size: 16); Text("Allow microphone") }
                }
                .buttonStyle(PrimaryButton())
            }

            Text("Sayd only listens while you hold your key. Audio is never saved.")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
        }
    }

    private var accessibility: some View {
        let on = state.accessibilityGranted
        return VStack(spacing: 22) {
            Text(on ? "Sayd can paste for you" : "Let Sayd type where you type")
                .font(.serif(40))
                .tracking(-1)
            Text("Accessibility lets Sayd hear your talk key in any app and paste your words where your cursor is.")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 460)

            // A small picture of the macOS switch to look for.
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text("Privacy and Security").foregroundStyle(Palette.muted)
                    HugeIcon("hi-arrow", size: 12).foregroundStyle(Palette.muted)
                    Text("Accessibility").font(.geist(12, .semibold))
                }
                .font(.geist(12))
                .padding(14)
                Divider().overlay(Palette.line)
                HStack(spacing: 10) {
                    Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 24, height: 24)
                    Text("Sayd").font(.geist(13, .semibold))
                    Spacer()
                    if axOpened && !on {
                        Text("Switch this on").font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
                    }
                    Capsule()
                        .fill(on ? Palette.accent : Palette.line)
                        .frame(width: 34, height: 20)
                        .overlay(alignment: on ? .trailing : .leading) {
                            Circle().fill(.white).frame(width: 16, height: 16).padding(2)
                        }
                }
                .padding(14)
                .background(on ? Palette.accentSoft : (axOpened ? Palette.sunken : .clear))
            }
            .frame(width: 400)
            .background(RoundedRectangle(cornerRadius: 14).fill(Palette.surface))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))

            HStack(spacing: 8) {
                axStep(1, "Open Settings", done: axOpened || on)
                axStep(2, "Switch on Sayd", done: on)
                axStep(3, "Come back here", done: on)
            }

            if !on {
                Button {
                    axOpened = true
                    state.requestAccessibility()
                } label: {
                    HStack(spacing: 7) { HugeIcon("hi-settings", size: 16); Text("Open System Settings") }
                }
                .buttonStyle(PrimaryButton())
                if axOpened {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Waiting for the switch. Sayd moves on by itself.").font(.geist(12)).foregroundStyle(Palette.muted)
                    }
                }
            }
        }
    }

    private func axStep(_ number: Int, _ text: String, done: Bool) -> some View {
        HStack(spacing: 8) {
            Group {
                if done { HugeIcon("hi-check", size: 12) } else { Text("\(number)").font(.geist(11, .semibold)) }
            }
            .foregroundStyle(done ? Palette.onAccent : Palette.muted)
            .frame(width: 20, height: 20)
            .background(Circle().fill(done ? Palette.accent : Palette.sunken))
            Text(text).font(.geist(12, .semibold)).foregroundStyle(done ? Palette.accentText : Palette.ink)
        }
        .padding(.horizontal, 12)
        .frame(height: 34)
        .background(Capsule().fill(done ? Palette.accentSoft : Palette.surface))
        .overlay(Capsule().strokeBorder(Palette.line))
    }

    private var key: some View {
        VStack(spacing: 24) {
            Text("Pick your talk key").font(.serif(40)).tracking(-1)

            Text(state.pushKey.short)
                .font(.geist(40, .semibold))
                .padding(.horizontal, 28)
                .frame(minWidth: 140, minHeight: 96)
                .background(RoundedRectangle(cornerRadius: 18).fill(keyTested ? Palette.accentSoft : Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(keyTested ? Palette.accent : Palette.line, lineWidth: 2))
                .shadow(color: .black.opacity(0.08), radius: 0, y: 4)

            HStack(spacing: 8) {
                ForEach([PushKey.fn, .rightOption, .rightCommand, .rightControl, .leftOption]) { option in
                    let on = state.pushKey == option
                    Button {
                        state.pushKey = option
                        keyTested = false
                    } label: {
                        Text(option.short)
                            .font(.geist(13, .semibold))
                            .foregroundStyle(on ? Palette.accentText : Palette.ink)
                            .padding(.horizontal, 14)
                            .frame(height: 34)
                            .background(Capsule().fill(on ? Palette.accentSoft : Palette.surface))
                            .overlay(Capsule().strokeBorder(on ? Palette.accent : Palette.line))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.pointer)
                }
            }

            HStack(spacing: 10) {
                howTo("hi-keyboard", "Hold to talk")
                howTo("hi-copy", "Let go to paste")
                howTo("hi-lock", "Tap twice for hands-free")
            }

            HStack(spacing: 8) {
                HugeIcon(keyTested ? "hi-check" : "hi-keyboard", size: 16)
                Text(keyTested ? "Works. Nice." : "Press \(state.pushKey.short) now to test")
                    .font(.geist(13, .semibold))
            }
            .foregroundStyle(keyTested ? Palette.accentText : Palette.ink)
            .padding(.horizontal, 18)
            .frame(height: 42)
            .background(Capsule().fill(keyTested ? Palette.accentSoft : Palette.sunken))

            if state.pushKey == .fn {
                Text("Using fn: in System Settings, Keyboard, set \"Press fn key to\" to \"Do Nothing\", so macOS doesn't open its own dictation.")
                    .font(.geist(12))
                    .foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 460)
            }
        }
    }

    private func howTo(_ icon: String, _ text: String) -> some View {
        HStack(spacing: 8) {
            HugeIcon(icon, size: 15).foregroundStyle(Palette.accentText)
            Text(text).font(.geist(12, .semibold))
        }
        .padding(.horizontal, 14)
        .frame(height: 36)
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
    }

    private var engine: some View {
        VStack(spacing: 22) {
            Text("Fast or fully private?").font(.serif(40)).tracking(-1)
            HStack(alignment: .top, spacing: 14) {
                engineCard(cloud: true, name: "Fast", icon: "hi-cloud", facts: [
                    ("hi-flash", "Polished in about a second"),
                    ("hi-key", "Uses your own API key for now"),
                    ("hi-check", "Nothing to download"),
                ])
                engineCard(cloud: false, name: "Private", icon: "hi-laptop", facts: state.appleAIAvailable ? [
                    ("hi-lock", "Never leaves this Mac"),
                    ("hi-wifioff", "Works with no internet"),
                    ("hi-check", "Uses Apple AI, nothing to download"),
                ] : [
                    ("hi-lock", "Never leaves this Mac"),
                    ("hi-wifioff", "Works with no internet"),
                    ("hi-download", "\(state.qwen.downloadSize) download, a few seconds a polish"),
                ])
            }
            if state.cloud.enabled && !state.cloud.hasKey(state.cloud.provider) {
                Text("Add your key in Settings, AI and privacy. Until then Sayd writes with Instant.")
                    .font(.geist(12))
                    .foregroundStyle(Palette.warnText)
            }
            if !state.cloud.enabled && !state.appleAIAvailable {
                SettingsGroup { QwenStatusRow(state: state, qwen: state.qwen) }
                    .frame(maxWidth: 520)
            }
            Text("Change it any time in Settings.").font(.geist(12)).foregroundStyle(Palette.muted)
        }
    }

    private func engineCard(cloud: Bool, name: String, icon: String, facts: [(String, String)]) -> some View {
        let on = state.cloud.enabled == cloud
        return Button { state.cloud.enabled = cloud } label: {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    HugeIcon(icon, size: 20)
                        .foregroundStyle(on ? Palette.accentText : Palette.ink)
                        .frame(width: 42, height: 42)
                        .background(RoundedRectangle(cornerRadius: 12).fill(on ? Palette.accentSoft : Palette.sunken))
                    Spacer()
                    if on { HugeIcon("hi-check", size: 18).foregroundStyle(Palette.accentText) }
                }
                Text(name).font(.serif(28))
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(facts.indices, id: \.self) { i in
                        HStack(spacing: 8) {
                            HugeIcon(facts[i].0, size: 14).foregroundStyle(Palette.muted)
                            Text(facts[i].1).font(.geist(12))
                        }
                    }
                }
            }
            .padding(8)
            .choiceCard(on: on)
        }
        .buttonStyle(.pointer)
    }

    private func practice(result: PracticeResult?, badge: String, title: String, hint: String, script: String, win: String) -> some View {
        let listening = state.phase == .listening
        let working = state.phase == .transcribing || state.phase == .polishing
        return VStack(spacing: 18) {
            Pill(icon: "hi-mic", text: badge, iconColor: Palette.accentText, background: Palette.accentSoft, foreground: Palette.accentText)
            Text(title).font(.serif(40)).tracking(-1)
            Text(hint).font(.geist(13)).foregroundStyle(Palette.muted)

            VStack(alignment: .leading, spacing: 14) {
                Text(script).font(.geist(13, .medium)).foregroundStyle(Palette.muted)
                Divider().overlay(Palette.line)
                if let result {
                    Text(result.text).font(.geist(18, .medium)).textSelection(.enabled)
                    VStack(alignment: .leading, spacing: 4) {
                        SectionLabel(text: "You said")
                        DiffText(raw: result.raw, cleaned: result.text).font(.geist(13))
                    }
                } else {
                    Text(listening ? "Listening…" : (working ? "Writing…" : "Your words show up here."))
                        .font(.geist(18))
                        .foregroundStyle(Palette.muted)
                }
            }
            .padding(20)
            .frame(maxWidth: 560, minHeight: 150, alignment: .topLeading)
            .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))

            HStack(spacing: 14) {
                Button { state.toggleDictation() } label: {
                    HugeIcon(listening ? "hi-pause" : "hi-mic", size: 22)
                        .foregroundStyle(Palette.bg)
                        .frame(width: 56, height: 56)
                        .background(Circle().fill(listening ? Palette.record : Palette.ink))
                        .contentShape(Circle())
                }
                .buttonStyle(.pointer)
                .disabled(working)
                HStack(spacing: 0) {
                    Text("Hold ")
                    Text(state.pushKey.short).font(.geist(13, .semibold)).foregroundStyle(Palette.accentText)
                    Text(listening ? " or click again to finish" : " or click the mic")
                }
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
            }

            if result != nil {
                Pill(icon: "hi-star", text: win, iconColor: Palette.gold)
            }
            if !state.speechReady {
                Text("The speech model is still downloading. Give it a minute, or skip for now.")
                    .font(.geist(12))
                    .foregroundStyle(Palette.warnText)
            }
        }
    }

    // MARK: Make it yours

    private struct AppGroup {
        let name: String
        let bundleIDs: [String]
        let style: WritingMode
    }

    private let appGroups = [
        AppGroup(name: "Slack", bundleIDs: ["com.tinyspeck.slackmacgap"], style: .instant),
        AppGroup(name: "Email", bundleIDs: ["com.apple.mail"], style: .polish),
        AppGroup(name: "AI chats", bundleIDs: ["com.anthropic.claudefordesktop", "com.openai.chat"], style: .structure),
        AppGroup(name: "Notes", bundleIDs: ["com.apple.Notes"], style: .structure),
        AppGroup(name: "Code", bundleIDs: ["com.todesktop.230313mzl4w4u92", "com.microsoft.VSCode", "com.apple.dt.Xcode"], style: .instant),
        AppGroup(name: "Pidgin to English", bundleIDs: [], style: .pidgin),
    ]

    private var appsStep: some View {
        VStack(spacing: 22) {
            Text("Where do you write most?").font(.serif(40)).tracking(-1)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 3), spacing: 12) {
                ForEach(appGroups, id: \.name) { group in
                    let on = apps.contains(group.name)
                    Button {
                        if on { apps.remove(group.name) } else { apps.insert(group.name) }
                    } label: {
                        VStack(alignment: .leading, spacing: 12) {
                            HStack {
                                if let first = group.bundleIDs.first {
                                    AppIconView(bundleID: first, name: group.name, size: 34)
                                } else {
                                    HugeIcon("hi-translate", size: 18)
                                        .foregroundStyle(on ? Palette.accentText : Palette.ink)
                                        .frame(width: 34, height: 34)
                                        .background(RoundedRectangle(cornerRadius: 9).fill(on ? Palette.accentSoft : Palette.sunken))
                                }
                                Spacer()
                                if on { HugeIcon("hi-check", size: 16).foregroundStyle(Palette.accentText) }
                            }
                            Text(group.name).font(.geist(14, .semibold))
                            HStack(spacing: 5) {
                                HugeIcon(group.style.icon, size: 13)
                                Text(group.bundleIDs.isEmpty ? "Default style" : group.style.shortTitle).font(.geist(12))
                            }
                            .foregroundStyle(on ? Palette.accentText : Palette.muted)
                        }
                        .padding(6)
                        .choiceCard(on: on)
                    }
                    .buttonStyle(.pointer)
                }
            }
            Text("Each app gets the style that fits it. You can change any of them in Settings, Writing styles.")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
        }
    }

    private func applyApps() {
        for group in appGroups where apps.contains(group.name) {
            if group.bundleIDs.isEmpty {
                state.writingMode = group.style
            }
            for id in group.bundleIDs where state.appStyles[id] == nil {
                state.appStyles[id] = group.style
            }
        }
    }

    private var words: some View {
        VStack(spacing: 22) {
            Text("Names Sayd should know").font(.serif(40)).tracking(-1)
            Text("Your name, your company, people you message.").font(.geist(13)).foregroundStyle(Palette.muted)
            HStack(spacing: 8) {
                HStack(spacing: 8) {
                    HugeIcon("hi-dictionary", size: 16).foregroundStyle(Palette.muted)
                    TextField("Type a name or word", text: $newWord)
                        .textFieldStyle(.plain)
                        .font(.geist(14))
                        .onSubmit(addWord)
                }
                .padding(.horizontal, 14)
                .frame(height: 42)
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
                Button("Add", action: addWord)
                    .buttonStyle(PrimaryButton())
                    .disabled(newWord.trimmingCharacters(in: .whitespaces).isEmpty)
            }
            .frame(maxWidth: 460)

            if !state.dictionary.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: 8)], spacing: 8) {
                    ForEach(state.dictionary) { entry in
                        HStack(spacing: 6) {
                            Text(entry.word).font(.geist(13, .semibold)).lineLimit(1)
                            Spacer(minLength: 0)
                            Button { state.removeWord(entry) } label: {
                                HugeIcon("hi-close", size: 12).foregroundStyle(Palette.muted)
                            }
                            .buttonStyle(.pointer)
                        }
                        .padding(.horizontal, 12)
                        .frame(height: 34)
                        .background(Capsule().fill(Palette.accentSoft))
                    }
                }
                .frame(maxWidth: 560)
            }
            Text("You can add more any time in Dictionary.").font(.geist(12)).foregroundStyle(Palette.muted)
        }
    }

    private func addWord() {
        let word = newWord.trimmingCharacters(in: .whitespaces)
        guard !word.isEmpty else { return }
        state.addWord(word, heardAs: "")
        newWord = ""
    }

    private var done: some View {
        VStack(spacing: 22) {
            HugeIcon("hi-check", size: 40)
                .foregroundStyle(Palette.onAccent)
                .frame(width: 96, height: 96)
                .background(Circle().fill(Palette.accent))
                .padding(12)
                .background(Circle().fill(Palette.accentSoft))
            Text("You're set").font(.serif(48)).tracking(-1.2)
            HStack(spacing: 12) {
                goalCard(500, "Easy", "hi-target")
                goalCard(1500, "Steady", "hi-fire")
                goalCard(3000, "All in", "hi-trophy")
            }
            .frame(maxWidth: 520)
            Text("Words a day. Hit it to grow your streak.").font(.geist(12)).foregroundStyle(Palette.muted)
            HStack(spacing: 12) {
                tip(logo: true, "Sayd lives in your menu bar")
                tip(logo: false, "The pill shows when it listens")
            }
        }
    }

    private func goalCard(_ words: Int, _ label: String, _ icon: String) -> some View {
        let on = state.dailyGoal == words
        return Button { state.dailyGoal = words } label: {
            VStack(spacing: 6) {
                HugeIcon(icon, size: 20).foregroundStyle(on ? Palette.fire : Palette.muted)
                Text(words.formatted()).font(.serif(28))
                Text(label).font(.geist(12)).foregroundStyle(Palette.muted)
            }
            .padding(.vertical, 6)
            .choiceCard(on: on)
        }
        .buttonStyle(.pointer)
    }

    private func tip(logo: Bool, _ text: String) -> some View {
        HStack(spacing: 10) {
            if logo {
                Image(nsImage: SaydApp.menuBarLogo).resizable().scaledToFit().frame(height: 14).foregroundStyle(Palette.ink)
            } else {
                HugeIcon("hi-wave", size: 16).foregroundStyle(Palette.accentText)
            }
            Text(text).font(.geist(12, .semibold))
        }
        .padding(.horizontal, 14)
        .frame(height: 40)
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
    }
}

/// Live bars for the mic test in setup.
struct MicTestBars: View {
    @ObservedObject var meter: LevelMeter

    var body: some View {
        HStack(alignment: .center, spacing: 4) {
            ForEach(Array(meter.levels.enumerated()), id: \.offset) { _, level in
                Capsule()
                    .fill(level > 0.05 ? Palette.accent : Palette.line)
                    .frame(width: 6, height: 6 + 44 * level)
            }
        }
        .frame(height: 52)
        .animation(.easeOut(duration: 0.08), value: meter.levels)
    }
}
