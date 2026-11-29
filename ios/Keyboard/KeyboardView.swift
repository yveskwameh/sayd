import Observation
import SwiftUI
import UIKit

/// What the keyboard shows, kept in step with the app through the Bridge (App Group plus Darwin notifications).
@Observable
@MainActor
final class KeyboardModel {
    weak var controller: KeyboardViewController?
    var fullAccess = true
    var dark = false
    /// off, ready, listening, writing, added, problem
    var phase = "off"
    var live = ""
    var mode = "polish"
    var endsAt = Date()
    var startedAt = Date()
    var problem = ""
    var picking = false
    /// The digit row is showing instead of the punctuation row (the 123 key, or a field that asks for numbers).
    var numbers = false
    /// The field asks for numbers, so the digit row opens first; decimal fields also get the decimal key.
    var numberField = false
    var decimalField = false
    private var lastType: UIKeyboardType?
    /// What this keyboard typed last, for Undo.
    var lastInserted = ""
    var lastMode = "polish"
    private var request = ""
    private var handBack: Task<Void, Never>?

    init() {
        Bridge.observe(.state) { [weak self] in self?.refresh() }
        Bridge.observe(.live) { [weak self] in self?.live = Bridge.defaults.string(forKey: Bridge.Key.live) ?? "" }
    }

    var sessionOn: Bool { Bridge.sessionOn }
    var minutesLeft: Int { max(0, Int(ceil(endsAt.timeIntervalSinceNow / 60))) }

    func refresh() {
        let d = Bridge.defaults
        mode = d.string(forKey: Bridge.Key.mode) ?? "polish"
        endsAt = Date(timeIntervalSince1970: d.double(forKey: Bridge.Key.endsAt))
        startedAt = Date(timeIntervalSince1970: d.double(forKey: Bridge.Key.startedAt))
        problem = d.string(forKey: Bridge.Key.problem) ?? ""
        var newPhase = Bridge.sessionOn ? (d.string(forKey: Bridge.Key.phase) ?? "off") : "off"
        // "Added" belongs to the keyboard that typed the words. A keyboard opened later shows the ready state instead.
        if newPhase == "added", lastInserted.isEmpty, request.isEmpty { newPhase = "ready" }
        if newPhase == "added", phase != "added", !request.isEmpty, d.string(forKey: Bridge.Key.resultFor) == request {
            insert(d.string(forKey: Bridge.Key.resultText) ?? "", mode: d.string(forKey: Bridge.Key.resultMode) ?? mode)
        }
        if newPhase == "listening" && phase != "listening" { live = "" }
        animate(.smooth(250)) { phase = newPhase }
    }

    // MARK: Actions

    func micTapped() {
        guard fullAccess else { openSettings(); return }
        guard sessionOn else { controller?.openURL(URL(string: "sayd://session")!); return }
        cancelHandBack()
        request = UUID().uuidString
        Bridge.defaults.set(request, forKey: Bridge.Key.request)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Bridge.post(.start)
    }

    func done() { Bridge.post(.stop) }
    func cancel() { request = ""; Bridge.post(.cancel) }

    func pick(_ m: String) {
        Bridge.defaults.set(m, forKey: Bridge.Key.mode)
        animate(.springy()) { mode = m; picking = false }
    }

    /// Reads what the field asks for. Only a change of field type moves the row, so the 123 key's choice sticks while typing.
    func readField(_ type: UIKeyboardType?) {
        guard type != lastType else { return }
        lastType = type
        numberField = [.numberPad, .decimalPad, .phonePad, .asciiCapableNumberPad, .numbersAndPunctuation].contains(type)
        decimalField = type == .decimalPad || type == .numbersAndPunctuation
        numbers = numberField
    }
    var decimalSeparator: String { Locale.current.decimalSeparator ?? "." }
    func openSettings() { controller?.openURL(URL(string: "app-settings:")!) }

