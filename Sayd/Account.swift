import AppKit
import Combine
import Foundation

/// Who is signed in, which plan they're on, and how many cloud words they've used this week.
///
/// Sign-in, the plan and the week's count come from Sayd's backend (see SaydAPI). A copy is kept on
/// this Mac so the app opens straight away and works offline; the server's numbers win when they arrive.
@MainActor
final class Account: ObservableObject {
    static let shared = Account()

    /// Free plan: cloud words per week. Resets every Monday.
    static let weeklyCloudWords = Pricing.freeCloudWords
    /// Free plan: a weekly taste of Pro (Yves, 9 Nov 2026). Polish, Structure and Pidgin written to Pro quality,
    /// for this many words a week, then Instant (and plain Pidgin) until Monday.
    static let weeklyProTaste = 1_000

    enum Method: String, Codable {
        case apple, google, email
        var title: String {
            switch self {
            case .apple: return "Apple"
            case .google: return "Google"
            case .email: return "email"
            }
        }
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

    /// "pass": Pro paid once, until serverEndsAt (3 or 12 months, nothing renews).
    enum Billing: String, Codable { case monthly, yearly, pass }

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
    /// Words written with Pro styles this week on Free (the weekly taste of Pro).
    @Published private(set) var tasteWords: Int
    /// Shown over the main window once per week, the first time the limit is reached.
    @Published var limitSheetShowing = false
    /// Renewal date from the server (Polar), when there is one.
    @Published private(set) var serverRenewsAt: Date?
    /// Pro was cancelled but runs until the end of the paid period: the day it stops (from Polar).
    @Published private(set) var serverEndsAt: Date?
    /// Founding members: their place, from 1 up to the number of founding places (from the server).
    @Published private(set) var founderSeat: Int?
    /// Pro: what this person pays each period, in cents (an earlier price stays until they're moved to a new one).
    @Published private(set) var paidCents: Int?
    /// An email sign-up still has to give their name (shown once, right after the code).
    @Published private(set) var needsName = UserDefaults.standard.bool(forKey: "account.needsName")
    /// Sayd's admins only, as the server says. Developer options can't be opened without it.
    @Published private(set) var isAdmin = UserDefaults.standard.bool(forKey: "account.isAdmin")

    /// Developer options are on and this account is an admin. Your own API keys are used only then.
    nonisolated static var developerOptionsOn: Bool {
        UserDefaults.standard.bool(forKey: "developerMode") && UserDefaults.standard.bool(forKey: "account.isAdmin")
    }
    /// The week's count from the last Whisper or polishing reply. Used so a dictation isn't counted twice.
    private var serverWords: Int?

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
        tasteWords = d.integer(forKey: "account.tasteWords")
        refreshWeek()
    }

    // MARK: State

    /// Signed in and finished: someone who still has to give their name (email sign-ups) isn't done yet.
    var signedIn: Bool { user != nil && !needsName }
    var isPro: Bool { plan != .free && !(viewAsFree && Self.developerOptionsOn) }

    /// Developer options, Testing: see Sayd as a Free account sees it (styles, the taste of Pro, Pro chips).
    /// Changes nothing on the server.
    @Published var viewAsFree = UserDefaults.standard.bool(forKey: "dev.viewAsFree") {
        didSet { UserDefaults.standard.set(viewAsFree, forKey: "dev.viewAsFree") }
    }

    /// Developer options, Testing: start this week's taste of Pro again.
    func resetTaste(used: Int = 0) {
        tasteWords = used
        defaults.set(used, forKey: "account.tasteWords")
    }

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
    /// Free gets a weekly taste: Pro styles work until this week's taste words are used.
    func allows(_ mode: WritingMode) -> Bool {
        isPro || mode == .instant || mode == .pidgin || tasteLeft > 0
    }

    /// Pro taste words left this week (Free only).
    var tasteLeft: Int { isPro ? 0 : max(0, Self.weeklyProTaste - tasteWords) }

    /// Pidgin written to Structure quality (paragraphs and lists, better word choice): Pro, or Free with taste left.
    /// Otherwise Pidgin is a plain translation.
    var richPidgin: Bool { isPro || tasteLeft > 0 }

