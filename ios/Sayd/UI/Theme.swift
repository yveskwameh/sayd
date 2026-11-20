import SwiftUI

/// The Evergreen colour system, the same values as Android's Theme.kt, the Mac's Palette and Windows,
/// with a light and a dark set. `hero` is the deep green panel (setup, the talk screen, History).
struct SaydColors {
    let bg, surface, sunken, line, ink, muted: Color
    let accent, accentSoft, accentText, onAccent: Color
    let hero, onHero, onHeroMuted, heroAccent, onHeroAccent, heroWaiting, heroFaint: Color
    /// The streak flame. Icons only.
    let fire: Color
    /// Destructive buttons (Sign out, Delete) and the text on them.
    let record, onRecord: Color
    let isDark: Bool

    static let light = SaydColors(
        bg: .hex(0xF7FAF7), surface: .hex(0xFFFFFF), sunken: .hex(0xEDF3EE), line: .hex(0xDFE8E1),
        ink: .hex(0x0F1A14), muted: .hex(0x4F5F56),
        accent: .hex(0x14804A), accentSoft: .hex(0xDDF3E5), accentText: .hex(0x126B3E), onAccent: .hex(0xFFFFFF),
        hero: .hex(0x0F3D25), onHero: .hex(0xFFFFFF), onHeroMuted: .hex(0xA7BDB0),
        heroAccent: .hex(0x4ADE80), onHeroAccent: .hex(0x08130C), heroWaiting: .hex(0x7F9A8B), heroFaint: .white.opacity(0.28),
        fire: .hex(0xEA580C), record: .hex(0xCD2B31), onRecord: .hex(0xFFFFFF), isDark: false)

    static let dark = SaydColors(
        bg: .hex(0x09100C), surface: .hex(0x101913), sunken: .hex(0x16231A), line: .hex(0x223127),
        ink: .hex(0xEEF6F0), muted: .hex(0x9DB1A4),
        accent: .hex(0x4ADE80), accentSoft: .hex(0x13301F), accentText: .hex(0x6EE7A0), onAccent: .hex(0x08130C),
        hero: .hex(0x12301F), onHero: .hex(0xEEF6F0), onHeroMuted: .hex(0xB9CDC0),
        heroAccent: .hex(0x4ADE80), onHeroAccent: .hex(0x08130C), heroWaiting: .hex(0x8FAA9B), heroFaint: .white.opacity(0.28),
        fire: .hex(0xFB923C), record: .hex(0xFF6369), onRecord: .hex(0x08130C), isDark: true)
}

extension Color {
    static func hex(_ v: UInt32) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

private struct ColorsKey: EnvironmentKey { static let defaultValue = SaydColors.light }
extension EnvironmentValues {
    /// The current colours: c.ink, c.accent, c.hero and so on.
    var c: SaydColors {
        get { self[ColorsKey.self] }
        set { self[ColorsKey.self] = newValue }
    }
}

/// Geist and Geist Serif, the same files as Android and the Mac. Sizes are Android's sp, which match iOS points.
enum SaydWeight { case regular, medium, semibold }

extension Font {
    static func geist(_ size: CGFloat, _ weight: SaydWeight = .regular) -> Font {
        let name = switch weight {
        case .regular: "Geist-Regular"
        case .medium: "Geist-Medium"
        case .semibold: "Geist-SemiBold"
        }
        return .custom(name, size: size)
    }
    static func serif(_ size: CGFloat) -> Font { .custom("GeistSerif-Regular", size: size) }
}

extension View {
    /// Geist text in one call: `.sayd(15, c.ink, .semibold)`. `line` is Android's lineHeight in points.
    func sayd(_ size: CGFloat, _ color: Color, _ weight: SaydWeight = .regular, serif: Bool = false, line: CGFloat? = nil) -> some View {
        self.font(serif ? .serif(size) : .geist(size, weight))
            .foregroundStyle(color)
            .lineSpacing(line.map { max(0, $0 - size * 1.2) } ?? 0)
    }
}

/// Springs for things that move into place (cards, pills, indicators), Android's springy(). Reduce Motion snaps.
extension Animation {
    static func springy(_ bounce: Double = 0.72, _ stiffness: Double = 380) -> Animation {
        .interpolatingSpring(stiffness: stiffness, damping: 2 * bounce * stiffness.squareRoot())
    }
    /// Eased reveals (the flood, History opening), Android's smooth().
    static func smooth(_ ms: Double = 450) -> Animation { .timingCurve(0.2, 0.8, 0.2, 1, duration: ms / 1000) }
}

/// Runs an animation unless Reduce Motion is on, then it snaps, like Android's LocalReduceMotion.
func animate(_ animation: Animation, _ body: () -> Void) {
    if UIAccessibility.isReduceMotionEnabled { body() } else { withAnimation(animation, body) }
}
