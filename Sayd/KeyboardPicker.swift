import AppKit
import Carbon.HIToolbox
import SwiftUI

/// A drawn Mac keyboard for choosing the talk key.
///
/// The talk key is lit green and named in words, so nobody has to know what ⌥ or ⌘ mean.
/// "Record a new one" listens for any key or combination. While you hold a modifier, keys that are
/// already taken with it (by macOS, another app, Sayd itself, or because they'd type) get a red dot.
/// When you let go, Sayd says whether it's free before you save it.
struct KeyboardPicker: View {
    @ObservedObject var state: AppState
    /// Set to true the first time the talk key is pressed, or when a new one is saved.
    var tested: Binding<Bool>? = nil
    /// Width of one normal key.
    var unit: CGFloat = 36

    @StateObject private var rec = KeyRecorder()
    @State private var monitor: Any?
    private let gap: CGFloat = 5

    var body: some View {
        VStack(spacing: 16) {
            keyboard
            footer
                .animation(.snappy(duration: 0.25), value: rec.phase)
        }
        .onAppear(perform: listen)
        .onDisappear(perform: stopListening)
        .onChange(of: state.talkKeyDown) { _, down in
            if down { tested?.wrappedValue = true }
        }
        // While recording, Sayd keeps every key to itself, so stop the moment you switch to another app.
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didResignActiveNotification)) { _ in
            if rec.phase == .recording { rec.cancel(state: state) }
        }
    }

    // MARK: Keyboard

    private var keyboard: some View {
        VStack(spacing: gap) {
            ForEach(Array(KeyNames.layout.enumerated()), id: \.offset) { index, row in
                HStack(spacing: gap) {
                    ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
                        keyCell(cell, short: index == 0)
                    }
                }
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 18).fill(Palette.sunken))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
    }

    /// Keys are sized so every row ends at the same place: a key u units wide also spans the gaps it covers.
    private func width(_ u: CGFloat) -> CGFloat { u * unit + (u - 1) * gap }

    private enum Look { case plain, chosen, held, good, bad }

    private func look(_ code: Int) -> Look {
        switch rec.phase {
        case .idle:
            if rec.held.contains(code) || (state.talkKeyDown && state.pushKey.allCodes.contains(code)) { return .held }
            return state.pushKey.allCodes.contains(code) ? .chosen : .plain
        case .recording:
            return rec.held.contains(code) ? .held : .plain
        case .result(let candidate, let verdict):
            guard candidate.allCodes.contains(code) else { return .plain }
            return verdict.isFree ? .good : .bad
        }
    }

    @ViewBuilder
    private func keyCell(_ cell: KeyNames.Cell, short: Bool) -> some View {
        let h = short ? (unit * 0.62).rounded() : unit
        if cell.code == KeyNames.arrowsCode {
            arrows(width: width(cell.units), height: h)
        } else {
            let code = cell.code
            let l = code.map(look) ?? .plain
            let down = l == .held || l == .good || l == .bad
            let fill: Color = switch l {
            case .chosen: Palette.accent
            case .held, .good: Palette.accentSoft
            case .bad: Palette.warnBg
            case .plain: Palette.surface
            }
            let edge: Color = switch l {
            case .held, .good: Palette.accent
            case .bad: Palette.warnText
            default: Palette.line
            }
            let ink: Color = switch l {
            case .chosen: Palette.onAccent
            case .held, .good: Palette.accentText
            case .bad: Palette.warnText
            case .plain: cell.word.isEmpty ? Palette.ink : Palette.muted
            }
            let alignment: Alignment = cell.word.isEmpty ? .center : (cell.right ? .bottomTrailing : .bottomLeading)
            Button {
                if let code { rec.tryKey(code, state: state) }
            } label: {
                VStack(alignment: cell.right ? .trailing : .leading, spacing: 1) {
                    if !cell.glyph.isEmpty {
                        Text(cell.glyph).font(.geist(cell.word.isEmpty ? unit * 0.34 : unit * 0.3, .semibold))
                            .foregroundStyle(l == .plain ? Palette.ink : ink)
                    }
                    if !cell.word.isEmpty {
                        if !cell.glyph.isEmpty { Spacer(minLength: 0) }
                        Text(cell.word).font(.geist(max(8, unit * 0.22), .medium))
                            .lineLimit(1).minimumScaleFactor(0.6)
                    }
                }
                .foregroundStyle(ink)
                .padding(.horizontal, cell.word.isEmpty ? 2 : 5)
                .padding(.vertical, short ? 2 : 5)
                .frame(width: width(cell.units), height: h, alignment: alignment)
                .background(RoundedRectangle(cornerRadius: 7).fill(fill))
                .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(edge, lineWidth: down ? 1.5 : 1))
                .overlay(alignment: .topTrailing) {
                    if let code, rec.taken.contains(code) {
                        Circle().fill(Palette.warnText).frame(width: 6, height: 6).padding(4)
                            .transition(.scale.combined(with: .opacity))
                    }
                }
                .offset(y: down ? 2 : 0)
                .shadow(color: .black.opacity(down ? 0 : 0.05), radius: 0, y: down ? 0 : 2)
                .animation(.snappy(duration: 0.15), value: l)
                .animation(.snappy(duration: 0.2), value: rec.taken)
                .contentShape(Rectangle())
            }
            .buttonStyle(.pointer)
            .disabled(code == nil || rec.phase == .recording)
            .help(code.map { KeyNames.sidedName($0) } ?? "")
        }
    }

    private func arrows(width w: CGFloat, height h: CGFloat) -> some View {
        let kw = (w - 2 * 4) / 3
        let kh = (h - 4) / 2
        func small(_ label: String, _ code: Int) -> some View {
            let l = look(code)
            return Text(label)
                .font(.geist(8))
                .foregroundStyle(l == .bad ? Palette.warnText : (l == .plain ? Palette.muted : Palette.accentText))
                .frame(width: kw, height: kh)
                .background(RoundedRectangle(cornerRadius: 5).fill(l == .bad ? Palette.warnBg : (l == .plain ? Palette.surface : Palette.accentSoft)))
                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(l == .bad ? Palette.warnText : (l == .plain ? Palette.line : Palette.accent)))
                .overlay(alignment: .topTrailing) {
                    if rec.taken.contains(code) { Circle().fill(Palette.warnText).frame(width: 4, height: 4).padding(2) }
                }
        }
        return HStack(alignment: .bottom, spacing: 4) {
            small("◀", 123)
            VStack(spacing: 4) { small("▲", 126); small("▼", 125) }
            small("▶", 124)
        }
        .frame(width: w, height: h, alignment: .bottom)
    }

    // MARK: Under the keyboard

    @ViewBuilder
    private var footer: some View {
        switch rec.phase {
        case .idle:
            VStack(spacing: 8) {
                HStack(spacing: 10) {
                    Text("Your talk key:").foregroundStyle(Palette.muted)
                    KeyChips(key: state.pushKey, tone: .good)
                    Button { rec.start(state: state) } label: {
                        Text("Record a new one").font(.geist(13, .semibold))
                            .padding(.horizontal, 14).frame(height: 32)
                            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
                            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
                    }
                    .buttonStyle(.pointer)
                }
                .font(.geist(15, .semibold))
                Text(state.pushKey.whereIs)
                    .font(.geist(13)).foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center).frame(maxWidth: 520)
            }
        case .recording:
            VStack(spacing: 10) {
                HStack(spacing: 10) {
                    PulseDot()
                    Text("Recording:").foregroundStyle(Palette.muted)
                    if rec.live.isEmpty {
                        Text("press the key or keys you want").foregroundStyle(Palette.ink)
                    } else {
                        KeyChips(key: rec.live, tone: .good)
                        if rec.live.key == nil {
                            Text("+ add a key, or let go").foregroundStyle(Palette.muted).font(.geist(14, .medium))
                        }
                    }
                }
                .font(.geist(15, .semibold))
                HStack(spacing: 16) {
                    if !rec.live.modifiers.isEmpty {
                        legend(Palette.warnText, "Taken with \(rec.live.modifiers.map { KeyNames.name($0) }.joined(separator: " + "))")
                    }
                    legend(Palette.accent, "Your keys")
                    Button("Cancel") { rec.cancel(state: state) }
                        .buttonStyle(.pointer).font(.geist(12, .semibold)).foregroundStyle(Palette.muted)
                }
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
            }
        case .result(let candidate, let verdict):
            VStack(spacing: 12) {
                HStack(spacing: 12) {
                    Image(systemName: verdict.isFree ? "checkmark" : "exclamationmark")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(Palette.bg)
                        .frame(width: 22, height: 22)
                        .background(Circle().fill(verdict.isFree ? Palette.accent : Palette.warnText))
                    (Text(verdict.title(candidate)).font(.geist(13.5, .semibold)) + Text(" " + verdict.detail(candidate)).font(.geist(13.5)))
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .foregroundStyle(verdict.isFree ? Palette.accentText : Palette.warnText)
                .padding(.horizontal, 14).padding(.vertical, 12)
                .frame(maxWidth: 540)
                .background(RoundedRectangle(cornerRadius: 12).fill(verdict.isFree ? Palette.accentSoft : Palette.warnBg))

                HStack(spacing: 8) {
                    if verdict.opensSettings {
                        smallButton("Open Keyboard Settings", filled: false) { KeyNames.openKeyboardSettings() }
                    }
                    switch verdict {
                    case .free:
                        smallButton("Try another", filled: false, quiet: true) { rec.start(state: state) }
                        smallButton("Save", filled: true) { save(candidate) }
                    case .warn:
                        smallButton("Use it anyway", filled: false, quiet: true) { save(candidate) }
                        smallButton("Try another", filled: true) { rec.start(state: state) }
                    case .taken:
                        smallButton("Keep \(state.pushKey.spoken)", filled: false, quiet: true) { rec.cancel(state: state) }
                        smallButton("Try another", filled: true) { rec.start(state: state) }
                    }
                }
            }
        }
    }

    private func legend(_ color: Color, _ text: String) -> some View {
        HStack(spacing: 6) { Circle().fill(color).frame(width: 7, height: 7); Text(text) }
    }

    private func smallButton(_ title: String, filled: Bool, quiet: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.geist(13, .semibold))
                .foregroundStyle(filled ? Palette.onAccent : (quiet ? Palette.muted : Palette.ink))
                .padding(.horizontal, 14).frame(height: 34)
                .background(RoundedRectangle(cornerRadius: 10).fill(filled ? Palette.accent : (quiet ? Color.clear : Palette.surface)))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(filled || quiet ? Color.clear : Palette.line))
        }
        .buttonStyle(.pointer)
    }

    private func save(_ candidate: TalkKey) {
        Telemetry.count("feature", "talk_key_changed")
        state.pushKey = candidate
        tested?.wrappedValue = true
        rec.cancel(state: state)
    }

    // MARK: Lighting keys up while not recording (only while this view is on screen)

    private func listen() {
        guard monitor == nil else { return }
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.flagsChanged, .keyDown, .keyUp]) { event in
            // While recording through Sayd's keyboard listener, this monitor stays quiet.
            if rec.phase == .recording, rec.usingListener { return event }
            let code = Int(event.keyCode)
            let held = KeyNames.heldModifiers(rawFlags: UInt64(event.modifierFlags.rawValue),
                                              fnDown: event.type == .flagsChanged && code == 63
                                                  ? event.modifierFlags.contains(.function)
                                                  : rec.held.contains(63))
            let kind: KeyEventKind = switch event.type {
            case .keyDown: event.isARepeat ? .repeatDown : .down
            case .keyUp: .up
            default: .flags
            }
            rec.handle(kind, code, held, state: state)
            // Keys pressed while recording (without the listener) stay in Sayd.
            return rec.phase == .recording ? nil : event
        }
    }

    private func stopListening() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        rec.cancel(state: state)
    }
}

