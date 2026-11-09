import SwiftUI

// Small building blocks shared by every screen.

extension WritingMode {
    var icon: String {
        switch self {
        case .instant: return "hi-flash"
        case .polish: return "hi-styles"
        case .structure: return "hi-note"
        case .pidgin: return "hi-translate"
        }
    }

    var shortTitle: String { self == .pidgin ? "Pidgin" : title }
}

/// A white card with a thin border.
struct Card<Content: View>: View {
    var padding: CGFloat = 18
    var fill: Bool = false
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, maxHeight: fill ? .infinity : nil, alignment: .topLeading)
            .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
            .hoverLift()
    }
}

/// A small rounded label with an icon, like "12" with a flame.
struct Pill: View {
    let icon: String
    let text: String
    var iconColor: Color = Palette.ink
    var background: Color = Palette.sunken
    var foreground: Color = Palette.ink

    var body: some View {
        HStack(spacing: 5) {
            HugeIcon(icon, size: 15).foregroundStyle(iconColor)
            Text(text)
                .font(.geist(12, .semibold))
                .contentTransition(.numericText())
                .animation(.spring(duration: 0.4, bounce: 0.3), value: text)
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, 9)
        .padding(.vertical, 5)
        .background(Capsule().fill(background))
    }
}

/// The app's real icon, or a neutral tile when there isn't one.
struct AppIconView: View {
    let bundleID: String?
    let name: String?
    var size: CGFloat = 28

    var body: some View {
        if let image = AppIcons.icon(bundleID: bundleID, name: name) {
            Image(nsImage: image).resizable().interpolation(.high).frame(width: size, height: size)
        } else {
            RoundedRectangle(cornerRadius: size * 0.24)
                .fill(Palette.sunken)
                .frame(width: size, height: size)
                .overlay(HugeIcon("hi-laptop", size: size * 0.55).foregroundStyle(Palette.muted))
        }
    }
}

/// A row of options where one is picked, like Light / Dark.
struct Segmented<Value: Hashable>: View {
    let options: [(value: Value, label: String, icon: String?)]
    @Binding var selection: Value
    @Namespace private var slider

    var body: some View {
        HStack(spacing: 4) {
            ForEach(options.indices, id: \.self) { i in
                let option = options[i]
                let on = option.value == selection
                Button {
                    withAnimation(.snappy(duration: 0.25)) { selection = option.value }
                } label: {
                    HStack(spacing: 6) {
                        if let icon = option.icon { HugeIcon(icon, size: 15) }
                        if !option.label.isEmpty { Text(option.label).font(.geist(12, .semibold)) }
                    }
                    .foregroundStyle(on ? Palette.ink : Palette.muted)
                    .padding(.horizontal, 10)
                    .frame(height: 30)
                    .background {
                        if on {
                            RoundedRectangle(cornerRadius: 8)
                                .fill(Palette.surface)
                                .shadow(color: .black.opacity(0.1), radius: 1, y: 1)
                                .matchedGeometryEffect(id: "selected", in: slider)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .tip(option.label)
            }
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
    }
}

/// A progress ring.
struct Ring: View {
    let progress: Double
    var color: Color = Palette.accent
    var lineWidth: CGFloat = 8
    @State private var shown: Double = 0

    var body: some View {
        ZStack {
            Circle().stroke(Palette.sunken, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: max(0.001, shown))
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        // Fills up when it appears, and glides to new values.
        .onAppear {
            withAnimation(.spring(duration: 0.9, bounce: 0.15).delay(0.1)) { shown = progress }
        }
        .onChange(of: progress) { _, new in
            withAnimation(.spring(duration: 0.6, bounce: 0.15)) { shown = new }
        }
    }
}

/// Buttons in the Evergreen style.
struct PrimaryButton: ButtonStyle {
    var color: Color = Palette.accent
    var text: Color = Palette.onAccent
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(13, .semibold))
            .foregroundStyle(text)
            .padding(.horizontal, 16)
            .frame(height: 36)
            .background(RoundedRectangle(cornerRadius: 10).fill(color))
            .modifier(Springy(pressed: configuration.isPressed, lift: true))
    }
}

struct SecondaryButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(13, .semibold))
            .foregroundStyle(Palette.ink)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
            .contentShape(Rectangle())
            .modifier(Springy(pressed: configuration.isPressed, lift: true))
    }
}

