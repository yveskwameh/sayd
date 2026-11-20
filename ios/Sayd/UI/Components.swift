import SwiftUI

/// A Hugeicons image from the asset catalog (hi_mic, hi_home and so on), tinted. Always paired with a word nearby.
struct Hi: View {
    let name: String
    let tint: Color
    var size: CGFloat = 20
    init(_ name: String, _ tint: Color, _ size: CGFloat = 20) { self.name = name; self.tint = tint; self.size = size }
    var body: some View {
        Image(name).renderingMode(.template).resizable().scaledToFit()
            .frame(width: size, height: size).foregroundStyle(tint).accessibilityHidden(true)
    }
}

/// Small uppercase label above a group, like "THIS WEEK".
struct Label2: View {
    @Environment(\.c) var c
    let text: String
    var color: Color?
    init(_ text: String, color: Color? = nil) { self.text = text; self.color = color }
    var body: some View {
        Text(text.uppercased()).font(.geist(12, .semibold)).tracking(0.48).foregroundStyle(color ?? c.muted)
    }
}

/// The Sayd logo: "say" in ink and the "d" with its dot in green, two layers like Android's Wordmark.
struct Wordmark: View {
    @Environment(\.c) var c
    let color: Color
    var height: CGFloat = 22
    var accent: Color?
    var body: some View {
        ZStack {
            Image("sayd_logo_ink").renderingMode(.template).resizable().scaledToFit().foregroundStyle(color)
            Image("sayd_logo_accent").renderingMode(.template).resizable().scaledToFit().foregroundStyle(accent ?? c.accent)
        }
        .frame(height: height)
        .accessibilityElement().accessibilityLabel("Sayd")
    }
}

/// A press that shrinks the element a little (transform only), Android's Modifier.tap. No system highlight.
struct TapStyle: ButtonStyle {
    var scale: CGFloat = 0.96
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.contentShape(Rectangle())
            .scaleEffect(configuration.isPressed ? scale : 1)
            .animation(.springy(0.6, 600), value: configuration.isPressed)
    }
}

extension View {
    /// Makes anything a button with Sayd's press (no default control look).
    @ViewBuilder
    func tap(_ label: String? = nil, scale: CGFloat = 0.96, _ action: @escaping () -> Void) -> some View {
        let button = Button(action: action) { self }.buttonStyle(TapStyle(scale: scale))
        if let label { button.accessibilityLabel(label) } else { button }
    }

    /// The desktop's card: surface colour with a hairline border.
    func surfaceCard(_ c: SaydColors, radius: CGFloat = 20) -> some View {
        self.background(c.surface, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(c.line, lineWidth: 1))
    }

    /// A card with a fill, used for tiles and the Recent stack.
    func card(_ fill: Color, radius: CGFloat = 22) -> some View {
        self.background(fill, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

/// The one big button on a card or screen.
struct PrimaryButton: View {
    @Environment(\.c) var c
    let text: String
    var icon: String?
    var fill: Color?
    var ink: Color?
    let action: () -> Void
    init(_ text: String, icon: String? = nil, fill: Color? = nil, ink: Color? = nil, action: @escaping () -> Void) {
        self.text = text; self.icon = icon; self.fill = fill; self.ink = ink; self.action = action
    }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Hi(icon, ink ?? c.onAccent, 18) }
                Text(text).font(.geist(15, .semibold)).foregroundStyle(ink ?? c.onAccent)
            }
            .padding(.horizontal, 22)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(fill ?? c.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(TapStyle())
    }
}

struct TextLink: View {
    @Environment(\.c) var c
    let text: String
    var color: Color?
    var icon: String?
    let action: () -> Void
    init(_ text: String, color: Color? = nil, icon: String? = nil, action: @escaping () -> Void) {
        self.text = text; self.color = color; self.icon = icon; self.action = action
    }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { Hi(icon, color ?? c.accentText, 18) }
                Text(text).font(.geist(14, .semibold)).foregroundStyle(color ?? c.accentText)
            }
            .padding(.horizontal, 4).frame(minHeight: 44)
        }
        .buttonStyle(TapStyle())
    }
}

/// Polish, Instant, Structure, Pidgin. A sunken tray with the pick raised, sliding on a spring. Dark on the talk screen.
struct StylePill: View {
    let mode: String
    var dark = false
    let onPick: (String) -> Void
    var body: some View {
        Segmented(options: Writer.modes.map(Writer.shortTitle), selected: max(0, Writer.modes.firstIndex(of: mode) ?? 0),
                  dark: dark, labelPrefix: "Write in ") { onPick(Writer.modes[$0]) }
    }
}

