import AppKit
import ApplicationServices

/// A website you're dictating into, like Gmail in Chrome.
struct Site: Equatable {
    let name: String
    let domain: String
    /// A logo that ships with Sayd, for the sites people dictate into most.
    var logo: String? = nil
}

/// Works out which website is in front when a browser is the front app,
/// so the pill, History and per-app styles show Gmail or Notion instead of Chrome.
enum Sites {
    static let browsers: Set<String> = [
        "com.google.Chrome", "com.google.Chrome.beta", "com.apple.Safari", "company.thebrowser.Browser",
        "company.thebrowser.dia", "com.brave.Browser", "com.microsoft.edgemac", "org.mozilla.firefox",
        "com.operasoftware.Opera", "com.vivaldi.Vivaldi", "ai.perplexity.comet", "app.zen-browser.zen",
    ]

    /// Sites Sayd knows by name. `titles` are words that show in the tab title.
    private static let known: [(titles: [String], site: Site)] = [
        (["gmail"], Site(name: "Gmail", domain: "mail.google.com", logo: "site-gmail")),
        (["google docs"], Site(name: "Google Docs", domain: "docs.google.com")),
        (["google sheets"], Site(name: "Google Sheets", domain: "sheets.google.com")),
        (["outlook"], Site(name: "Outlook", domain: "outlook.live.com")),
        (["slack"], Site(name: "Slack", domain: "app.slack.com", logo: "site-slack")),
        (["whatsapp"], Site(name: "WhatsApp", domain: "web.whatsapp.com", logo: "site-whatsapp")),
        (["chatgpt"], Site(name: "ChatGPT", domain: "chatgpt.com", logo: "site-chatgpt")),
        (["- claude", "claude.ai"], Site(name: "Claude", domain: "claude.ai", logo: "site-claude")),
        (["| notion", "- notion"], Site(name: "Notion", domain: "notion.so")),
        (["linkedin"], Site(name: "LinkedIn", domain: "linkedin.com")),
        (["/ x", " on x:"], Site(name: "X", domain: "x.com")),
        (["– figma", "- figma"], Site(name: "Figma", domain: "figma.com")),
        (["| linear", "- linear"], Site(name: "Linear", domain: "linear.app")),
        (["· github", "- github"], Site(name: "GitHub", domain: "github.com")),
        (["| discord", "discord |"], Site(name: "Discord", domain: "discord.com")),
        (["telegram"], Site(name: "Telegram", domain: "web.telegram.org")),
        (["messenger"], Site(name: "Messenger", domain: "messenger.com")),
        (["| upwork", "- upwork"], Site(name: "Upwork", domain: "upwork.com")),
        (["| webflow", "- webflow", "webflow designer"], Site(name: "Webflow", domain: "webflow.com")),
        (["| framer", "- framer"], Site(name: "Framer", domain: "framer.com")),
        (["- youtube"], Site(name: "YouTube", domain: "youtube.com")),
        (["google search"], Site(name: "Google", domain: "google.com")),
    ]

    static func logo(forDomain domain: String) -> String? {
        known.first { $0.site.domain == domain }?.site.logo
    }

    /// The site in the browser's front window. Uses the page address when the browser shares it
    /// (Safari does), otherwise the tab title. Needs Accessibility, which Sayd already has.
    static func current(pid: pid_t) -> Site? {
        let app = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app, 0.15)
        var windowRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute as CFString, &windowRef) == .success,
              let windowRef, CFGetTypeID(windowRef) == AXUIElementGetTypeID() else { return nil }
        let window = windowRef as! AXUIElement

        var document: CFTypeRef?
        if AXUIElementCopyAttributeValue(window, kAXDocumentAttribute as CFString, &document) == .success,
           let address = document as? String, let host = URL(string: address)?.host {
            return site(forHost: host)
        }
        var title: CFTypeRef?
        if AXUIElementCopyAttributeValue(window, kAXTitleAttribute as CFString, &title) == .success,
           let text = title as? String {
            return site(forTitle: text)
        }
        return nil
    }

    static func site(forHost host: String) -> Site? {
        let bare = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        guard !bare.isEmpty, bare != "newtab", !bare.hasSuffix(".local") else { return nil }
        if let match = known.first(where: { bare == $0.site.domain || bare.hasSuffix("." + $0.site.domain) }) {
            return match.site
        }
        // Any other site: name it from its address, "example.com" becomes "Example".
        let parts = bare.split(separator: ".")
        let main = parts.count >= 2 ? parts[parts.count - 2] : parts.first ?? Substring(bare)
        return Site(name: main.prefix(1).uppercased() + main.dropFirst(), domain: bare)
    }

    static func site(forTitle title: String) -> Site? {
        let lower = title.lowercased()
        return known.first { entry in entry.titles.contains { lower.contains($0) } }?.site
    }
}

/// Website icons: Sayd's own logos for the top sites, otherwise the site's icon,
/// fetched once from the site itself and kept on this Mac.
@MainActor
enum SiteIcons {
    private static var cache: [String: NSImage] = [:]
    private static var fetching: Set<String> = []

    private static var folder: URL {
        let url = Store.folder.appendingPathComponent("SiteIcons", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func icon(domain: String, logo: String?) -> NSImage? {
        if let logo, let image = NSImage(named: logo) { return image }
        if let hit = cache[domain] { return hit }
        let file = folder.appendingPathComponent("\(domain).png")
        if let image = NSImage(contentsOf: file) {
            cache[domain] = image
            return image
        }
        fetch(domain, to: file)
        return nil
    }

    private static func fetch(_ domain: String, to file: URL) {
        guard !fetching.contains(domain) else { return }
        fetching.insert(domain)
        Task.detached(priority: .utility) {
            for path in ["/apple-touch-icon.png", "/apple-touch-icon-precomposed.png", "/favicon.ico"] {
                guard let url = URL(string: "https://\(domain)\(path)"),
                      let result = try? await URLSession.shared.data(from: url),
                      (result.1 as? HTTPURLResponse)?.statusCode == 200,
                      let image = NSImage(data: result.0), image.size.width >= 16,
                      let tiff = image.tiffRepresentation,
                      let bitmap = NSBitmapImageRep(data: tiff),
                      let png = bitmap.representation(using: .png, properties: [:]) else { continue }
                try? png.write(to: file)
                return
            }
        }
    }
}