/// The second button inside a dialog (Cancel, Share, Copy image): Sayd's soft fill, no border, so it never reads
/// as a plain macOS button next to the green one (Yves, 9 Nov 2026).
struct SoftButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(13, .semibold))
            .foregroundStyle(Palette.ink)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
            .contentShape(Rectangle())
            .modifier(Springy(pressed: configuration.isPressed, lift: true))
    }
}

/// Section label in capitals, like "TODAY".
struct SectionLabel: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(.geist(11, .semibold))
            .tracking(0.6)
            .foregroundStyle(Palette.muted)
    }
}

/// Text with fillers struck through, for "What you said".
struct DiffText: View {
    let raw: String
    let cleaned: String

    var body: some View {
        let kept = Set(cleaned.lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init))
        var result = AttributedString()
        for word in raw.split(separator: " ", omittingEmptySubsequences: false) {
            var piece = AttributedString(String(word) + " ")
            let bare = word.lowercased().filter { $0.isLetter || $0.isNumber }
            if !bare.isEmpty && !kept.contains(bare) {
                piece.foregroundColor = Palette.warnText
                piece.strikethroughStyle = .single
            }
            result += piece
        }
        return Text(result)
    }
}

extension Date {
    var shortTime: String { formatted(date: .omitted, time: .shortened) }
}

// MARK: Pointer, scrolling and toasts

/// A plain button that shows the pointing hand on hover and dims a little when pressed.
struct PointerButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .modifier(Springy(pressed: configuration.isPressed, lift: false))
    }
}

/// How far things move. Yves asked for a little subtler on 6 Nov 2026 (Windows first), and for the Mac
/// to match on 8 Nov 2026. Before: press 0.94 at 85%, lift 1.03, card 1.012, shadows 14% and 10%, rise 22 pt.
/// Windows keeps the same numbers in Controls/Motion.cs (Motion.Subtle).
enum Motion {
    static let press: CGFloat = 0.965, pressOpacity = 0.9, lift: CGFloat = 1.015, liftShadow = 0.08
    static let card: CGFloat = 1.006, cardShadow = 0.06, rise: CGFloat = 14
}

/// Press and hover feel for every button: it squeezes when pressed and springs back.
/// Buttons with `lift` also rise a little with a shadow when the pointer is over them.
struct Springy: ViewModifier {
    let pressed: Bool
    let lift: Bool
    @State private var hovering = false

    func body(content: Content) -> some View {
        content
            .scaleEffect(pressed ? Motion.press : (lift && hovering ? Motion.lift : 1))
            .shadow(color: .black.opacity(lift && hovering ? Motion.liftShadow : 0), radius: 10, y: 5)
            .opacity(pressed ? Motion.pressOpacity : 1)
            .animation(.spring(duration: 0.3, bounce: 0.45), value: pressed)
            .animation(.spring(duration: 0.3, bounce: 0.35), value: hovering)
            .onHover { hovering = $0 }
            .linkPointer()
    }
}

/// Cards rise slightly with a deeper shadow when the pointer is over them.
struct HoverLift: ViewModifier {
    @State private var hovering = false
    func body(content: Content) -> some View {
        content
            .scaleEffect(hovering ? Motion.card : 1)
            .shadow(color: .black.opacity(hovering ? Motion.cardShadow : 0), radius: 18, y: 10)
            .animation(.spring(duration: 0.35, bounce: 0.3), value: hovering)
            .onHover { hovering = $0 }
    }
}

