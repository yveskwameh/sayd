import AppKit
import Combine
import Foundation

/// Who is signed in, which plan they're on, and how many cloud words they've used this week.
///
/// Until Sayd's backend (Cloudflare Worker + D1) exists, this is a stand-in that lives on this Mac:
/// sign-in doesn't call Google or send an email, and the plan is switched by hand in
/// Settings, Plan and account, Test mode. The screens and the rules (4,000 cloud words a week,
/// private mode after that, Pro unlocks) are the real ones, so only this file changes later.
@MainActor
final class Account: ObservableObject {
    static let shared = Account()

    /// True while there is no backend. Shows the Test mode controls and the test-mode notes.
    static let isTestMode = true

    /// Free plan: cloud words per week. Resets every Monday.
    static let weeklyCloudWords = 4_000

    enum Method: String, Codable {
        case google, email
        var title: String { self == .google ? "Google" : "email" }
    }

    enum Plan: String, Codable, CaseIterable {
        case free, pro, founder
        var title: String {
            switch self {
            case .free: return "Free"
            case .pro: return "Pro"
            case .founder: return "Founding member"
            }
        }
    }

    enum Billing: String, Codable { case monthly, yearly }

    struct User: Codable, Equatable {
        var name: String
        var email: String
        var method: Method

        var initials: String {
            let parts = name.split(separator: " ").prefix(2)
            let letters = parts.compactMap(\.first).map(String.init).joined()
            return letters.isEmpty ? "S" : letters.uppercased()
        }

        /// "yves@example.com · Signed in with Google"
        var signedInLine: String {
            let how = "Signed in with \(method.title)"
            return email.isEmpty ? how : "\(email) · \(how)"
        }
    }

    enum SignInError: LocalizedError {
        case badEmail, badCode
        var errorDescription: String? {
            switch self {
            case .badEmail: return "That doesn't look like an email address."
            case .badCode: return "That code didn't work. Check it and try again."
            }
        }
    }

    @Published private(set) var user: User?
    @Published private(set) var plan: Plan
    @Published private(set) var billing: Billing
    @Published private(set) var proSince: Date?
    @Published private(set) var cloudWords: Int
    /// Shown over the main window once per week, the first time the limit is reached.
    @Published var limitSheetShowing = false

    private var weekKey: String
    private let defaults = UserDefaults.standard

    private init() {
        let d = UserDefaults.standard
        user = d.data(forKey: "account.user").flatMap { try? JSONDecoder().decode(User.self, from: $0) }
        plan = Plan(rawValue: d.string(forKey: "account.plan") ?? "") ?? .free
        billing = Billing(rawValue: d.string(forKey: "account.billing") ?? "") ?? .monthly
        proSince = d.object(forKey: "account.proSince") as? Date
        weekKey = d.string(forKey: "account.weekKey") ?? ""
        cloudWords = d.integer(forKey: "account.cloudWords")
        refreshWeek()
    }

    // MARK: State

    var signedIn: Bool { user != nil }
    var isPro: Bool { plan != .free }

    var cloudLeft: Int { max(0, Self.weeklyCloudWords - cloudWords) }
    var usedFraction: Double { min(1, Double(cloudWords) / Double(Self.weeklyCloudWords)) }

    /// Free plan and this week's cloud words are used up: Sayd works in private mode until Monday.
    /// Call `refreshWeek()` first (AppState does at the start of every dictation and when the window opens).
    var limitReached: Bool {
        !isPro && cloudWords >= Self.weeklyCloudWords
    }

    /// Whether the cloud (Whisper and cloud polishing) may be used for the next dictation.
    var canUseCloud: Bool { !limitReached }

    /// Polish, Structure and your own style settings are part of Pro. Pidgin to English and Instant stay free.
    func allows(_ mode: WritingMode) -> Bool {
        isPro || mode == .instant || mode == .pidgin
    }

    var renewsOn: Date? {
        guard isPro, plan != .founder, let proSince else { return nil }
        let step: Calendar.Component = billing == .yearly ? .year : .month
        var next = Calendar.current.date(byAdding: step, value: 1, to: proSince) ?? proSince
        while next < Date() { next = Calendar.current.date(byAdding: step, value: 1, to: next) ?? Date() }
        return next
    }

    // MARK: Weekly cloud words

    private static var isoCalendar: Calendar {
        var calendar = Calendar(identifier: .iso8601)
        calendar.timeZone = .current
        return calendar
    }

