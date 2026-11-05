import Foundation

/// Every price and plan number the app shows, in one place.
/// The amount people are actually charged is set on the Polar products (backend/SETUP.md),
/// and the website reads its prices from web/src/data/pricing.ts, so change all three together.
enum Pricing {
    static let proMonthly = 6
    static let proYearly = 54
    static let foundingOnce = 79
    static let foundingPlaces = 500
    static let freeCloudWords = 4_000
    static let guaranteeDays = 30

    /// "$6", "$54", "$4.50"
    static func dollars(_ amount: Double) -> String {
        amount == amount.rounded() ? "$\(Int(amount))" : String(format: "$%.2f", amount)
    }

    /// What a year of Pro works out to each month: "$4.50".
    static var yearlyPerMonth: String { dollars(Double(proYearly) / 12) }
    /// How much yearly saves against 12 monthly payments, in percent: 25.
    static var yearlySavingPercent: Int {
        Int(((1 - Double(proYearly) / Double(proMonthly * 12)) * 100).rounded())
    }

    static var monthlyPrice: String { dollars(Double(proMonthly)) }   // "$6"
    static var yearlyPrice: String { dollars(Double(proYearly)) }     // "$54"
    static var foundingPrice: String { dollars(Double(foundingOnce)) } // "$79"
    static var monthlyText: String { "\(monthlyPrice) a month" }      // "$6 a month"
    static var yearlyText: String { "\(yearlyPrice) a year" }         // "$54 a year"
    static var freeCloudWordsText: String { freeCloudWords.formatted(.number.grouping(.automatic)) } // "4,000"
    static var guaranteeText: String { "\(guaranteeDays)-day money-back guarantee" }
}