    /// A dictation in this style uses the weekly taste of Pro (Free only).
    func usesTaste(_ mode: WritingMode) -> Bool {
        !isPro && (mode == .polish || mode == .structure || mode == .pidgin) && tasteLeft > 0
    }

    /// Counts words written with a Pro style on Free. Returns true when this one used up the week's taste.
    @discardableResult
    func addTasteWords(_ words: Int) -> Bool {
        refreshWeek()
        guard !isPro, words > 0 else { return false }
        let wasUnder = tasteWords < Self.weeklyProTaste
        tasteWords += words
        defaults.set(tasteWords, forKey: "account.tasteWords")
        return wasUnder && tasteWords >= Self.weeklyProTaste
    }

    /// Pro from a pass that's still running: paid once, ends on serverEndsAt.
    var onPass: Bool { plan == .pro && billing == .pass }

    /// Whole days left on a pass, rounded up.
    var passDaysLeft: Int {
        guard onPass, let ends = serverEndsAt else { return 0 }
        return max(0, Int((ends.timeIntervalSinceNow / 86_400).rounded(.up)))
    }

    var renewsOn: Date? {
        if billing == .pass { return nil } // a pass never renews
        if serverEndsAt != nil { return nil } // cancelled: it won't renew
        if let serverRenewsAt { return serverRenewsAt }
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
        tasteWords = 0
        defaults.set(key, forKey: "account.weekKey")
        defaults.set(0, forKey: "account.cloudWords")
        defaults.set(0, forKey: "account.tasteWords")
        return true
    }

    /// Counts the words of a dictation that used the cloud. Returns true when this one used up the week.
    @discardableResult
    func addCloudWords(_ words: Int) -> Bool {
        refreshWeek()
        guard words > 0 else { return false }
        let wasUnder = cloudWords < Self.weeklyCloudWords
        // The server has usually counted this dictation already. Take whichever is higher, so it's counted once.
        cloudWords = max(cloudWords + words, serverWords ?? 0)
        serverWords = nil
        defaults.set(cloudWords, forKey: "account.cloudWords")
        let crossed = !isPro && wasUnder && cloudWords >= Self.weeklyCloudWords
        if crossed && defaults.string(forKey: "account.limitSheetWeek") != weekKey {
            defaults.set(weekKey, forKey: "account.limitSheetWeek")
            limitSheetShowing = true
        }
        return crossed
    }

    // MARK: Sign in

    /// Opens Google in the default browser, then swaps Google's token for a Sayd session.
    func signInWithGoogle() async throws {
        let idToken = try await GoogleAuth.signIn()
        let reply: SaydAPI.AccountReply = try await SaydAPI.send("/v1/auth/google", json: ["idToken": idToken])
        apply(reply)
    }

    /// Sign in with Apple (web sign-in in the default browser, see AppleAuth).
    func signInWithApple() async throws {
        let result = try await AppleAuth.signIn()
        let reply: SaydAPI.AccountReply = try await SaydAPI.send(
            "/v1/auth/apple/finish", json: ["state": result.state, "code": result.code, "verifier": result.verifier])
        apply(reply)
    }

    /// Emails a 6-digit code.
    func sendCode(to email: String) async throws {
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard Self.looksLikeEmail(email) else { throw SignInError.badEmail }
        let _: SaydAPI.Sent = try await SaydAPI.send("/v1/auth/email/start", json: ["email": email])
    }

    func verify(code: String, email: String) async throws {
        let email = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let reply: SaydAPI.AccountReply = try await SaydAPI.send("/v1/auth/email/verify", json: ["email": email, "code": code])
        apply(reply)
    }

    /// The account was signed in on another computer, which signed this one out (one computer per account,
    /// Yves 11 Nov 2026). The sign-in screen says so until someone signs in again.
    @Published private(set) var signedOutElsewhere = UserDefaults.standard.bool(forKey: "account.signedOutElsewhere")

    private func setSignedOutElsewhere(_ value: Bool) {
        if signedOutElsewhere != value { signedOutElsewhere = value }
        defaults.set(value, forKey: "account.signedOutElsewhere")
    }

