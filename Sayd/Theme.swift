import AppKit
import CoreText
import SwiftUI

// MARK: - Colours

/// The Evergreen colour system. Every colour has a light and a dark value,
/// and switches automatically with the app's appearance.
enum Palette {
    static let bg = dynamic(light: 0xF7FAF7, dark: 0x09100C)
    static let surface = dynamic(light: 0xFFFFFF, dark: 0x101913)
    static let sunken = dynamic(light: 0xEDF3EE, dark: 0x16231A)
    static let line = dynamic(light: 0xDFE8E1, dark: 0x223127)
    static let ink = dynamic(light: 0x0F1A14, dark: 0xEEF6F0)
    static let muted = dynamic(light: 0x4F5F56, dark: 0x9DB1A4)

    static let accent = dynamic(light: 0x14804A, dark: 0x4ADE80)
    static let accentSoft = dynamic(light: 0xDDF3E5, dark: 0x13301F)
    static let accentText = dynamic(light: 0x126B3E, dark: 0x6EE7A0)
    static let onAccent = dynamic(light: 0xFFFFFF, dark: 0x08130C)

    /// Deep green panels, like the weekly recap.
    static let hero = dynamic(light: 0x0F3D25, dark: 0x14532D)

    // Shared gamification and status colours.
    static let fire = dynamic(light: 0xEA580C, dark: 0xFB923C)
    static let gold = dynamic(light: 0xB7791F, dark: 0xFACC15)
    /// Soft gold behind the Pro badge.
    static let goldSoft = dynamic(light: 0xFBF1DC, dark: 0x33290A)
    static let record = dynamic(light: 0xE5484D, dark: 0xFF6369)
    static let warnText = dynamic(light: 0xB42318, dark: 0xFF8A80)
    static let warnBg = dynamic(light: 0xFDECEA, dark: 0x3A1714)

    // The floating pill.
    static let pill = dynamic(light: 0xFFFFFF, dark: 0x16231A)
    static let pillLine = dynamic(light: 0xDFE8E1, dark: 0x2A3B30)
    static let pillSunken = dynamic(light: 0xEDF3EE, dark: 0x22322A)

    private static func dynamic(light: UInt32, dark: UInt32) -> Color {
        Color(nsColor: NSColor(name: nil) { appearance in
            let isDark = appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            return NSColor(hex: isDark ? dark : light)
        })
    }
}

extension NSColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(
            srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: alpha
        )
    }
}

// MARK: - Fonts

/// Geist for everything, Geist Serif for big headings. Both ship inside the app.
enum Typeface {
    /// Registers the bundled fonts once, at launch.
    static func register() {
        guard let folder = Bundle.main.resourceURL,
              let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil) else { return }
        for case let url as URL in files where url.pathExtension.lowercased() == "ttf" {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }
}

extension Font {
    /// Geist at a given size and weight.
    static func geist(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name: String
        switch weight {
        case .bold, .heavy, .black: name = "Geist-Bold"
        case .semibold: name = "Geist-SemiBold"
        case .medium: name = "Geist-Medium"
        default: name = "Geist-Regular"
        }
        return .custom(name, size: size)
    }

    /// Geist Serif, for page titles and big moments.
    static func serif(_ size: CGFloat) -> Font {
        .custom("GeistSerif-Regular", size: size)
    }
}

// MARK: - Appearance

/// Light, Dark, or follow the Mac.
enum AppearanceMode: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }

    var title: String {
        switch self {
        case .system: return "Match my Mac"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }

    var icon: String {
        switch self {
        case .system: return "hi-computer"
        case .light: return "hi-sun"
        case .dark: return "hi-moon"
        }
    }

    static var saved: AppearanceMode {
        AppearanceMode(rawValue: UserDefaults.standard.string(forKey: "appearance") ?? "") ?? .system
    }

    /// Applies the mode to every window, the pill and the menu.
    @MainActor
    func apply() {
        UserDefaults.standard.set(rawValue, forKey: "appearance")
        switch self {
        case .system: NSApp.appearance = nil
        case .light: NSApp.appearance = NSAppearance(named: .aqua)
        case .dark: NSApp.appearance = NSAppearance(named: .darkAqua)
        }
    }
}

// MARK: - Icons

/// A Hugeicons icon from the asset catalog, tinted with the current text colour.
struct HugeIcon: View {
    let name: String
    var size: CGFloat = 16

    init(_ name: String, size: CGFloat = 16) {
        self.name = name
        self.size = size
    }

    var body: some View {
        Image(name)
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
    }
}