    private func insert(_ text: String, mode: String) {
        request = ""
        guard !text.isEmpty, let proxy = controller?.textDocumentProxy else { return }
        // A space before, when the text goes after a word.
        let before = proxy.documentContextBeforeInput ?? ""
        let spaced = (before.isEmpty || before.last?.isWhitespace == true) ? text : " " + text
        proxy.insertText(spaced)
        lastInserted = spaced
        lastMode = mode
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        // Hand people back to their own keyboard (and its autocorrect) a moment after the words land.
        handBack = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled, self?.phase == "added" else { return }
            self?.controller?.advanceToNextInputMode()
        }
    }

    func undo() {
        cancelHandBack()
        guard let proxy = controller?.textDocumentProxy else { return }
        for _ in 0..<lastInserted.count { proxy.deleteBackward() }
        lastInserted = ""
        animate(.smooth(250)) { phase = "ready" }
    }

    func cancelHandBack() { handBack?.cancel(); handBack = nil }

    func type(_ s: String) { cancelHandBack(); controller?.textDocumentProxy.insertText(s); UIDevice.current.playInputClick() }
    func deleteOne() { cancelHandBack(); controller?.textDocumentProxy.deleteBackward() }
    func nextKeyboard() { controller?.advanceToNextInputMode() }

    static func title(_ m: String) -> String {
        switch m { case "polish": "Polish"; case "structure": "Structure"; case "pidgin": "Pidgin"; default: "Instant" }
    }
}

struct KeyboardView: View {
    @Bindable var model: KeyboardModel
    var body: some View {
        let c = model.dark ? SaydColors.dark : SaydColors.light
        KeyboardBody(model: model).environment(\.c, c)
    }
}

private struct KeyboardBody: View {
    @Bindable var model: KeyboardModel
    @Environment(\.c) var c

