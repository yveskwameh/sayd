import SwiftUI
import AppKit

/// A drawn Mac keyboard for choosing the talk key.
///
/// The talk key is lit green and named in words, so nobody has to know what ⌥ or ⌘ mean.
/// Click a key to choose it, or just press the key you want: it lights up as you press it.
/// Pressing the chosen key counts as the test.
struct KeyboardPicker: View {
    @Binding var selection: PushKey
    /// Set to true the first time the chosen key is pressed (or a new key is chosen by pressing it).
    var tested: Binding<Bool>? = nil
    /// Width of one normal key.
    var unit: CGFloat = 38
    /// In setup, pressing a key chooses it. In Settings, pressing only lights it up (so a shortcut can't change it by accident).
    var chooseByPressing = true

    @State private var held: PushKey?
    @State private var note: String?
    @State private var monitor: Any?

    private let gap: CGFloat = 6

    var body: some View {
        VStack(spacing: 16) {
            VStack(spacing: gap) {
                HStack(spacing: gap) {
                    fixed("⇧", "shift", width: 2.3)
                    ForEach(["Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"], id: \.self) { plain($0, width: 1) }
                    fixed("⇧", "shift", width: 2.7, right: true)
                }
                HStack(spacing: gap) {
                    key(.fn, width: 1)
                    key(.leftControl, width: 1)
                    key(.leftOption, width: 1)
                    fixed("⌘", "command", width: 1.3)
                    plain("", width: 5.4)
                    key(.rightCommand, width: 1.3)
                    key(.rightOption, width: 1)
                    arrows(width: 2.7)
                }
            }
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 18).fill(Palette.sunken))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))

            VStack(spacing: 6) {
                HStack(spacing: 8) {
                    Text("Your talk key:").foregroundStyle(Palette.muted)
                    Text(selection.spoken).foregroundStyle(Palette.ink)
                }
                .font(.geist(15, .semibold))
                Text(note ?? selection.whereIs)
                    .font(.geist(13))
                    .foregroundStyle(note == nil ? Palette.muted : Palette.warnText)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 520)
                    .animation(.snappy(duration: 0.2), value: note)
            }
        }
        .onAppear(perform: listen)
        .onDisappear(perform: stopListening)
    }

    // MARK: Keys

    /// Keys are sized so every row ends at the same place: a key u units wide also spans the gaps it covers.
    private func width(_ u: CGFloat) -> CGFloat { u * unit + (u - 1) * gap }

    private func key(_ k: PushKey, width u: CGFloat) -> some View {
        let chosen = selection == k
        let down = held == k
        return Button {
            choose(k, byPressing: false)
        } label: {
            VStack(alignment: k.isRightSide ? .trailing : .leading, spacing: 2) {
                Text(k.glyph).font(.geist(unit * 0.36, .semibold))
                Spacer(minLength: 0)
                Text(k.word).font(.geist(max(9, unit * 0.24), .medium))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .foregroundStyle(chosen ? Palette.onAccent : Palette.ink)
            .padding(.horizontal, 7)
            .padding(.vertical, 6)
            .frame(width: width(u), height: unit, alignment: k.isRightSide ? .trailing : .leading)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(chosen ? Palette.accent : (down ? Palette.accentSoft : Palette.surface))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .strokeBorder(down ? Palette.accent : Palette.line, lineWidth: down ? 2 : 1)
            )
            .offset(y: down ? 2 : 0)
            .shadow(color: .black.opacity(down ? 0 : 0.06), radius: 0, y: down ? 0 : 2)
            .scaleEffect(chosen && down ? 0.97 : 1)
            .animation(.snappy(duration: 0.15), value: down)
            .animation(.spring(response: 0.3, dampingFraction: 0.7), value: chosen)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .help(k.spoken)
    }

    /// A key Sayd doesn't offer, because it's used all the time while typing (Shift, Left Command).
    private func fixed(_ glyph: String, _ word: String, width u: CGFloat, right: Bool = false) -> some View {
        VStack(alignment: right ? .trailing : .leading, spacing: 2) {
            Text(glyph).font(.geist(unit * 0.36, .semibold))
            Spacer(minLength: 0)
            Text(word).font(.geist(max(9, unit * 0.24), .medium)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundStyle(Palette.muted.opacity(0.6))
        .padding(.horizontal, 7)
        .padding(.vertical, 6)
        .frame(width: width(u), height: unit, alignment: right ? .trailing : .leading)
        .background(RoundedRectangle(cornerRadius: 8).fill(Palette.surface.opacity(0.55)))
        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Palette.line.opacity(0.6)))
    }

    private func plain(_ label: String, width u: CGFloat) -> some View {
        Text(label)
            .font(.geist(unit * 0.32, .medium))
            .foregroundStyle(Palette.muted.opacity(0.6))
            .frame(width: width(u), height: unit)
            .background(RoundedRectangle(cornerRadius: 8).fill(Palette.surface.opacity(0.55)))
            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Palette.line.opacity(0.6)))
    }

    private func arrows(width u: CGFloat) -> some View {
        let w = (width(u) - 2 * 4) / 3
        let h = (unit - 4) / 2
        return HStack(alignment: .bottom, spacing: 4) {
            small("◀", w, h)
            VStack(spacing: 4) { small("▲", w, h); small("▼", w, h) }
            small("▶", w, h)
        }
        .frame(width: width(u), height: unit, alignment: .bottom)
    }

    private func small(_ label: String, _ w: CGFloat, _ h: CGFloat) -> some View {
        Text(label)
            .font(.geist(8))
            .foregroundStyle(Palette.muted.opacity(0.6))
            .frame(width: w, height: h)
            .background(RoundedRectangle(cornerRadius: 5).fill(Palette.surface.opacity(0.55)))
            .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Palette.line.opacity(0.6)))
    }

    // MARK: Choosing

    private func choose(_ k: PushKey, byPressing: Bool) {
        note = nil
        if selection != k {
            withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) { selection = k }
            tested?.wrappedValue = byPressing
        } else if byPressing {
            tested?.wrappedValue = true
        }
    }

    // MARK: Listening for presses (only while this view is on screen)

    private func listen() {
        guard monitor == nil else { return }
        monitor = NSEvent.addLocalMonitorForEvents(matching: [.flagsChanged, .keyDown]) { event in
            if event.type == .keyDown {
                if !event.modifierFlags.contains(.command) {
                    note = "Letter and number keys would type while you talk, so Sayd uses Option, Right Command, Control or fn."
                }
                return event
            }
            guard let k = PushKey(rawValue: Int(event.keyCode)) else {
                if [55, 56, 60].contains(Int(event.keyCode)), event.modifierFlags.contains(.shift) || event.modifierFlags.contains(.command) {
                    note = "Shift and Left Command are used all the time while typing, so Sayd doesn't use them. Try Option, Right Command, Control or fn."
                }
                return event
            }
            if event.modifierFlags.contains(k.eventFlag) {
                held = k
                if chooseByPressing || k == selection { choose(k, byPressing: true) }
            } else if held == k {
                held = nil
            }
            return event
        }
    }

    private func stopListening() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        held = nil
    }
}