// MARK: - Key caps in a row: "⌃ Control + Space"

struct KeyChips: View {
    enum Tone { case good, bad }
    let key: TalkKey
    var tone: Tone = .good

    var body: some View {
        HStack(spacing: 6) {
            ForEach(Array(parts.enumerated()), id: \.offset) { index, part in
                if index > 0 { Text("+").font(.geist(13)).foregroundStyle(Palette.muted) }
                Text(part)
                    .font(.geist(13, .semibold))
                    .foregroundStyle(tone == .good ? Palette.accentText : Palette.warnText)
                    .padding(.horizontal, 10).frame(height: 30)
                    .background(RoundedRectangle(cornerRadius: 8).fill(tone == .good ? Palette.accentSoft : Palette.warnBg))
                    .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(tone == .good ? Palette.accent : Palette.warnText))
            }
        }
    }

    private var parts: [String] {
        if key.key == nil, key.modifiers.count == 1, let only = key.modifiers.first {
            return ["\(KeyNames.glyph(only)) \(KeyNames.sidedName(only))".trimmingCharacters(in: .whitespaces)]
        }
        let order = [63, 59, 62, 58, 61, 56, 60, 55, 54]
        var out = order.filter { key.modifiers.contains($0) }.map { code -> String in
            let name = KeyNames.isRight(code) ? KeyNames.sidedName(code) : KeyNames.name(code)
            return "\(KeyNames.glyph(code)) \(name)".trimmingCharacters(in: .whitespaces)
        }
        if let main = key.key { out.append(KeyNames.name(main)) }
        return out
    }
}

