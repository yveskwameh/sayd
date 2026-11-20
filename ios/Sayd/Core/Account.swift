import Foundation

/// The plan and this week's words, from the server (/v1/me and every transcribe or chat reply). A port of Android's
/// Account.kt: the server counts the week's cloud words and Free's taste of Pro, so they follow the account.
@MainActor
final class Account {
    static let shared = Account()
    static let freeCloudWords = 4_000
    static let weeklyProTaste = 1_000

    var name: String?
    var id: String?
    var plan = "free"
    var cloudWords = 0
    /// Free's Pro words left this week. Nil until the server has said.
    var tasteLeft: Int?
    /// True once the server has told us the plan in this run (not just the Free default).
    var known = false
    /// Called after every change, so SaydState redraws.
    var changed: () -> Void = {}

    var isPro: Bool { plan != "free" }
    var planTitle: String { plan == "pro" ? "Pro" : plan == "founder" ? "Founding member" : "Free" }
    var cloudLeft: Int { max(0, Self.freeCloudWords - cloudWords) }
    var limitReached: Bool { !isPro && cloudWords >= Self.freeCloudWords }
    private var tasting: Bool { (tasteLeft ?? Self.weeklyProTaste) > 0 }
    var richPidgin: Bool { isPro || tasting }
    func allows(_ mode: String) -> Bool { isPro || mode == "instant" || mode == "pidgin" || tasting }

    func apply(_ reply: [String: Any]) {
        if let u = reply["user"] as? [String: Any] {
            if let n = u["name"] as? String { name = n }
            if let i = u["id"] as? String, !i.isEmpty { id = i }
        }
        if let p = reply["plan"] as? [String: Any] { plan = p["plan"] as? String ?? "free"; known = true }
        applyUsage(reply["usage"] as? [String: Any])
    }

    func applyUsage(_ usage: [String: Any]?) {
        guard let usage else { return }
        if let w = usage["words"] as? Int { cloudWords = w }
        if let t = usage["taste"] as? [String: Any] { tasteLeft = t["left"] as? Int }
        changed()
    }

    func forget() {
        name = nil; id = nil; plan = "free"; cloudWords = 0; tasteLeft = nil; known = false
        changed()
    }
}