struct Segmented: View {
    @Environment(\.c) var c
    let options: [String]
    let selected: Int
    var dark = false
    var labelPrefix = ""
    let onPick: (Int) -> Void
    var body: some View {
        GeometryReader { g in
            let w = g.size.width / CGFloat(options.count)
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 11, style: .continuous)
                    .fill(dark ? c.heroAccent : c.surface)
                    .frame(width: w, height: 44)
                    .offset(x: w * CGFloat(selected))
                    .animation(.springy(0.7, 420), value: selected)
                HStack(spacing: 0) {
                    ForEach(options.indices, id: \.self) { i in
                        let on = i == selected
                        Text(options[i]).lineLimit(1)
                            .font(.geist(13.5, on ? .semibold : .medium))
                            .foregroundStyle(on ? (dark ? c.onHeroAccent : c.ink) : (dark ? c.onHeroMuted : c.muted))
                            .frame(width: w, height: 44)
                            .tap(labelPrefix + options[i]) { onPick(i) }
                            .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
            }
        }
        .frame(height: 44)
        .padding(4)
        .background(dark ? Color.white.opacity(0.1) : c.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

/// A row of word blocks (Sayd's pattern).
struct WordRow: View {
    @Environment(\.c) var c
    let blocks: [(CGFloat, Bool)]
    var base: Color?
    var lit: Color?
    var height: CGFloat = 9
    var body: some View {
        HStack(spacing: 4) {
            ForEach(blocks.indices, id: \.self) { i in
                RoundedRectangle(cornerRadius: 3).fill(blocks[i].1 ? (lit ?? c.heroAccent) : (base ?? c.heroFaint))
                    .frame(width: blocks[i].0, height: height)
            }
        }
    }
}

/// Word blocks for a line of text: one block per word, width from the word's length, longer words lit.
func blocksFor(_ text: String, max: Int = 9) -> [(CGFloat, Bool)] {
    text.split(whereSeparator: \.isWhitespace).prefix(max).map { w in
        let n = w.trimmingCharacters(in: .alphanumerics.inverted).count
        return (min(34, Swift.max(8, 6 + CGFloat(n) * 3.4)), n >= 7)
    }
}

/// Home, History and Settings in one pill with a sliding highlight. The mic sits apart on the right.
struct Dock: View {
    @Environment(\.c) var c
    let tab: Tab
    let onTab: (Tab) -> Void
    private let items: [(Tab, String, String)] = [(.home, "hi_home", "Home"), (.history, "hi_history", "History"), (.settings, "hi_settings", "Settings")]
    var body: some View {
        GeometryReader { g in
            let w = g.size.width / 3
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 26, style: .continuous).fill(c.accentSoft)
                    .frame(width: w, height: 52)
                    .offset(x: w * CGFloat(items.firstIndex { $0.0 == tab } ?? 0))
                    .animation(.springy(0.7, 420), value: tab)
                HStack(spacing: 0) {
                    ForEach(items, id: \.0) { t, icon, label in
                        let on = t == tab
                        VStack(spacing: 2) {
                            Hi(icon, on ? c.accentText : c.muted, 20)
                            Text(label).font(.geist(11.5, on ? .semibold : .medium)).foregroundStyle(on ? c.accentText : c.muted)
                        }
                        .frame(width: w, height: 52)
                        .tap("Open \(label)") { onTab(t) }
                        .accessibilityAddTraits(on ? [.isSelected, .isButton] : .isButton)
                    }
                }
            }
        }
        .frame(height: 52)
        .padding(6)
        .background(c.surface, in: Capsule())
        .overlay(Capsule().strokeBorder(c.line, lineWidth: 1))
    }
}

struct MicButton: View {
    @Environment(\.c) var c
    let onDark: Bool
    let action: () -> Void
    var body: some View {
        Hi("hi_mic", onDark ? c.onHeroAccent : c.onAccent, 26)
            .frame(width: 64, height: 64)
            .background(onDark ? c.heroAccent : c.accent, in: Circle())
            .tap("Talk to Sayd", scale: 0.9, action)
    }
}

/// A brand pattern tiled faintly behind a deep green screen ("said" on setup, "spoken rings" on sign-in and talk).
struct BrandPattern: View {
    let name: String
    let tileWidth: CGFloat
    let opacity: Double
    var body: some View {
        GeometryReader { g in
            let img = UIImage(named: name)
            let ratio = img.map { $0.size.height / max(1, $0.size.width) } ?? 1
            let th = tileWidth * ratio
            let cols = Int(ceil(g.size.width / tileWidth)), rows = Int(ceil(g.size.height / th))
            Canvas { ctx, _ in
                guard img != nil else { return }
                let resolved = ctx.resolve(Image(name))
                for r in 0..<max(rows, 1) {
                    for col in 0..<max(cols, 1) {
                        ctx.draw(resolved, in: CGRect(x: CGFloat(col) * tileWidth, y: CGFloat(r) * th, width: tileWidth, height: th))
                    }
                }
            }
            .opacity(opacity)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .drawingGroup()
    }
}