/// Slides a view up into place when it first appears. Use increasing delays to stagger a screen.
struct Rise: ViewModifier {
    let delay: Double
    @State private var shown = false
    func body(content: Content) -> some View {
        content
            .opacity(shown ? 1 : 0)
            .offset(y: shown ? 0 : Motion.rise)
            .scaleEffect(shown ? 1 : 0.97)
            .onAppear {
                withAnimation(.spring(duration: 0.55, bounce: 0.28).delay(delay)) { shown = true }
            }
    }
}

extension View {
    func hoverLift() -> some View { modifier(HoverLift()) }
    func rise(_ delay: Double = 0) -> some View { modifier(Rise(delay: delay)) }
}

/// A copy button whose icon turns into a tick with a bounce, then back.
struct CopyIconButton: View {
    let action: () -> Void
    var size: CGFloat = 15
    @State private var copied = false

    var body: some View {
        Button {
            action()
            withAnimation(.spring(duration: 0.35, bounce: 0.5)) { copied = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
                withAnimation(.spring(duration: 0.3)) { copied = false }
            }
        } label: {
            HugeIcon(copied ? "hi-check" : "hi-copy", size: size)
                .foregroundStyle(copied ? Palette.accentText : Palette.muted)
                .scaleEffect(copied ? 1.2 : 1)
                .frame(width: 28, height: 28)
                .background(Circle().fill(copied ? Palette.accentSoft : .clear))
                .contentTransition(.opacity)
        }
        .buttonStyle(.pointer)
        .tip(copied ? "Copied" : "Copy")
    }
}

/// A soft highlight behind a row while the pointer is over it.
struct HoverRow: ViewModifier {
    var cornerRadius: CGFloat = 12
    @State private var hovering = false

    func body(content: Content) -> some View {
        content
            .offset(x: hovering ? 4 : 0)
            .background(RoundedRectangle(cornerRadius: cornerRadius).fill(hovering ? Palette.sunken : .clear))
            .onHover { over in
                withAnimation(.spring(duration: 0.28, bounce: 0.35)) { hovering = over }
            }
    }
}

extension View {
    func hoverRow(cornerRadius: CGFloat = 12) -> some View { modifier(HoverRow(cornerRadius: cornerRadius)) }
}

extension ButtonStyle where Self == PointerButtonStyle {
    static var pointer: PointerButtonStyle { PointerButtonStyle() }
}

/// A scroll view with Sayd's own thin scrollbar. The bar sits in its own lane on the right,
/// so it never covers rows or buttons. Drag it, or scroll as usual.
/// Sayd's own bar needs macOS 15; on macOS 14 the window uses the system's thin scrollbar instead.
struct SaydScroll<Content: View>: View {
    /// When true, content shorter than the window sits in the vertical middle instead of at the top.
    var centered = false
    @ViewBuilder var content: Content

    var body: some View {
        if #available(macOS 15, *) {
            SaydScrollBar(centered: centered) { content }
        } else if centered {
            GeometryReader { geo in
                ScrollView { content.frame(maxWidth: .infinity, minHeight: geo.size.height) }
            }
        } else {
            ScrollView { content }
        }
    }
}

/// Pointing hand over links and link-like controls. pointerStyle needs macOS 15; older macOS sets the cursor on hover.
extension View {
    @ViewBuilder func linkPointer() -> some View {
        if #available(macOS 15, *) {
            self.pointerStyle(.link)
        } else {
            self.onHover { inside in if inside { NSCursor.pointingHand.push() } else { NSCursor.pop() } }
        }
    }
}

@available(macOS 15, *)
private struct SaydScrollBar<Content: View>: View {
    var centered = false
    @ViewBuilder var content: Content

    @State private var metrics = Metrics()
    @State private var position = ScrollPosition(edge: .top)
    @State private var hovering = false
    @State private var dragStart: CGFloat?
    private let lane: CGFloat = 14

    struct Metrics: Equatable {
        var offset: CGFloat = 0
        var content: CGFloat = 0
        var container: CGFloat = 0
    }

    var body: some View {
        if centered {
            GeometryReader { geo in scroll(minHeight: geo.size.height) }
        } else {
            scroll(minHeight: nil)
        }
    }