    static var currentWeekKey: String {
        let parts = isoCalendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: Date())
        return "\(parts.yearForWeekOfYear ?? 0)-\(parts.weekOfYear ?? 0)"
    }

    /// Start of next Monday, when cloud words come back.
    static var nextMonday: Date {
        let calendar = isoCalendar
        let start = calendar.startOfDay(for: Date())
        return calendar.nextDate(after: start, matching: DateComponents(weekday: 2), matchingPolicy: .nextTime) ?? start
    }

    /// Starts a fresh count when a new week has begun.
    @discardableResult
    func refreshWeek() -> Bool {
        let key = Self.currentWeekKey
        guard key != weekKey else { return false }
        weekKey = key
        cloudWords = 0
        defaults.set(key, forKey: "account.weekKey")
        defaults.set(0, forKey: "account.cloudWords")
        return true
    }

    /// Counts the words of a dictation that used the cloud. Returns true when this one used up the week.
    @discardableResult
    func addCloudWords(_ words: Int) -> Bool {
        refreshWeek()
        guard words > 0 else { return false }
        let wasUnder = cloudWords < Self.weeklyCloudWords
        cloudWords += words
        defaults.set(cloudWords, forKey: "account.cloudWords")
        let crossed = !isPro && wasUnder && cloudWords >= Self.weeklyCloudWords
        if crossed && defaults.string(forKey: "account.limitSheetWeek") != weekKey {
            defaults.set(weekKey, forKey: "account.limitSheetWeek")
            limitSheetShowing = true
        }
        return crossed
    }

    // MARK: Sign in (stand-in until the backend exists)

    /// Test mode: no Google window yet. Signs in with your Mac's name.
    func signInWithGoogle() async {
        try? await Task.sleep(for: .milliseconds(700))
        let name = NSFullUserName().isEmpty ? "Sayd user" : NSFullUserName()
        setUser(User(name: name, email: "", method: .google))
    }

    /// Test mode: no email is sent. Any 6 digits are accepted on the next step.
    func sendCode(to email: String) async throws {
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard Self.looksLikeEmail(email) else { throw SignInError.badEmail }
        try? await Task.sleep(for: .milliseconds(600))
    }

    func verify(code: String, email: String) async throws {
        try? await Task.sleep(for: .milliseconds(500))
        guard code.count == 6, code.allSatisfy(\.isNumber) else { throw SignInError.badCode }
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let local = email.split(separator: "@").first.map(String.init) ?? email
        let name = local.split(whereSeparator: { ".-_+".contains($0) })
            .map { $0.prefix(1).uppercased() + $0.dropFirst() }
            .joined(separator: " ")
        setUser(User(name: name.isEmpty ? email : name, email: email, method: .email))
    }

    func signOut() {
        user = nil
        defaults.removeObject(forKey: "account.user")
    }

    static func looksLikeEmail(_ text: String) -> Bool {
        let parts = text.split(separator: "@")
        return parts.count == 2 && parts[1].contains(".") && !parts[0].isEmpty && !text.contains(" ")
    }

    private func setUser(_ newUser: User) {
        user = newUser
        defaults.set(try? JSONEncoder().encode(newUser), forKey: "account.user")
    }

    // MARK: Plan (test mode switches it by hand; Paddle will do it later)

    func setPlan(_ newPlan: Plan, billing newBilling: Billing? = nil) {
        if newPlan != .free && plan == .free { proSince = Date() }
        if newPlan == .free { proSince = nil }
        plan = newPlan
        if let newBilling { billing = newBilling }
        defaults.set(plan.rawValue, forKey: "account.plan")
        defaults.set(billing.rawValue, forKey: "account.billing")
        defaults.set(proSince, forKey: "account.proSince")
    }

    /// Test mode helpers.
    func useUpWeek() {
        resetWeek()
        addCloudWords(Self.weeklyCloudWords)
    }

    func resetWeek() {
        cloudWords = 0
        defaults.set(0, forKey: "account.cloudWords")
        defaults.removeObject(forKey: "account.limitSheetWeek")
    }
}

extension Date {
    /// "Monday 9 November"
    var dayAndDate: String {
        let f = DateFormatter()
        f.dateFormat = "EEEE d MMMM"
        return f.string(from: self)
    }

    /// "4 December 2026"
    var longDate: String {
        let f = DateFormatter()
        f.dateFormat = "d MMMM yyyy"
        return f.string(from: self)
    }
}
