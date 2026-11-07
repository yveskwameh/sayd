import Foundation

/// Every price and plan number the app shows, in one place.
/// Prices come from Sayd's server (GET /v1/prices), which the admin dashboard's Pricing screen changes
/// together with Polar and the website. The last prices seen are kept on this Mac, so the app shows them
/// straight away and offline; the launch prices below are used only until the server has answered once.
enum Pricing {
    /// How many founding places there are. Changed in the admin dashboard (Finance, Pricing), so it comes from the server too.
    static var foundingPlaces: Int {
        let v = defaults.integer(forKey: "pricing.foundingPlaces")
        return v > 0 ? v : launchFoundingPlaces
    }
    private static let launchFoundingPlaces = 500
    static let freeCloudWords = 4_000
    static let guaranteeDays = 30

    // Launch prices in cents, before the first answer from the server.
    private static let launch = (monthly: 600, yearly: 5400, founding: 7900, pass3: 1800, pass12: 5400)
    private static let defaults = UserDefaults.standard

    static var proMonthlyCents: Int { cached("pricing.proMonthly") ?? launch.monthly }
    static var proYearlyCents: Int { cached("pricing.proYearly") ?? launch.yearly }
    static var foundingCents: Int { cached("pricing.founder") ?? launch.founding }
    /// Pro passes, paid once: 3 months and 12 months.
    static var pass3Cents: Int { cached("pricing.pass3") ?? launch.pass3 }
    static var pass12Cents: Int { cached("pricing.pass12") ?? launch.pass12 }

    private static func cached(_ key: String) -> Int? {
        let v = defaults.integer(forKey: key)
        return v >= 100 ? v : nil
    }

    private struct Reply: Decodable { let proMonthly: Int; let proYearly: Int; let founder: Int; let pass3: Int?; let pass12: Int?; let foundingPlaces: Int? }

    /// Asks the server for today's prices and keeps them. Returns true when something changed.
    @discardableResult
    static func refresh() async -> Bool {
        guard let reply: Reply = try? await SaydAPI.send("/v1/prices", method: "GET", timeout: 10) else { return false }
        let changed = reply.proMonthly != proMonthlyCents || reply.proYearly != proYearlyCents || reply.founder != foundingCents
            || (reply.foundingPlaces.map { $0 > 0 && $0 != foundingPlaces } ?? false)
        defaults.set(reply.proMonthly, forKey: "pricing.proMonthly")
        defaults.set(reply.proYearly, forKey: "pricing.proYearly")
        defaults.set(reply.founder, forKey: "pricing.founder")
        if let p = reply.pass3 { defaults.set(p, forKey: "pricing.pass3") }
        if let p = reply.pass12 { defaults.set(p, forKey: "pricing.pass12") }
        if let n = reply.foundingPlaces, n > 0 { defaults.set(n, forKey: "pricing.foundingPlaces") }
        return changed
    }

    /// "$6", "$54", "$4.50" from cents.
    static func dollars(cents: Int) -> String {
        cents % 100 == 0 ? "$\(cents / 100)" : String(format: "$%.2f", Double(cents) / 100)
    }

    /// What a year of Pro works out to each month: "$4.50".
    static var yearlyPerMonth: String { dollars(cents: Int((Double(proYearlyCents) / 12).rounded())) }
    /// How much yearly saves against 12 monthly payments, in percent: 25.
    static var yearlySavingPercent: Int {
        max(0, Int(((1 - Double(proYearlyCents) / Double(proMonthlyCents * 12)) * 100).rounded()))
    }

    static var monthlyPrice: String { dollars(cents: proMonthlyCents) }   // "$6"
    static var yearlyPrice: String { dollars(cents: proYearlyCents) }     // "$54"
    static var foundingPrice: String { dollars(cents: foundingCents) }    // "$79"
    static var pass3Price: String { dollars(cents: pass3Cents) }          // "$18"
    static var pass12Price: String { dollars(cents: pass12Cents) }        // "$54"
    static var monthlyText: String { "\(monthlyPrice) a month" }          // "$6 a month"
    static var yearlyText: String { "\(yearlyPrice) a year" }             // "$54 a year"
    static var freeCloudWordsText: String { freeCloudWords.formatted(.number.grouping(.automatic)) } // "4,000"
    static var foundingPlacesText: String { foundingPlaces.formatted(.number.grouping(.automatic)) } // "500"
    static var guaranteeText: String { "\(guaranteeDays)-day money-back guarantee" }
}
