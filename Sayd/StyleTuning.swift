import SwiftUI

/// Your own settings for one AI writing style: tone, length, lists, emoji, a sign-off and your own instructions.
/// Saved per style on this Mac, and added to what the AI is told for every dictation in that style.
struct StyleTuning: Codable, Equatable {
    enum Tone: Int, Codable, CaseIterable, Hashable {
        case friendly, balanced, formal
        var title: String { ["Friendly", "Balanced", "Formal"][rawValue] }
    }

    enum Length: Int, Codable, CaseIterable, Hashable {
        case asSaid, tighter, shortest
        var title: String { ["As said", "Tighter", "Shortest"][rawValue] }
    }

    var tone: Tone = .balanced
    var length: Length = .asSaid
    var lists = false
    var emoji = false
    var signOff = ""
    var extra = ""

    static func standard(for mode: WritingMode) -> StyleTuning {
        StyleTuning(lists: mode == .structure)
    }

    static func load(_ mode: WritingMode) -> StyleTuning {
        guard let data = UserDefaults.standard.data(forKey: "styleTuning.\(mode.rawValue)"),
              let saved = try? JSONDecoder().decode(StyleTuning.self, from: data) else { return standard(for: mode) }
        return saved
    }

    func save(_ mode: WritingMode) {
        UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: "styleTuning.\(mode.rawValue)")
    }

    /// Extra lines for the AI, added right before your text.
    func promptNote(for mode: WritingMode) -> String {
        var lines: [String] = []
        switch tone {
        case .friendly: lines.append("Tone: warm and relaxed, like a message to a friend. Contractions are fine.")
        case .formal: lines.append("Tone: professional and formal, like a careful work email. No slang.")
        case .balanced: break
        }
        switch length {
        case .tighter: lines.append("Make it tighter: cut repetition and padding, but keep every point and request.")
        case .shortest: lines.append("Make it as short as possible while keeping every point and request.")
        case .asSaid: break
        }
        if lists && mode != .structure {
            lines.append("When the speaker lists three or more things, write them as a list, one per line, starting with \"- \".")
        }
        if !lists && mode == .structure {
            lines.append("Do not use lists. Use short paragraphs only.")
        }
        lines.append(emoji ? "You may add one emoji where it fits naturally." : "Do not add emoji.")
        let own = extra.trimmingCharacters(in: .whitespacesAndNewlines)
        if !own.isEmpty { lines.append("The user's own instructions for this style: \(own)") }
        return "\n" + lines.joined(separator: "\n")
    }

    /// Adds your sign-off at the end, unless it's already there.
    func finish(_ text: String) -> String {
        let sign = signOff.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !sign.isEmpty else { return text }
        let flatText = text.replacingOccurrences(of: "\n", with: " ").lowercased()
        let flatSign = sign.replacingOccurrences(of: "\n", with: " ").lowercased()
        if flatText.hasSuffix(flatSign) { return text }
        return text + "\n\n" + sign
    }

    /// Tighter, shorter or formal results change more words, so the safety check gives them more room.
    var changesALot: Bool {
        length != .asSaid || tone == .formal || !extra.trimmingCharacters(in: .whitespaces).isEmpty
    }
}