    private func scroll(minHeight: CGFloat?) -> some View {
        ScrollView {
            content
                .padding(.trailing, lane)
                .frame(maxWidth: minHeight == nil ? nil : .infinity, minHeight: minHeight)
        }
        .scrollIndicators(.never)
        .scrollPosition($position)
        .onScrollGeometryChange(for: Metrics.self) { geometry in
            Metrics(offset: geometry.contentOffset.y + geometry.contentInsets.top,
                    content: geometry.contentSize.height,
                    container: geometry.containerSize.height)
        } action: { _, new in
            metrics = new
        }
        .overlay(alignment: .topTrailing) { bar }
    }

    @ViewBuilder
    private var bar: some View {
        if metrics.container > 0, metrics.content > metrics.container + 1 {
            let track = metrics.container - 8
            let thumb = max(40, track * metrics.container / metrics.content)
            let maxOffset = metrics.content - metrics.container
            let progress = min(max(metrics.offset / maxOffset, 0), 1)
            let active = hovering || dragStart != nil
            Capsule()
                .fill(Palette.muted.opacity(active ? 0.6 : 0.28))
                .frame(width: active ? 7 : 5, height: thumb)
                .frame(width: lane, height: thumb)
                .contentShape(Rectangle())
                .offset(y: 4 + (track - thumb) * progress)
                .onHover { hovering = $0 }
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { value in
                            if dragStart == nil { dragStart = metrics.offset }
                            let scale = maxOffset / max(track - thumb, 1)
                            let y = min(max((dragStart ?? 0) + value.translation.height * scale, 0), maxOffset)
                            position.scrollTo(y: y)
                        }
                        .onEnded { _ in dragStart = nil }
                )
                .animation(.easeOut(duration: 0.15), value: active)
        }
    }
}

/// The small message that slides up at the bottom of the window.
struct Toast: View {
    let text: String
    var body: some View {
        HStack(spacing: 8) {
            HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accent)
            Text(text).font(.geist(13, .semibold))
        }
        .foregroundStyle(Palette.bg)
        .padding(.horizontal, 16)
        .frame(height: 40)
        .background(Capsule().fill(Palette.ink))
    }
}


// MARK: Confirm dialog

/// Sayd's own confirm dialog: a dimmed window, a card that springs in, Cancel and a clear action.
/// Esc or a click outside cancels. Return confirms.
struct ConfirmDialog: View {
    let request: ConfirmRequest
    let close: () -> Void
    @State private var shown = false
    @State private var picked: String?
    @State private var note = ""
    @FocusState private var focused: Bool
    @FocusState private var noteFocused: Bool

