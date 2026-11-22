import AppKit
import Foundation
import Network

/// Feedback and review moments, the same as Android build 22 (Yves, 22 Nov 2026). The screens are in
/// FeedbackViews.swift, the thumbs on the pill in OverlayController. Everything goes to POST /v1/feedback (backend
/// feedback.ts): the admin dashboard's Feedback page, and an email to hello@getsayd.xyz when it has words or ticks.
/// A dictation's text is never sent, only its style and app, unless the person types it into the box themselves.
///
/// The week question ("How was this week with Sayd?") is asked only at a success moment, when Sayd's window opens:
///   - the 10th dictation that went through, and the 50th
///   - a 7-day streak
///   - the first week on Pro
/// and never within a day of a failed dictation, never twice within 14 days, and never again for 90 days after Great.
/// Great opens the review page when Sayd has one (Feedback.reviewURL). Okay and Not good open the feedback sheet.
@MainActor
enum Feedback {
    private static let day: TimeInterval = 24 * 3600
    private static let defaults = UserDefaults.standard

    /// Where the person was when they gave it, as the backend names it.
    enum Source: String { case week, thumbs, sheet, failed, pro, settings }

    /// The tick chips, the backend's REASONS keys, in the order the sheet shows them. "key" is the computer apps'
    /// own chip, where Android has "The talk tab".
    static let reasons: [(key: String, label: String)] = [
        ("words", "Words came out wrong"),
        ("slow", "Too slow"),
        ("key", "The talk key"),
        ("pidgin", "Pidgin"),
        ("price", "Price of Pro"),
        ("other", "Something else"),
    ]

    /// Where Great and Rate Sayd send people for a public review (Yves, 22 Nov 2026: a store review where there is
    /// one, otherwise a public review page). The Mac has no store, so this stays empty until Sayd has a review page
    /// (Product Hunt after launch). While it's empty, Great just says thank you and Rate Sayd is hidden.
    static let reviewURL: URL? = nil

    // MARK: Sending

    private struct Reply: Decodable { let id: String }

    /// Sends it. Returns nil when it went through, or a message for people. `details` is the "Include app details"
    /// switch: version, Mac model and the last error, never the person's words.
    @discardableResult
    static func send(_ source: Source, answer: String? = nil, reasons: [String] = [], message: String = "",
                     style: String? = nil, app: String? = nil, details: Bool = true, reviewed: Bool = false) async -> String? {
        guard Account.shared.user != nil else { return "Sign in to send feedback." }
        var body: [String: Any] = ["source": source.rawValue, "details": details]
        if let answer { body["answer"] = answer }
        if !reasons.isEmpty { body["reasons"] = reasons }
        let text = message.trimmingCharacters(in: .whitespacesAndNewlines)
        if !text.isEmpty { body["message"] = String(text.prefix(2000)) }
        if let style { body["style"] = style }
        if let app { body["app"] = app }
        if details, let last = lastError { body["lastError"] = last }
        if reviewed { body["reviewed"] = true }
        do {
            let _: Reply = try await SaydAPI.send("/v1/feedback", json: body)
            Telemetry.count("feedback", source.rawValue)
            return nil
        } catch let error as SaydAPI.APIError {
            return error.localizedDescription
        } catch {
            return Net.online ? "Sayd's server didn't take it. Try again in a moment."
                              : "No internet connection. Check your Wi-Fi, then try again."
        }
    }

    // MARK: The week question

    /// The success moment to ask about now, or nil. Marks nothing: call `asked` once the question is on screen.
    static func momentNow(streak: Int, isPro: Bool, dictations: Int) -> String? {
        guard Account.shared.user != nil else { return nil }
        let now = Date().timeIntervalSince1970
        if now - lastFailureAt < day { return nil }
        let last = defaults.double(forKey: "feedback.weekAskedAt")
        if now - last < 14 * day { return nil }
        let used = Set(defaults.stringArray(forKey: "feedback.moments") ?? [])
        if used.contains("great") && now - last < 90 * day { return nil }
        // First week on Pro: remember the first day this Mac saw Pro.
        var proSince = defaults.double(forKey: "feedback.proSince")
        if isPro && proSince == 0 { proSince = now; defaults.set(now, forKey: "feedback.proSince") }
        if !isPro { proSince = 0; defaults.set(0.0, forKey: "feedback.proSince") }
        let good = goodCount(seed: dictations)
        if good >= 10 && !used.contains("good10") { return "good10" }
        if streak >= 7 && !used.contains("streak7") { return "streak7" }
        if isPro && proSince > 0 && now - proSince >= 7 * day && !used.contains("proWeek") { return "proWeek" }
        if good >= 50 && !used.contains("good50") { return "good50" }
        return nil
    }