private struct PulseDot: View {
    @State private var on = false
    var body: some View {
        Circle().fill(Palette.accent).frame(width: 8, height: 8)
            .overlay(Circle().stroke(Palette.accent.opacity(on ? 0 : 0.5), lineWidth: on ? 8 : 0).scaleEffect(on ? 1.6 : 1))
            .onAppear { withAnimation(.easeOut(duration: 1.1).repeatForever(autoreverses: false)) { on = true } }
    }
}

// MARK: - Recording

@MainActor
final class KeyRecorder: ObservableObject {
    enum Phase: Equatable {
        case idle
        case recording
        case result(TalkKey, KeyVerdict)
    }

    @Published var phase: Phase = .idle
    /// Every key held right now (modifiers and the other key), for lighting the keyboard.
    @Published var held: Set<Int> = []
    /// Keys taken with the modifiers held right now: the red dots.
    @Published var taken: Set<Int> = []
    /// What's held right now, as a talk key.
    @Published var live = TalkKey(modifiers: [])
    /// True when recording through Sayd's keyboard listener, which also catches keys macOS would act on.
    private(set) var usingListener = false

    private var peak = TalkKey(modifiers: [])
    private var mainKey: Int?
    private var lastTakenFor: Set<Int> = []

    func start(state: AppState) {
        held = []; taken = []; live = TalkKey(modifiers: []); peak = live; mainKey = nil; lastTakenFor = []
        phase = .recording
        usingListener = state.recordKeys { [weak self] kind, code, mods in
            self?.handle(kind, code, mods, state: state)
        }
    }