    private var noteOpen: Bool { picked != nil && picked == request.noteChoice }

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.38 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss() }

            VStack(spacing: 18) {
                HugeIcon(request.icon, size: 26)
                    .foregroundStyle(request.destructive ? Palette.record : Palette.accentText)
                    .frame(width: 60, height: 60)
                    .background(Circle().fill(request.destructive ? Palette.record.opacity(0.12) : Palette.accentSoft))
                    .scaleEffect(shown ? 1 : 0.4)
                    .rotationEffect(.degrees(shown ? 0 : -25))

                VStack(spacing: 8) {
                    Text(request.title)
                        .font(.serif(28))
                        .tracking(-0.5)
                        .multilineTextAlignment(.center)
                    Text(request.message)
                        .font(.geist(13))
                        .foregroundStyle(Palette.muted)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if !request.choices.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(request.choicesTitle)
                            .font(.geist(12, .semibold))
                            .foregroundStyle(Palette.muted)
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                            ForEach(request.choices, id: \.id) { choice in
                                let on = picked == choice.id
                                Button {
                                    withAnimation(.snappy(duration: 0.25)) { picked = on ? nil : choice.id }
                                    if !on && choice.id == request.noteChoice {
                                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { noteFocused = true }
                                    }
                                } label: {
                                    Text(choice.label)
                                        .font(.geist(12, .semibold))
                                        .foregroundStyle(on ? Palette.accentText : Palette.ink)
                                        .lineLimit(2)
                                        .multilineTextAlignment(.center)
                                        .frame(maxWidth: .infinity, minHeight: 34)
                                        .padding(.horizontal, 8)
                                        .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : Color.clear))
                                        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(on ? Palette.accent : Palette.line, lineWidth: on ? 1.5 : 1))
                                        .contentShape(RoundedRectangle(cornerRadius: 10))
                                }
                                .buttonStyle(.pointer)
                            }
                        }
                        if noteOpen {
                            VStack(alignment: .trailing, spacing: 4) {
                                TextField("", text: $note, prompt: Text(request.notePrompt).foregroundColor(Palette.muted), axis: .vertical)
                                    .lineLimit(3...5)
                                    .textFieldStyle(.plain)
                                    .font(.geist(13))
                                    .focused($noteFocused)
                                    .padding(12)
                                    .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
                                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(noteFocused ? Palette.accent : Palette.line, lineWidth: noteFocused ? 2 : 1))
                                    .animation(.easeOut(duration: 0.15), value: noteFocused)
                                    .onChange(of: note) { _, value in
                                        if value.count > 500 { note = String(value.prefix(500)) }
                                    }
                                if note.count > 400 {
                                    Text("\(500 - note.count) left")
                                        .font(.geist(11))
                                        .foregroundStyle(Palette.muted)
                                }
                            }
                            .padding(.top, 2)
                            .transition(.opacity.combined(with: .move(edge: .top)))
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                HStack(spacing: 10) {
                    Button { dismiss() } label: {
                        Text("Cancel").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(SoftButton())
                    Button { confirm() } label: {
                        HStack(spacing: 7) {
                            if request.destructive { HugeIcon(request.icon, size: 15) }
                            Text(request.confirmTitle)
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButton(color: request.destructive ? Palette.record : Palette.accent,
                                               text: request.destructive ? .white : Palette.onAccent))
                }
                .padding(.top, 4)

                HStack(spacing: 14) {
                    hint("esc", "cancel")
                    hint("return", "confirm")
                }
            }
            .padding(28)
            .frame(width: 400)
            .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
            .scaleEffect(shown ? 1 : 0.88)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) { dismiss(); return .handled }
        .onKeyPress(.return) {
            // While they're writing a note, Return never deletes anything by surprise.
            if noteFocused { return .ignored }
            confirm(); return .handled
        }
        .onAppear {
            focused = true
            withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true }
        }
    }

    private func hint(_ key: String, _ label: String) -> some View {
        HStack(spacing: 5) {
            Text(key)
                .font(.geist(10, .semibold))
                .padding(.horizontal, 5)
                .frame(height: 18)
                .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Palette.line))
            Text(label).font(.geist(11))
        }
        .foregroundStyle(Palette.muted)
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { close() }
    }

    private func confirm() {
        let action = request.action
        let choiceAction = request.choiceAction
        let choice = picked
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        let written = noteOpen && !trimmed.isEmpty ? trimmed : nil
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) {
            close()
            if let choiceAction { choiceAction(choice, written) } else { action() }
        }
    }
}


/// The Pro badge: a soft brand-green tint, a green sparkle and "Pro". Shape chosen by Yves on 4 Nov 2026 (options 4 and 6);
/// he moved it from gold to the brand green the same day because gold read like a warning.
/// Flat, no gradient. Use `large` on the Plan card, the default on rows and in the menu bar panel.
struct ProBadge: View {
    var large = false

    var body: some View {
        HStack(spacing: large ? 5 : 3) {
            HugeIcon("hi-sparkles", size: large ? 13 : 10)
            Text("Pro").font(.geist(large ? 13 : 10.5, .semibold))
        }
        .foregroundStyle(Palette.accentText)
        .padding(.horizontal, large ? 11 : 7)
        .frame(height: large ? 26 : 19)
        .background(Capsule().fill(Palette.accentSoft))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Pro")
    }
}
