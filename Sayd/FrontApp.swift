import AppKit

/// The app you are dictating into, with its real icon.
///
/// macOS hands us the exact icon from the app installed on this Mac, so every app shows its own
/// logo (Slack, Claude, Cursor, anything) and nothing has to ship inside Sayd.
/// Apps without an icon fall back to a neutral tile.
struct FrontApp: Equatable {
    let name: String
    let bundleID: String?
    let icon: NSImage?

    /// Reads whichever app is in front right now. Ignores Sayd itself.
    /// In a browser, it's the website instead (Gmail, Notion...), with a "site:" ID like "site:mail.google.com",
    /// so websites get their own icon, their own place in History and their own writing style.
    @MainActor
    static func current() -> FrontApp? {
        guard let app = NSWorkspace.shared.frontmostApplication,
              app.bundleIdentifier != Bundle.main.bundleIdentifier else { return nil }
        let icon = app.icon ?? app.bundleURL.map { NSWorkspace.shared.icon(forFile: $0.path) }
        if let id = app.bundleIdentifier, Sites.browsers.contains(id), Permissions.accessibilityGranted,
           let site = Sites.current(pid: app.processIdentifier) {
            let siteIcon = SiteIcons.icon(domain: site.domain, logo: site.logo)
            return FrontApp(name: site.name, bundleID: "site:\(site.domain)", icon: siteIcon ?? icon)
        }
        return FrontApp(name: app.localizedName ?? "this app", bundleID: app.bundleIdentifier, icon: icon)
    }

    static func == (lhs: FrontApp, rhs: FrontApp) -> Bool {
        lhs.bundleID == rhs.bundleID && lhs.name == rhs.name
    }
}