    static func asked(_ moment: String) {
        defaults.set(Date().timeIntervalSince1970, forKey: "feedback.weekAskedAt")
        use(moment)
    }

    /// Someone said Great: no week question for 90 days.
    static func saidGreat() { use("great") }

    private static func use(_ moment: String) {
        var used = defaults.stringArray(forKey: "feedback.moments") ?? []
        if !used.contains(moment) { used.append(moment) }
        defaults.set(used, forKey: "feedback.moments")
    }

    // MARK: Counts

    /// Dictations that went through on this Mac. Starts from the history the first time, so people who already
    /// use Sayd aren't counted from zero.
    static func goodCount(seed: Int) -> Int {
        if defaults.object(forKey: "feedback.good") == nil { defaults.set(seed, forKey: "feedback.good") }
        return defaults.integer(forKey: "feedback.good")
    }

    static func dictationWentThrough(seed: Int) {
        defaults.set(goodCount(seed: seed) + 1, forKey: "feedback.good")
    }

    /// A dictation didn't go through: no week question for a day, and the reason goes with "Include app details".
    static func noteFailure(_ reason: String) {
        defaults.set(Date().timeIntervalSince1970, forKey: "feedback.lastFailureAt")
        defaults.set(String(reason.prefix(80)), forKey: "feedback.lastError")
    }

    static var lastFailureAt: TimeInterval { defaults.double(forKey: "feedback.lastFailureAt") }
    static var lastError: String? { defaults.string(forKey: "feedback.lastError") }

    /// Thumbs on the pill after a paste: about 1 in 10 dictations, never two in a row, and not in the first three.
    /// Developer, Testing sets `thumbsNext` so the next paste asks.
    static func thumbsNow(dictations: Int) -> Bool {
        if defaults.bool(forKey: "feedback.thumbsNext") {
            defaults.set(false, forKey: "feedback.thumbsNext")
            defaults.set(0, forKey: "feedback.sinceThumbs")
            return true
        }
        if goodCount(seed: dictations) < 3 { return false }
        let n = defaults.integer(forKey: "feedback.sinceThumbs") + 1
        let ask = n >= 10 || (n >= 4 && Double.random(in: 0..<1) < 0.1)
        defaults.set(ask ? 0 : n, forKey: "feedback.sinceThumbs")
        return ask
    }

    // MARK: Review

    /// Great, or Rate Sayd: opens the review page when there is one. Returns whether it opened.
    @discardableResult
    static func openReview() -> Bool {
        guard let reviewURL else { return false }
        NSWorkspace.shared.open(reviewURL)
        return true
    }
}

/// The screens of the feedback flow, shown over Sayd's window (FeedbackHost).
enum FeedbackSheet: Equatable {
    /// The week question. `start` is the answer already picked (Great when it opens, or the one picked before Back).
    case week(moment: String, start: String = "great")
    /// The feedback sheet. `fromWeek` is set when it came from the week question, so Back goes there.
    case tell(source: Feedback.Source, answer: String? = nil, style: String? = nil, app: String? = nil, fromWeek: String? = nil)
    case thanks
}

/// Whether this Mac has a working internet connection, so a failure can say "check your connection" instead of
/// blaming Sayd's server.
final class Net {
    private static let monitor: NWPathMonitor = {
        let m = NWPathMonitor()
        m.pathUpdateHandler = { path in lock.lock(); satisfied = path.status == .satisfied; lock.unlock() }
        m.start(queue: DispatchQueue(label: "sayd.net"))
        return m
    }()
    private static let lock = NSLock()
    private static var satisfied = true

    /// Starts watching (call once at launch, so the answer is ready when a dictation fails).
    static func start() { _ = monitor }

    static var online: Bool {
        _ = monitor
        lock.lock(); defer { lock.unlock() }
        return satisfied
    }
}
