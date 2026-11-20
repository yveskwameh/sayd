import CryptoKit
import Foundation
import StoreKit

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


/// Pro bought in the iPhone app through the App Store (StoreKit 2), the iPhone side of backend/src/appstore.ts.
/// Same plans and prices as the website and Google Play. Every purchase goes to Sayd's server, which checks it with
/// Apple and gives the plan to the Sayd account, so Pro bought here also works on Mac, Windows and Android.
@Observable
@MainActor
final class Billing {
    static let shared = Billing()
    enum Plan: String, CaseIterable { case yearly = "sayd_pro_yearly", monthly = "sayd_pro_monthly", founder = "sayd_founder" }

    private(set) var products: [Plan: Product] = [:]
    var busy = false
    var message: String?
    /// True when this Apple Account has a Sayd subscription, so Plan and account shows Manage in the App Store.
    private(set) var ownsAppStore = false
    /// Called after the plan may have changed, so the screens redraw.
    var changed: () -> Void = {}
    private var updates: Task<Void, Never>?

    private init() {
        // Renewals, refunds and purchases finished outside the app (Ask to Buy, a card fixed later) arrive here.
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case let .verified(t) = result { await self?.send(t) }
            }
        }
    }

    func load() async {
        guard products.isEmpty else { return }
        let list = (try? await Product.products(for: Plan.allCases.map(\.rawValue))) ?? []
        for p in list { if let plan = Plan(rawValue: p.id) { products[plan] = p } }
        changed()
    }

    /// The UUID Apple keeps with each purchase, made from the Sayd user id the same way as the server.
    static func accountToken(_ userId: String) -> UUID? {
        let h = Array(SHA256.hash(data: Data(("sayd-account:" + userId).utf8)))
        return UUID(uuid: (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], h[8], h[9], h[10], h[11], h[12], h[13], h[14], h[15]))
    }

    func buy(_ plan: Plan) async {
        guard !busy, let product = products[plan], let id = Account.shared.id, let token = Self.accountToken(id) else {
            if products[plan] == nil { message = "The App Store isn't answering. Try again in a moment." }
            return
        }
        busy = true
        message = nil
        defer { busy = false }
        do {
            switch try await product.purchase(options: [.appAccountToken(token)]) {
            case .success(.verified(let t)): await send(t)
            case .success(.unverified): message = "The App Store couldn't confirm that purchase. Nothing was charged to Sayd."
            case .pending: message = "Waiting for approval. Pro turns on as soon as it's approved."
            case .userCancelled: break
            @unknown default: break
            }
        } catch {
            message = "That didn't go through. Try again."
        }
    }

    /// Restore purchases: sends every Sayd purchase this Apple Account has to the server again.
    func restore() async {
        busy = true
        defer { busy = false }
        try? await AppStore.sync()
        var any = false
        for await result in Transaction.currentEntitlements {
            if case let .verified(t) = result { any = true; await send(t) }
        }
        message = any ? nil : "This Apple Account has no Sayd purchases."
    }

    /// Also run when the app opens, so a renewal or refund reaches the server even without a notification.
    func resend() async {
        var owns = false
        for await result in Transaction.currentEntitlements {
            if case let .verified(t) = result {
                if t.productType == .autoRenewable { owns = true }
                await send(t)
            }
        }
        ownsAppStore = owns
    }

    private func send(_ t: Transaction) async {
        guard Store.token != nil else { return }
        do {
            let reply = try await Api.send("POST", "/v1/billing/appstore", json: ["transactionId": String(t.id)])
            if let account = reply["account"] as? [String: Any] { Account.shared.apply(account) }
            await t.finish()
            if t.productType == .autoRenewable { ownsAppStore = true }
            changed()
        } catch let e as ApiError {
            message = e.message
        } catch {
            message = "Couldn't reach Sayd to turn on Pro. It turns on when you open Sayd with a connection."
        }
    }
}