    /// The server said this sign-in is over. Forget it without asking the server again.
    func serverSignedOut(otherComputer: Bool) {
        guard user != nil || SaydAPI.token != nil else { return }
        SaydAPI.token = nil
        setSignedOutElsewhere(otherComputer)
        signOut()
    }

    /// Checks the account with the server when the last check is older than `seconds`. Called when you dictate, so a
    /// Sayd that only lives in the menu bar still learns that it was signed out or that the plan changed.
    func refreshIfStale(after seconds: TimeInterval = 3600) {
        guard user != nil, Date().timeIntervalSince(lastRefresh) > seconds else { return }
        lastRefresh = Date()
        Task { await refresh() }
    }

    func signOut() {
        // Tell the server first (it needs the token), then forget it.
        if SaydAPI.token != nil {
            Task {
                let _: SaydAPI.OK? = try? await SaydAPI.send("/v1/auth/signout")
                SaydAPI.token = nil
            }
        }
        user = nil
        serverRenewsAt = nil
        serverEndsAt = nil
        founderSeat = nil
        paidCents = nil
        setNeedsName(false)
        setAdmin(false)
        defaults.removeObject(forKey: "account.user")
        setPlan(.free)
    }

    private struct Deleted: Decodable, Sendable { let deleted: Bool }

    /// Deletes the account and everything the server keeps about it (a Pro subscription is cancelled first),
    /// then forgets the account on this Mac. History, Dictionary and settings stay on the Mac.
    /// Deletes the account. `reason` is one of too_expensive, not_accurate, not_using, switching, privacy, other (optional);
    /// `note` is what they wrote after picking Something else (optional, up to 500 characters).
    func deleteAccount(reason: String? = nil, note: String? = nil) async throws {
        var body: [String: String] = [:]
        if let reason { body["reason"] = reason }
        if let note, !note.isEmpty { body["note"] = String(note.prefix(500)) }
        let _: Deleted = try await SaydAPI.send("/v1/me", method: "DELETE", json: body)
        SaydAPI.token = nil // the server has already ended every session
        signOut()
    }

    /// Fetches the plan and this week's words. Called at launch and whenever the window opens.
    func refresh() async {
        lastRefresh = Date()
        // Today's prices, changed from the admin dashboard; the plan screens redraw if they moved.
        if await Pricing.refresh() { objectWillChange.send() }
        guard SaydAPI.token != nil else {
            // Signed in from before the backend existed (no session): ask for a real sign-in.
            if user != nil { signOut() }
            return
        }
        do {
            let reply: SaydAPI.AccountReply = try await SaydAPI.send("/v1/me", method: "GET")
            apply(reply)
        } catch SaydAPI.APIError.signedOut {
            signOut()
        } catch {
            debugLog("Sayd account:", error)
        }
    }

    // MARK: Server replies

    private func apply(_ reply: SaydAPI.AccountReply) {
        if let token = reply.token { SaydAPI.token = token }
        setSignedOutElsewhere(false)
        setNeedsName(reply.needsName ?? false)
        setAdmin(reply.isAdmin ?? false)
        setUser(User(name: reply.user.name, email: reply.user.email, method: Method(rawValue: reply.user.method) ?? .email))
        plan = Plan(rawValue: reply.plan.plan) ?? .free
        billing = Billing(rawValue: reply.plan.billing ?? "") ?? .monthly
        serverRenewsAt = reply.plan.renewsAt.map { Date(timeIntervalSince1970: $0) }
        serverEndsAt = reply.plan.endsAt.map { Date(timeIntervalSince1970: $0) }
        founderSeat = reply.plan.founderSeat
        paidCents = reply.plan.priceCents
        defaults.set(plan.rawValue, forKey: "account.plan")
        defaults.set(billing.rawValue, forKey: "account.billing")
        syncUsage(reply.usage)
        if pendingGiftCode != nil { DispatchQueue.main.async { [weak self] in self?.openPendingGift() } }
    }