    func cancel(state: AppState) {
        if usingListener { _ = state.recordKeys(nil) }
        usingListener = false
        phase = .idle
        held = []; taken = []; live = TalkKey(modifiers: []); mainKey = nil
    }

    /// Clicking a key on the drawing checks that key on its own.
    func tryKey(_ code: Int, state: AppState) {
        let candidate = KeyNames.modifierCodes.contains(code) ? TalkKey(modifiers: [code]) : TalkKey(modifiers: [], key: code)
        finish(candidate, state: state)
    }

    func handle(_ kind: KeyEventKind, _ code: Int, _ mods: Set<Int>, state: AppState) {
        let modsOnly = mods.subtracting([57])
        switch kind {
        case .down:
            if phase == .recording, code == 53, modsOnly.isEmpty, mainKey == nil {
                cancel(state: state)
                return
            }
            if !KeyNames.modifierCodes.contains(code), code != 57 { mainKey = code }
        case .up:
            if mainKey == code { mainKey = nil }
        case .repeatDown, .flags:
            break
        }
        held = modsOnly.union(mainKey.map { [$0] } ?? [])

        guard phase == .recording else { return }
        live = TalkKey(modifiers: Array(modsOnly), key: mainKey)
        if live.count >= peak.count { peak = live }

        // Red dots for the modifiers held now (worked out once per set of modifiers).
        if mainKey == nil && modsOnly != lastTakenFor {
            lastTakenFor = modsOnly
            taken = modsOnly.isEmpty ? [] : TalkKeyCheck.takenKeys(with: Array(modsOnly))
        }

        // Everything let go: that's the new key.
        if modsOnly.isEmpty && mainKey == nil && !peak.isEmpty {
            finish(peak, state: state)
        }
    }

    private func finish(_ candidate: TalkKey, state: AppState) {
        if usingListener { _ = state.recordKeys(nil) }
        usingListener = false
        held = []; taken = []
        phase = .result(candidate, TalkKeyCheck.verdict(candidate))
    }
}

// MARK: - Is this key free?

enum KeyVerdict: Equatable {
    case free
    /// Works, but something else may react too. Can be used anyway.
    case warn(title: String, detail: String, settings: Bool)
    /// Can't be used.
    case taken(title: String, detail: String, settings: Bool)

    var isFree: Bool { self == .free }
    var opensSettings: Bool {
        switch self {
        case .free: return false
        case .warn(_, _, let s), .taken(_, _, let s): return s
        }
    }
    func title(_ key: TalkKey) -> String {
        switch self {
        case .free: return "\(key.spoken) is free."
        case .warn(let t, _, _), .taken(let t, _, _): return t
        }
    }
    func detail(_ key: TalkKey) -> String {
        switch self {
        case .free: return key.count == 1 ? "Hold it, talk, let go." : "Hold the keys, talk, let go."
        case .warn(_, let d, _), .taken(_, let d, _): return d
        }
    }
}

enum TalkKeyCheck {
    /// Side-free modifiers, as macOS shortcuts see them.
    struct Mods: OptionSet, Hashable {
        let rawValue: Int
        static let command = Mods(rawValue: 1)
        static let shift = Mods(rawValue: 2)
        static let option = Mods(rawValue: 4)
        static let control = Mods(rawValue: 8)
        static let fn = Mods(rawValue: 16)

        init(rawValue: Int) { self.rawValue = rawValue }
        init(codes: [Int]) {
            var m: Mods = []
            for c in codes {
                switch c {
                case 54, 55: m.insert(.command)
                case 56, 60: m.insert(.shift)
                case 58, 61: m.insert(.option)
                case 59, 62: m.insert(.control)
                case 63: m.insert(.fn)
                default: break
                }
            }
            self = m
        }
        var carbon: UInt32 {
            var c = 0
            if contains(.command) { c |= cmdKey }
            if contains(.shift) { c |= shiftKey }
            if contains(.option) { c |= optionKey }
            if contains(.control) { c |= controlKey }
            return UInt32(c)
        }
    }