// MARK: - Words for each key

extension PushKey {
    /// The symbol printed on the key.
    var glyph: String {
        switch self {
        case .fn: return "🌐︎"
        case .leftControl, .rightControl: return "⌃"
        case .leftOption, .rightOption: return "⌥"
        case .rightCommand: return "⌘"
        }
    }

    /// The word printed on the key.
    var word: String {
        switch self {
        case .fn: return "fn"
        case .leftControl, .rightControl: return "control"
        case .leftOption, .rightOption: return "option"
        case .rightCommand: return "command"
        }
    }

    var isRightSide: Bool {
        switch self {
        case .rightOption, .rightCommand, .rightControl: return true
        default: return false
        }
    }

    /// The key's full name, in words.
    var spoken: String {
        switch self {
        case .fn: return "fn (Globe)"
        case .leftControl: return "Left Control"
        case .rightControl: return "Right Control"
        case .leftOption: return "Left Option"
        case .rightOption: return "Right Option"
        case .rightCommand: return "Right Command"
        }
    }

    /// Where to find it, for people who don't know the symbols.
    var whereIs: String {
        switch self {
        case .rightOption: return "The second key to the right of the space bar. Hold it, talk, let go."
        case .rightCommand: return "The key right next to the space bar, on the right. Hold it, talk, let go."
        case .leftOption: return "The second key to the left of the space bar. Hold it, talk, let go."
        case .leftControl: return "The second key from the bottom left corner. Hold it, talk, let go."
        case .rightControl: return "Only on external keyboards, to the right of the space bar. Hold it, talk, let go."
        case .fn: return "The bottom left corner key. In System Settings, Keyboard, set \"Press fn key to\" to \"Do Nothing\" so macOS doesn't open its own dictation."
        }
    }

    /// The flag NSEvent reports while this key is down.
    var eventFlag: NSEvent.ModifierFlags {
        switch self {
        case .fn: return .function
        case .leftControl, .rightControl: return .control
        case .leftOption, .rightOption: return .option
        case .rightCommand: return .command
        }
    }
}