/// The style editor in Settings, Writing styles: pick a style, tune it, and try it on a real sentence.
struct StyleEditor: View {
    @ObservedObject var state: AppState
    @State private var editing: WritingMode = .polish
    @State private var tuning = StyleTuning.load(.polish)
    @State private var sample = "Um, hi Ada thanks for sending this over, I had a look and like it works for me, can we move the call to Wednesday, no, Thursday at 3"
    @State private var result: String?
    @State private var trying = false
    @State private var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            SettingsGroup(title: "Tune each style") {
                VStack(alignment: .leading, spacing: 10) {
                    Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) },
                              selection: $editing)
                        .fixedSize()
                    Text(editing == .instant
                         ? "Instant doesn't use AI. It cleans up on your Mac in a split second."
                         : "These settings change how \(editing.title) writes, in every app that uses it.")
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            if editing == .instant {
                SettingsGroup(title: "Instant cleanup") {
                    SettingRow(title: "Remove filler words", sub: "The fillers you say while thinking") {
                        SwitchToggle(isOn: $state.cleanup.removeFillers)
                    }
                    SettingRow(title: "Remove repeated words", sub: "\"the the\" becomes \"the\"") {
                        SwitchToggle(isOn: $state.cleanup.removeRepeats)
                    }
                    SettingRow(title: "Spoken punctuation", sub: "Say \"comma\", \"full stop\" or \"new line\"") {
                        SwitchToggle(isOn: $state.cleanup.spokenPunctuation)
                    }
                    SettingRow(title: "\"Scratch that\"", sub: "Deletes the last sentence you said", divider: false) {
                        SwitchToggle(isOn: $state.cleanup.scratchThat)
                    }
                }
                .transition(.opacity.combined(with: .offset(y: 8)))
            } else {
                tuner.transition(.opacity.combined(with: .offset(y: 8)))
                tryIt.transition(.opacity.combined(with: .offset(y: 8)))
            }
        }
        .animation(.spring(duration: 0.35, bounce: 0.2), value: editing)
        .onChange(of: editing) { _, mode in
            tuning = StyleTuning.load(mode)
            result = nil
            failed = false
        }
        .onChange(of: tuning) { _, new in
            new.save(editing)
        }
    }

    private var tuner: some View {
        SettingsGroup(title: "\(editing.title) settings") {
            SettingRow(icon: "hi-text", title: "Tone", sub: "How it sounds") {
                Segmented(options: StyleTuning.Tone.allCases.map { (value: $0, label: $0.title, icon: String?.none) }, selection: $tuning.tone)
                    .fixedSize()
            }
            SettingRow(icon: "hi-sliders", title: "Length", sub: "Keep it as you said it, or trim it") {
                Segmented(options: StyleTuning.Length.allCases.map { (value: $0, label: $0.title, icon: String?.none) }, selection: $tuning.length)
                    .fixedSize()
            }
            SettingRow(icon: "hi-note", title: "Make lists when I list things", sub: "Three or more items become a list") {
                SwitchToggle(isOn: $tuning.lists)
            }
            SettingRow(icon: "hi-star", title: "Allow emoji", sub: "At most one, where it fits") {
                SwitchToggle(isOn: $tuning.emoji)
            }
            SettingRow(icon: "hi-mail", title: "Sign-off", sub: "Added at the end of every dictation in this style") {
                TextField("", text: $tuning.signOff, prompt: Text("Best, Yves"))
                    .saydField()
                    .frame(width: 200)
            }
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    HugeIcon("hi-brush", size: 16)
                        .frame(width: 32, height: 32)
                        .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Your own instructions").font(.geist(13, .semibold))
                        Text("Anything else, in your words. For example: use British spelling, never say \"just\".")
                            .font(.geist(12))
                            .foregroundStyle(Palette.muted)
                    }
                }
                TextField("", text: $tuning.extra, prompt: Text("Write the way you would brief a colleague"), axis: .vertical)
                    .lineLimit(3...6)
                    .textFieldStyle(.plain)
                    .font(.geist(13))
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                HStack {
                    Spacer()
                    Button("Reset \(editing.shortTitle)") {
                        withAnimation(.spring(duration: 0.3)) { tuning = StyleTuning.standard(for: editing) }
                        state.flash("\(editing.title) is back to its defaults")
                    }
                    .buttonStyle(SecondaryButton())
                    .disabled(tuning == StyleTuning.standard(for: editing))
                }
            }
            .padding(16)
        }
    }

    private var tryIt: some View {
        SettingsGroup(title: "Try it") {
            VStack(alignment: .leading, spacing: 12) {
                Text("Type or paste something the way you'd say it, then see what \(editing.title) writes with your settings.")
                    .font(.geist(12))
                    .foregroundStyle(Palette.muted)
                TextField("", text: $sample, axis: .vertical)
                    .lineLimit(2...5)
                    .textFieldStyle(.plain)
                    .font(.geist(13))
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                HStack {
                    Button {
                        run()
                    } label: {
                        HStack(spacing: 7) {
                            if trying { ProgressView().controlSize(.small).tint(Palette.onAccent) } else { HugeIcon("hi-sparkles", size: 15) }
                            Text(trying ? "Writing…" : "Try it")
                        }
                    }
                    .buttonStyle(PrimaryButton())
                    .disabled(trying || sample.trimmingCharacters(in: .whitespaces).isEmpty)
                    Spacer()
                    if !state.aiAvailable {
                        Text("Set up an AI model in AI and privacy first.").font(.geist(12)).foregroundStyle(Palette.warnText)
                    }
                }
                if let result {
                    VStack(alignment: .leading, spacing: 6) {
                        SectionLabel(text: "\(editing.title) writes")
                        Text(result)
                            .font(.geist(15))
                            .lineSpacing(4)
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(14)
                            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft.opacity(0.5)))
                    }
                    .transition(.opacity.combined(with: .offset(y: 8)))
                } else if failed {
                    Text("That didn't work. Check your AI model in AI and privacy, then try again.")
                        .font(.geist(12))
                        .foregroundStyle(Palette.warnText)
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .animation(.spring(duration: 0.35, bounce: 0.2), value: result)
    }

    private func run() {
        trying = true
        failed = false
        let mode = editing
        let text = sample
        Task {
            let output = await state.tryStyle(mode, on: text)
            trying = false
            if let output {
                result = output
            } else {
                result = nil
                failed = true
            }
        }
    }
}