    static func verdict(_ k: TalkKey) -> KeyVerdict {
        let name = k.spoken
        if k.count > 3 {
            return .taken(title: "That's \(k.count) keys.", detail: "Use up to three, like Control + Option + Space.", settings: false)
        }
        if k.modifiers.contains(57) || k.key == 57 {
            return .taken(title: "Caps Lock can't be a talk key.", detail: "It switches capital letters on and off, so it would change your typing.", settings: false)
        }
        for pair in [[54, 55], [56, 60], [58, 61], [59, 62]] where pair.allSatisfy(k.modifiers.contains) {
            return .taken(title: "Pick one side.", detail: "Use the left or the right \(KeyNames.name(pair[0])) key, not both.", settings: false)
        }
        let mods = Mods(codes: k.modifiers)

        guard let main = k.key else {
            // Modifier keys only.
            if k.modifiers == [56] || k.modifiers == [60] {
                return .taken(title: "Shift is used all the time.", detail: "It's held for every capital letter, so the mic would start while you type.", settings: false)
            }
            if k.modifiers == [55] {
                return .taken(title: "Left Command is used all the time.", detail: "It starts almost every shortcut, like Command + C, so the mic would keep starting. Right Command works.", settings: false)
            }
            if mods == [.control, .option] {
                return .taken(title: "Sayd already uses Control + Option.", detail: "Control + Option + V pastes your last dictation, and Control + Option + 1 to 4 switch styles.", settings: false)
            }
            if k.modifiers == [63], let use = fnUse {
                return .warn(title: "macOS also uses fn.", detail: "Pressing it \(use). In Keyboard Settings, set \"Press 🌐 key to\" to \"Do Nothing\".", settings: true)
            }
            return .free
        }

        let printable = KeyNames.isPrintable(main)
        let editing = KeyNames.isEditing(main)
        let fKey = KeyNames.isFunctionKey(main)

        if mods.isEmpty {
            if main == 53 { return .taken(title: "Esc cancels things in every app.", detail: "Add Control, Command or fn, like Control + Esc.", settings: false) }
            if printable { return .taken(title: "\(name) would type.", detail: "On its own it types a character. Add Control, Command or fn, like Control + \(name).", settings: false) }
            if editing { return .taken(title: "\(name) is used for editing.", detail: "Add Control, Command or fn, like Control + \(name).", settings: false) }
        }
        if !fKey, mods.isSubset(of: [.shift, .option]) {
            if printable || main == 49 {
                return .taken(title: "\(name) types a character.", detail: "Shift and Option change what a key types. Add Control, Command or fn instead.", settings: false)
            }
            if editing {
                return .taken(title: "\(name) moves or selects text.", detail: "Every app uses it while you type. Add Control, Command or fn instead.", settings: false)
            }
        }
        if mods == [.control, .option], [9, 18, 19, 20, 21].contains(main) {
            return .taken(title: "Sayd already uses \(name).", detail: main == 9 ? "It pastes your last dictation." : "It switches your writing style.", settings: false)
        }
        if mods.isEmpty, fKey, !fKeysAreStandard {
            return .warn(title: "\(name) controls brightness or sound on Mac keyboards.", detail: "It only works on its own if \"Use F1, F2, etc. keys as standard function keys\" is on in Keyboard Settings. Or hold fn with it.", settings: true)
        }
        if let what = reserved[Combo(mods, main)] {
            return .taken(title: "\(name) is a shortcut every Mac uses.", detail: "It \(what). Pick another.", settings: false)
        }
        if let what = systemUse(mods, main) {
            return .taken(title: "macOS uses \(name).", detail: what.isEmpty
                ? "It's one of the Mac's own shortcuts. Pick another, or turn it off in Keyboard Settings, Keyboard Shortcuts."
                : "It \(what). Pick another, or turn it off in Keyboard Settings, Keyboard Shortcuts.", settings: true)
        }
        if otherAppUses(mods, main) {
            return .warn(title: "Another app already uses \(name).", detail: "If you use both, they'd fight over it. Pick another key, or use it anyway if you've turned it off in that app.", settings: false)
        }
        return .free
    }

    /// The keys on the drawing that are taken with these modifiers held: the red dots.
    static func takenKeys(with modifiers: [Int]) -> Set<Int> {
        var out = Set<Int>()
        let system = systemHotkeys()
        for code in KeyNames.drawnNormalKeys {
            if !verdict(TalkKey(modifiers: modifiers, key: code), system: system).isFree { out.insert(code) }
        }
        return out
    }

    private static func verdict(_ k: TalkKey, system: [(Mods, Int)]) -> KeyVerdict {
        cachedSystem = system
        defer { cachedSystem = nil }
        return verdict(k)
    }