    /// Saves your name (after an email sign-up, or edited in Plan and account).
    func setName(_ name: String) async throws {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { throw SaydAPI.APIError.server("Enter your name.") }
        let reply: SaydAPI.AccountReply = try await SaydAPI.send("/v1/me", method: "PATCH", json: ["name": name])
        apply(reply)
    }

    /// Anyone who isn't an admin has developer options switched off, even if they were on before.
    private func setAdmin(_ value: Bool) {
        isAdmin = value
        defaults.set(value, forKey: "account.isAdmin")
        if !value { defaults.set(false, forKey: "developerMode") }
    }

    private func setNeedsName(_ value: Bool) {
        needsName = value
        defaults.set(value, forKey: "account.needsName")
    }

    // MARK: Gifts (Yves, 9 Nov 2026)

    /// A gift that was just opened: how long, until when, who it's from, and whether it added on to a pass.
    struct GiftOpened: Equatable, Identifiable {
        let id = UUID()
        let months: Int
        let endsAt: Date
        let fromName: String
        let extended: Bool
    }

    /// Posted when a gift is opened. The object is the GiftOpened.
    static let giftOpened = Notification.Name("SaydGiftOpened")
    /// A code from a gift link that arrived while signed out. It's opened as soon as someone signs in.
    private(set) var pendingGiftCode: String? {
        get { defaults.string(forKey: "account.pendingGift") }
        set { defaults.set(newValue, forKey: "account.pendingGift") }
    }
    private var giftOpenedAt: Date?

    private struct GiftReply: Decodable {
        struct Opened: Decodable { let months: Int; let endsAt: Double; let fromName: String; let extended: Bool }
        let opened: Opened
        let account: SaydAPI.AccountReply
    }

    /// The website's gift page lives here; Give Pro as a gift opens it in the browser.
    static let giftPage = URL(string: "https://getsayd.xyz/gift")!

    /// Opens a gift with its code (from Plan and account, or a sayd://gift link). Throws the server's reason in plain words.
    @discardableResult
    func openGift(code: String) async throws -> GiftOpened {
        let code = code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !code.isEmpty else { throw SaydAPI.APIError.server("Type your code.") }
        giftOpenedAt = Date()
        lastRefresh = Date()
        let reply: GiftReply = try await SaydAPI.send("/v1/gift/redeem", json: ["code": code])
        apply(reply.account)
        pendingGiftCode = nil
        let opened = GiftOpened(months: reply.opened.months, endsAt: Date(timeIntervalSince1970: reply.opened.endsAt),
                                fromName: reply.opened.fromName, extended: reply.opened.extended)
        Telemetry.count("feature", "gift_opened")
        NotificationCenter.default.post(name: Account.giftOpened, object: opened)
        return opened
    }

    /// A sayd://gift?code=… link: opens it now, or keeps it until someone signs in.
    func receiveGift(code: String) {
        guard user != nil, SaydAPI.token != nil else {
            pendingGiftCode = code
            return
        }
        Task {
            do { try await openGift(code: code) } catch {
                NotificationCenter.default.post(name: Account.giftFailed, object: error.localizedDescription)
            }
        }
    }

    /// Posted when a gift from a link couldn't be opened. The object is the reason, in plain words.
    static let giftFailed = Notification.Name("SaydGiftFailed")

    /// After sign-in: a gift link that arrived while signed out is opened now.
    private func openPendingGift() {
        guard let code = pendingGiftCode, user != nil, SaydAPI.token != nil else { return }
        pendingGiftCode = nil
        receiveGift(code: code)
    }

    // MARK: Paying (Polar)

    /// Posted when the plan goes up after a checkout. The object is true for a founding member.
    static let upgraded = Notification.Name("SaydUpgraded")

    /// pass3 and pass12: Pro for 3 or 12 months, paid once. Monthly or yearly during a pass starts when the pass ends.
    enum Purchase: String { case monthly, yearly, founder, pass3, pass12 }