    var body: some View {
        VStack(spacing: 8) {
            topRow
            pill
            punctuation
            bottomRow
        }
        .padding(.horizontal, 6).padding(.top, 8).padding(.bottom, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(c.isDark ? Color.hex(0x0E1711) : Color.hex(0xDDE6E0))
    }

    // MARK: Style and session

    private var topRow: some View {
        HStack {
            HStack(spacing: 6) {
                Text("Style").sayd(13, c.muted)
                KIcon("hi_styles", c.accentText, 13)
                Text(KeyboardModel.title(model.mode)).sayd(13, c.ink, .semibold)
                KIcon("hi_arrow_down", c.muted, 13).rotationEffect(.degrees(model.picking ? 180 : 0))
            }
            .padding(.horizontal, 10).frame(height: 30)
            .background(c.surface, in: Capsule())
            .contentShape(Capsule())
            .onTapGesture { animate(.springy()) { model.picking.toggle() } }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Style, \(KeyboardModel.title(model.mode))")
            .accessibilityAddTraits(.isButton)
            Spacer()
            HStack(spacing: 5) {
                Circle().fill(model.sessionOn ? c.accent : .clear).overlay(Circle().strokeBorder(model.sessionOn ? .clear : c.muted, lineWidth: 1))
                    .frame(width: 6, height: 6)
                Text(model.sessionOn ? "Session on · \(model.minutesLeft) min" : "Session off").sayd(12, c.muted)
            }
            .padding(.trailing, 4)
        }
        .frame(height: 30)
    }

    // MARK: The pill

    @ViewBuilder private var pill: some View {
        Group {
            if model.picking {
                HStack(spacing: 6) {
                    ForEach(["polish", "instant", "structure", "pidgin"], id: \.self) { m in
                        let on = m == model.mode
                        Text(KeyboardModel.title(m)).sayd(13.5, on ? c.onAccent : c.ink, on ? .semibold : .medium)
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(on ? c.accent : c.sunken, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .contentShape(Rectangle())
                            .onTapGesture { model.pick(m) }
                            .accessibilityLabel("Write in \(KeyboardModel.title(m))")
                    }
                }
                .padding(6)
                .background(c.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            } else if !model.fullAccess {
                card(title: "Allow Full Access", sub: "Lets this keyboard reach the Sayd app", button: "hi_settings") { model.openSettings() }
            } else {
                switch model.phase {
                case "listening": listening
                case "writing":
                    HStack(spacing: 10) {
                        ProgressView().tint(c.heroAccent)
                        Text("Writing in \(KeyboardModel.title(model.mode))").sayd(15, c.onHero, .medium)
                        Spacer()
                    }
                    .padding(.horizontal, 14).frame(height: 56)
                    .background(c.hero, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                case "added":
                    HStack(spacing: 10) {
                        KIcon("hi_tick", c.accentText, 18)
                        VStack(alignment: .leading, spacing: 1) {
                            let words = model.lastInserted.split(whereSeparator: \.isWhitespace).count
                            Text("Added in \(KeyboardModel.title(model.lastMode)) · \(words) \(words == 1 ? "word" : "words")").sayd(14, c.ink, .semibold)
                            Text("Back to your keyboard next").sayd(12, c.muted)
                        }
                        Spacer()
                        HStack(spacing: 5) {
                            KIcon("hi_undo", c.ink, 15)
                            Text("Undo").sayd(14, c.ink, .medium)
                        }
                        .padding(.horizontal, 12).frame(height: 34)
                        .background(c.sunken, in: Capsule())
                        .contentShape(Capsule())
                        .onTapGesture { model.undo() }
                        .accessibilityAddTraits(.isButton)
                    }
                    .padding(.leading, 14).padding(.trailing, 8).frame(height: 56)
                    .background(c.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                case "problem":
                    card(title: model.problem.isEmpty ? "That didn't go through" : model.problem, sub: "Tap the mic to try again", button: "hi_mic") { model.micTapped() }
                default:
                    if model.sessionOn {
                        HStack {
                            Text("Your words show here as you talk").sayd(15, c.muted)
                            Spacer()
                            micButton
                        }
                        .padding(.leading, 14).padding(.trailing, 6).frame(height: 56)
                        .background(c.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    } else {
                        card(title: "Start a session", sub: "Opens Sayd once, then talk in any app", button: "hi_mic") { model.micTapped() }
                    }
                }
            }
        }
        .frame(height: 56)
    }

    private var micButton: some View {
        KIcon("hi_mic", c.onAccent, 20).frame(width: 44, height: 44).background(c.accent, in: Circle())
            .contentShape(Circle())
            .onTapGesture { model.micTapped() }
            .accessibilityLabel("Talk to Sayd")
            .accessibilityAddTraits(.isButton)
    }

    private func card(title: String, sub: String, button: String, action: @escaping () -> Void) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).sayd(14, c.ink, .semibold).lineLimit(1)
                Text(sub).sayd(12, c.muted).lineLimit(1)
            }
            Spacer()
            KIcon(button, c.onAccent, 20).frame(width: 44, height: 44).background(c.accent, in: Circle())
        }
        .padding(.leading, 14).padding(.trailing, 6).frame(height: 56)
        .background(c.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .contentShape(Rectangle())
        .onTapGesture(perform: action)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }

    private var listening: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                LiveWords(text: model.live).frame(maxWidth: .infinity, alignment: model.live.isEmpty ? .leading : .trailing)
                TimelineView(.periodic(from: .now, by: 1)) { t in
                    let s = max(0, Int(t.date.timeIntervalSince(model.startedAt)))
                    Text(String(format: "Listening · %d:%02d", s / 60, s % 60)).sayd(11.5, c.onHeroMuted)
                }
            }
            KIcon("hi_cancel", c.onHero, 16).frame(width: 36, height: 36).background(.white.opacity(0.14), in: Circle())
                .contentShape(Circle()).onTapGesture { model.cancel() }
                .accessibilityLabel("Cancel").accessibilityAddTraits(.isButton)
            KIcon("hi_tick", c.onHeroAccent, 20).frame(width: 44, height: 44).background(c.heroAccent, in: Circle())
                .contentShape(Circle()).onTapGesture { model.done() }
                .accessibilityLabel("Done").accessibilityAddTraits(.isButton)
        }
        .padding(.leading, 14).padding(.trailing, 6).frame(height: 56)
        .background(c.hero, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    // MARK: Keys
    /// Dark mode keys are lifted with white so they stand out from the dark keyboard, like Apple's own keys.
    private var keyFill: Color { c.isDark ? .white.opacity(0.17) : c.surface }
    private var keyFillSoft: Color { c.isDark ? .white.opacity(0.09) : c.sunken }

    /// Punctuation, or the digits after the 123 key (and first in fields that ask for numbers).
    private var punctuation: some View {
        HStack(spacing: model.numbers ? 5 : 6) {
            ForEach(model.numbers ? ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"] : [".", ",", "?", "!", "'", "-", ":", "@"], id: \.self) { p in
                Key(label: p, fill: keyFill, ink: c.ink) { model.type(p) }
            }
        }
        .frame(height: 44)
    }

    private var bottomRow: some View {
        HStack(spacing: 6) {
            Key(label: model.numbers ? ".?!" : "123", fill: keyFillSoft, ink: c.ink) {
                animate(.smooth(180)) { model.numbers.toggle() }
            }
            .frame(width: 48)
            .accessibilityLabel(model.numbers ? "Punctuation" : "Numbers")
            Key(label: "ABC", fill: model.phase == "added" ? keyFill : keyFillSoft, ink: c.ink, outline: model.phase == "added" ? c.accent : nil) {
                model.nextKeyboard()
            }
            .frame(width: 48)
            .accessibilityLabel("Back to your keyboard")
            if model.numbers && model.decimalField {
                Key(label: model.decimalSeparator, fill: keyFill, ink: c.ink) { model.type(model.decimalSeparator) }
                    .frame(width: 44)
            }
            Key(label: "space", fill: keyFill, ink: c.ink) { model.type(" ") }
            Key(icon: "hi_backspace", fill: keyFillSoft, ink: c.ink, repeats: true) { model.deleteOne() }
                .frame(width: 48)
                .accessibilityLabel("Delete")
            Key(label: "return", fill: keyFillSoft, ink: c.ink) { model.type("\n") }
                .frame(width: 68)
        }
        .frame(height: 44)
    }
}

/// The live words: newest at the end, filler words struck through, cut at the front when the line is full.
private struct LiveWords: View {
    @Environment(\.c) var c
    let text: String
    private static let fillers: Set<String> = ["um", "uh", "erm", "er", "uhm", "umm", "hmm", "mm"]
    var body: some View {
        let words = text.split(separator: " ").suffix(14)
        var out = AttributedString("")
        for (i, w) in words.enumerated() {
            var part = AttributedString((i == 0 ? "" : " ") + w)
            if Self.fillers.contains(w.lowercased().trimmingCharacters(in: .punctuationCharacters)) {
                part.strikethroughStyle = .single
                part.foregroundColor = c.onHeroMuted
            } else {
                part.foregroundColor = c.onHero
            }
            out += part
        }
        return Text(text.isEmpty ? AttributedString("Talk now") : out)
            .font(.geist(15, .medium))
            .foregroundStyle(text.isEmpty ? c.onHeroMuted : c.onHero)
            .lineLimit(1).truncationMode(.head)
    }
}

private struct Key: View {
    var label: String? = nil
    var icon: String? = nil
    let fill: Color
    let ink: Color
    var outline: Color? = nil
    var repeats = false
    let action: () -> Void
    @State private var pressed = false
    @State private var repeater: Task<Void, Never>?

    var body: some View {
        ZStack {
            if let label { Text(label).sayd(label.count > 1 ? 15 : 19, ink, label.count > 1 ? .medium : .regular) }
            if let icon { KIcon(icon, ink, 20) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(pressed ? fill.opacity(0.6) : fill, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).strokeBorder(outline ?? .clear, lineWidth: 1.5))
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 0)
            .onChanged { _ in
                guard !pressed else { return }
                pressed = true
                action()
                if repeats {
                    repeater = Task {
                        try? await Task.sleep(for: .milliseconds(450))
                        while !Task.isCancelled { action(); try? await Task.sleep(for: .milliseconds(80)) }
                    }
                }
            }
            .onEnded { _ in pressed = false; repeater?.cancel(); repeater = nil })
        .accessibilityElement()
        .accessibilityLabel(label ?? "")
        .accessibilityAddTraits(.isButton)
    }
}

/// A Hugeicons image from the shared asset catalog, tinted.
private struct KIcon: View {
    let name: String, tint: Color, size: CGFloat
    init(_ name: String, _ tint: Color, _ size: CGFloat) { self.name = name; self.tint = tint; self.size = size }
    var body: some View {
        Image(name).renderingMode(.template).resizable().scaledToFit().frame(width: size, height: size).foregroundStyle(tint)
    }
}