    // MARK: Everyday shortcuts

    struct Combo: Hashable {
        let mods: Mods
        let code: Int
        init(_ mods: Mods, _ code: Int) { self.mods = mods; self.code = code }
    }

    private static let reserved: [Combo: String] = {
        var r: [Combo: String] = [:]
        let cmd: [(Int, String)] = [
            (8, "copies"), (9, "pastes"), (7, "cuts"), (6, "undoes"), (0, "selects everything"), (12, "quits the app"),
            (13, "closes the window"), (1, "saves"), (17, "opens a new tab"), (45, "opens a new window"), (31, "opens a file"),
            (35, "prints"), (3, "finds"), (4, "hides the app"), (46, "minimises the window"), (15, "reloads"),
            (48, "switches apps"), (50, "switches windows"), (43, "opens the app's settings"), (51, "deletes"),
            (24, "zooms in"), (27, "zooms out"), (49, "opens Spotlight"), (11, "makes text bold"), (34, "makes text italic"),
            (32, "underlines text"), (37, "adds a link"), (16, "opens Command palettes in many apps"), (5, "finds the next match"),
            (123, "jumps to the start of the line"), (124, "jumps to the end of the line"), (126, "jumps to the top"), (125, "jumps to the bottom"),
        ]
        for (c, w) in cmd { r[Combo([.command], c)] = w }
        let cmdShift: [(Int, String)] = [(6, "redoes"), (20, "takes a screenshot"), (21, "captures part of the screen"),
                                         (23, "opens the screenshot tool"), (44, "opens the Help menu"), (17, "reopens a closed tab"),
                                         (45, "makes a new folder")]
        for (c, w) in cmdShift { r[Combo([.command, .shift], c)] = w }
        let ctrlCmd: [(Int, String)] = [(3, "makes the window full screen"), (12, "locks the screen"), (49, "opens the emoji picker")]
        for (c, w) in ctrlCmd { r[Combo([.control, .command], c)] = w }
        r[Combo([.command, .option], 53)] = "opens Force Quit"
        r[Combo([.command, .option], 2)] = "hides the Dock"
        r[Combo([.command, .option], 49)] = "opens a Finder search"
        let ctrl: [(Int, String)] = [(0, "moves to the start of the line"), (14, "moves to the end of the line"), (40, "deletes to the end of the line"),
                                     (126, "opens Mission Control"), (125, "shows the app's windows"), (123, "moves to the desktop on the left"),
                                     (124, "moves to the desktop on the right"), (49, "switches keyboard languages")]
        for (c, w) in ctrl { r[Combo([.control], c)] = w }
        r[Combo([.control, .option], 49)] = "switches to the next keyboard language"
        let fn: [(Int, String)] = [(14, "opens the emoji picker"), (12, "opens Quick Note"), (3, "makes the window full screen"),
                                   (8, "opens Control Centre"), (45, "opens Notification Centre"), (0, "shows the Dock"), (46, "shows the menu bar"),
                                   (2, "starts macOS dictation"), (4, "shows the desktop"), (51, "deletes forwards"),
                                   (123, "jumps to the start"), (124, "jumps to the end"), (126, "scrolls a page up"), (125, "scrolls a page down")]
        for (c, w) in fn { r[Combo([.fn], c)] = w }
        for c in [123, 124, 126, 125] { r[Combo([.fn, .control], c)] = "moves windows into place" }
        return r
    }()

    // MARK: macOS's own shortcuts (System Settings, Keyboard, Keyboard Shortcuts)

    nonisolated(unsafe) private static var cachedSystem: [(Mods, Int)]?

    private static func systemHotkeys() -> [(Mods, Int)] {
        if let cachedSystem { return cachedSystem }
        var ref: Unmanaged<CFArray>?
        guard CopySymbolicHotKeys(&ref) == noErr, let list = ref?.takeRetainedValue() as? [[String: Any]] else { return [] }
        return list.compactMap { item in
            guard (item[kHISymbolicHotKeyEnabled as String] as? Bool) == true,
                  let code = (item[kHISymbolicHotKeyCode as String] as? NSNumber)?.intValue,
                  let carbon = (item[kHISymbolicHotKeyModifiers as String] as? NSNumber)?.intValue else { return nil }
            var m: Mods = []
            if carbon & cmdKey != 0 { m.insert(.command) }
            if carbon & shiftKey != 0 { m.insert(.shift) }
            if carbon & optionKey != 0 { m.insert(.option) }
            if carbon & controlKey != 0 { m.insert(.control) }
            if carbon & 0x20000 != 0 { m.insert(.fn) }
            return (m, code)
        }
    }