    /// Opens Polar's checkout in the default browser. Sayd refreshes the plan when you come back.
    func openCheckout(_ purchase: Purchase) async throws {
        Telemetry.count("checkout", purchase.rawValue)
        let link: SaydAPI.Link = try await SaydAPI.send("/v1/billing/checkout", json: ["plan": purchase.rawValue])
        guard let url = URL(string: link.url) else { throw SaydAPI.APIError.server("Couldn't open the checkout. Try again.") }
        waitingForPayment = true
        NSWorkspace.shared.open(url)
    }

    /// Undoes a cancellation that hasn't taken effect yet, so Pro renews again.
    func resumePro() async throws {
        let reply: SaydAPI.AccountReply = try await SaydAPI.send("/v1/billing/resume")
        apply(reply)
    }

    /// Opens Polar's customer portal: change card, see invoices, cancel.
    func openBillingPortal() async throws {
        let link: SaydAPI.Link = try await SaydAPI.send("/v1/billing/portal")
        guard let url = URL(string: link.url) else { throw SaydAPI.APIError.server("Couldn't open billing. Try again.") }
        waitingForPayment = true
        NSWorkspace.shared.open(url)
    }

    /// True between opening the checkout and the plan coming back from the server, so returning to Sayd checks again.
    private var waitingForPayment = false
    private var lastRefresh = Date.distantPast

    /// Called when Sayd comes to the front: after a checkout, check the plan (Polar's webhook can take a few seconds).
    func refreshAfterPayment() {
        guard waitingForPayment || Date().timeIntervalSince(lastRefresh) > 300 else { return }
        let before = plan
        let beforeBilling = billing, beforeEnds = serverEndsAt
        Task {
            for attempt in 0..<(waitingForPayment ? 5 : 1) {
                if attempt > 0 { try? await Task.sleep(for: .seconds(3)) }
                await refresh()
                // A plan change, or more time on a pass, or a plan taking over from a pass.
                if plan != before || billing != beforeBilling || serverEndsAt != beforeEnds { break }
            }
            waitingForPayment = false
            // Just paid: show the welcome in the window (it stays until closed).
            // A gift opened just now shows its own moment instead of the Pro welcome.
            let justGifted = giftOpenedAt.map { Date().timeIntervalSince($0) < 120 } ?? false
            if plan != before, plan != .free, !justGifted {
                NotificationCenter.default.post(name: Account.upgraded, object: plan == .founder)
            }
        }
    }

    /// The server's count is the true one: use it as is.
    func syncUsage(_ usage: SaydAPI.Usage) {
        refreshWeek()
        cloudWords = usage.words
        defaults.set(cloudWords, forKey: "account.cloudWords")
        // The taste of Pro follows the account, so a reinstall or a second computer doesn't start it again.
        if let taste = usage.taste, taste.words > tasteWords {
            tasteWords = taste.words
            defaults.set(tasteWords, forKey: "account.tasteWords")
        }
    }

    /// After Whisper or polishing: remember the server's count until the dictation is pasted and counted.
    func noteServerUsage(_ usage: SaydAPI.Usage) {
        serverWords = usage.words
        // Not the taste here: the app adds this dictation's taste words itself once it's pasted, so taking the
        // server's count (which already has them) would count it twice. The account check takes the larger of the two.
    }

    static func looksLikeEmail(_ text: String) -> Bool {
        let parts = text.split(separator: "@")
        return parts.count == 2 && parts[1].contains(".") && !parts[0].isEmpty && !text.contains(" ")
    }

    private func setUser(_ newUser: User) {
        user = newUser
        defaults.set(try? JSONEncoder().encode(newUser), forKey: "account.user")
    }

    // MARK: Plan (the server sets it from Polar's webhook; test mode switches it by hand)

    /// Test mode only: a Pro pass that ends in `days` days, on this Mac only.
    func testPass(days: Int) {
        setPlan(.pro, billing: .pass)
        serverEndsAt = Date().addingTimeInterval(Double(days) * 86_400)
        serverRenewsAt = nil
    }

    func setPlan(_ newPlan: Plan, billing newBilling: Billing? = nil) {
        if newPlan != .free && plan == .free { proSince = Date() }
        if newPlan == .free { proSince = nil }
        plan = newPlan
        if let newBilling { billing = newBilling }
        else if billing == .pass { billing = .monthly; serverEndsAt = nil }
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