    /// Returns what macOS does with it ("" when it's a macOS shortcut Sayd has no name for), or nil if macOS doesn't use it.
    private static func systemUse(_ mods: Mods, _ code: Int) -> String? {
        guard systemHotkeys().contains(where: { $0.0 == mods && $0.1 == code }) else { return nil }
        return systemNames[Combo(mods, code)] ?? ""
    }

    private static let systemNames: [Combo: String] = [
        Combo([.command], 49): "opens Spotlight",
        Combo([.command, .option], 49): "opens a Finder search",
        Combo([.control], 49): "switches keyboard languages",
        Combo([.control, .option], 49): "switches to the next keyboard language",
        Combo([.control], 126): "opens Mission Control",
        Combo([.control], 125): "shows the app's windows",
        Combo([.control], 123): "moves to the desktop on the left",
        Combo([.control], 124): "moves to the desktop on the right",
        Combo([.control], 18): "switches to desktop 1",
        Combo([.control], 19): "switches to desktop 2",
        Combo([.control], 20): "switches to desktop 3",
        Combo([.control], 21): "switches to desktop 4",
        Combo([], 103): "shows the desktop",
        Combo([.fn], 103): "shows the desktop",
        Combo([.command, .shift], 44): "opens the Help menu",
        Combo([.control], 96): "moves focus to the toolbar",
        Combo([.control], 120): "moves focus to the menu bar",
        Combo([.control], 99): "moves focus to the Dock",
    ]

    // MARK: Other apps

    /// Tries to claim the combination for a moment. If macOS refuses, another app already holds it.
    /// macOS doesn't say which app, and apps that read the keyboard in other ways can't be seen.
    private static func otherAppUses(_ mods: Mods, _ code: Int) -> Bool {
        if mods.contains(.fn) { return false } // can't be checked this way
        var ref: EventHotKeyRef?
        let id = EventHotKeyID(signature: OSType(0x5341_5944), id: 1) // "SAYD"
        let status = RegisterEventHotKey(UInt32(code), mods.carbon, id, GetEventDispatcherTarget(), OptionBits(kEventHotKeyExclusive), &ref)
        if status == noErr {
            if let ref { UnregisterEventHotKey(ref) }
            return false
        }
        return status == OSStatus(eventHotKeyExistsErr)
    }

    // MARK: fn in macOS

    /// True when F1, F2... send F-keys without fn (Keyboard Settings, "Use F1, F2, etc. keys as standard function keys").
    private static var fKeysAreStandard: Bool {
        (UserDefaults.standard.persistentDomain(forName: UserDefaults.globalDomain)?["com.apple.keyboard.fnState"] as? Bool) ?? false
    }

    /// What macOS does when fn is pressed on its own, or nil when it's set to do nothing.
    private static var fnUse: String? {
        let defaults = UserDefaults(suiteName: "com.apple.HIToolbox")
        let value = defaults?.object(forKey: "AppleFnUsageType") as? Int ?? 2 // emoji is the default on new Macs
        switch value {
        case 0: return nil
        case 1: return "switches keyboard languages"
        case 3: return "starts macOS dictation"
        default: return "opens the emoji picker"
        }
    }
}

// MARK: - Key names and the drawn layout

enum KeyNames {
    static let modifierCodes: Set<Int> = [54, 55, 56, 58, 59, 60, 61, 62, 63]
    static let arrowsCode = -1

    struct Cell {
        let code: Int?
        let glyph: String
        let word: String
        let units: CGFloat
        var right = false
    }

    private static func k(_ code: Int?, _ glyph: String, _ word: String = "", _ u: CGFloat = 1, right: Bool = false) -> Cell {
        Cell(code: code, glyph: glyph, word: word, units: u, right: right)
    }

    /// A MacBook keyboard. Every row is 14.6 units wide.
    static let layout: [[Cell]] = [
        [k(53, "", "esc", 1.6)] + [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111].enumerated().map { k($1, "F\($0 + 1)") } + [k(nil, "")],
        [k(50, "`")] + [(18, "1"), (19, "2"), (20, "3"), (21, "4"), (23, "5"), (22, "6"), (26, "7"), (28, "8"), (25, "9"), (29, "0"), (27, "-"), (24, "=")].map { k($0.0, $0.1) }
            + [k(51, "", "delete", 1.6, right: true)],
        [k(48, "", "tab", 1.6)] + [(12, "Q"), (13, "W"), (14, "E"), (15, "R"), (17, "T"), (16, "Y"), (32, "U"), (34, "I"), (31, "O"), (35, "P"), (33, "["), (30, "]"), (42, "\\")].map { k($0.0, $0.1) },
        [k(57, "", "caps lock", 1.9)] + [(0, "A"), (1, "S"), (2, "D"), (3, "F"), (5, "G"), (4, "H"), (38, "J"), (40, "K"), (37, "L"), (41, ";"), (39, "'")].map { k($0.0, $0.1) }
            + [k(36, "", "return", 1.7, right: true)],
        [k(56, "⇧", "shift", 2.3)] + [(6, "Z"), (7, "X"), (8, "C"), (9, "V"), (11, "B"), (45, "N"), (46, "M"), (43, ","), (47, "."), (44, "/")].map { k($0.0, $0.1) }
            + [k(60, "⇧", "shift", 2.3, right: true)],
        [k(63, "🌐︎", "fn"), k(59, "⌃", "control"), k(58, "⌥", "option"), k(55, "⌘", "command", 1.3), k(49, "", "", 5.3),
         k(54, "⌘", "command", 1.3, right: true), k(61, "⌥", "option", right: true), k(arrowsCode, "", "", 2.7)],
    ]

    /// The normal (non-modifier) keys on the drawing, for the red dots.
    static let drawnNormalKeys: [Int] = layout.flatMap { $0 }.compactMap { $0.code }
        .filter { $0 >= 0 && !modifierCodes.contains($0) && $0 != 57 } + [123, 124, 125, 126]

    private static let names: [Int: String] = {
        var n: [Int: String] = [
            49: "Space", 36: "Return", 48: "Tab", 51: "Delete", 117: "Forward Delete", 53: "Esc", 57: "Caps Lock",
            123: "Left Arrow", 124: "Right Arrow", 125: "Down Arrow", 126: "Up Arrow",
            115: "Home", 119: "End", 116: "Page Up", 121: "Page Down",
            50: "`", 27: "-", 24: "=", 33: "[", 30: "]", 42: "\\", 41: ";", 39: "'", 43: ",", 47: ".", 44: "/",
            54: "Command", 55: "Command", 56: "Shift", 60: "Shift", 58: "Option", 61: "Option", 59: "Control", 62: "Control", 63: "fn",
        ]
        let letters: [(Int, String)] = [(0, "A"), (11, "B"), (8, "C"), (2, "D"), (14, "E"), (3, "F"), (5, "G"), (4, "H"), (34, "I"), (38, "J"),
                                         (40, "K"), (37, "L"), (46, "M"), (45, "N"), (31, "O"), (35, "P"), (12, "Q"), (15, "R"), (1, "S"), (17, "T"),
                                         (32, "U"), (9, "V"), (13, "W"), (7, "X"), (16, "Y"), (6, "Z"),
                                         (29, "0"), (18, "1"), (19, "2"), (20, "3"), (21, "4"), (23, "5"), (22, "6"), (26, "7"), (28, "8"), (25, "9")]
        for (c, s) in letters { n[c] = s }
        let f: [Int] = [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90]
        for (i, c) in f.enumerated() { n[c] = "F\(i + 1)" }
        return n
    }()

    static func name(_ code: Int) -> String { names[code] ?? "Key \(code)" }
    static func isRight(_ code: Int) -> Bool { [54, 60, 61, 62].contains(code) }
    static func sidedName(_ code: Int) -> String {
        guard modifierCodes.contains(code), code != 63 else { return code == 63 ? "fn (Globe)" : name(code) }
        return (isRight(code) ? "Right " : "Left ") + name(code)
    }
    static func glyph(_ code: Int) -> String {
        switch code {
        case 54, 55: return "⌘"
        case 56, 60: return "⇧"
        case 58, 61: return "⌥"
        case 59, 62: return "⌃"
        case 63: return "fn"
        default: return ""
        }
    }
    static func shortSided(_ code: Int) -> String {
        code == 63 ? "fn" : (isRight(code) ? "Right " : "Left ") + glyph(code)
    }

    static func isFunctionKey(_ code: Int) -> Bool { [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 105, 107, 113, 106, 64, 79, 80, 90].contains(code) }
    static func isEditing(_ code: Int) -> Bool { [36, 48, 51, 117, 53, 123, 124, 125, 126, 115, 119, 116, 121, 76].contains(code) }
    static func isPrintable(_ code: Int) -> Bool {
        guard let n = names[code] else { return !isFunctionKey(code) && !isEditing(code) && !modifierCodes.contains(code) }
        return n.count == 1 || code == 49
    }

    /// Which modifier keys are down, each side on its own, from the device-specific bits in an event's flags.
    static func heldModifiers(rawFlags: UInt64, fnDown: Bool) -> Set<Int> {
        let bits: [(UInt64, Int)] = [(0x1, 59), (0x2, 56), (0x4, 60), (0x8, 55), (0x10, 54), (0x20, 58), (0x40, 61), (0x2000, 62)]
        var held = Set(bits.filter { rawFlags & $0.0 != 0 }.map { $0.1 })
        if fnDown { held.insert(63) }
        return held
    }

    static func openKeyboardSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.Keyboard-Settings.extension") {
            NSWorkspace.shared.open(url)
        }
    }
}
