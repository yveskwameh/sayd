import Foundation

/// Anonymous usage data (Yves, 6 Nov 2026). On by default; Settings, AI and privacy, "Share anonymous usage data"
/// turns it off and clears what's waiting. Sayd only counts things on this Mac (dictations by engine and length,
/// writing styles, setup steps reached, features used, fallbacks) and sends each finished day's counts to Sayd's
/// server about once a day, with the Sayd version. No account, no device id, no sign-in token, never audio or
/// text: the server adds the counts to daily totals and keeps nothing else (backend/src/events.ts).
final class Telemetry {
    static let shared = Telemetry()
    static let enabledKey = "shareUsageData"

    private let lock = NSLock()
    private let storeKey = "telemetry.counts"     // [day: ["name|detail": [count, total]]]
    private let activeKey = "telemetry.activeDay"
    private var timer: Timer?

    static var isEnabled: Bool {
        UserDefaults.standard.object(forKey: enabledKey) as? Bool ?? true
    }

    /// Counts one thing, such as `Telemetry.count("dictation", "cloud", total: 42)`. Names and details are fixed
    /// words chosen in code, never anything the person typed or said.
    static func count(_ name: String, _ detail: String = "", total: Int = 0) {
        shared.add(name, detail, total: total)
    }

    /// "1-9", "10-29", "30-99", "100+": dictation length without the exact number.
    static func bucket(words: Int) -> String {
        words < 10 ? "1-9" : words < 30 ? "10-29" : words < 100 ? "30-99" : "100+"
    }

    private static func today(_ date: Date = Date()) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone(identifier: "UTC")
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    private func add(_ name: String, _ detail: String, total: Int) {
        guard Self.isEnabled else { return }
        lock.lock(); defer { lock.unlock() }
        let day = Self.today()
        var store = UserDefaults.standard.dictionary(forKey: storeKey) as? [String: [String: [Int]]] ?? [:]
        var counts = store[day] ?? [:]
        // Once a day: Sayd was used today, on this macOS version.
        if UserDefaults.standard.string(forKey: activeKey) != day {
            UserDefaults.standard.set(day, forKey: activeKey)
            counts["active|", default: [0, 0]][0] += 1
            let os = ProcessInfo.processInfo.operatingSystemVersion
            counts["macos|\(os.majorVersion).\(os.minorVersion)", default: [0, 0]][0] += 1
        }
        let key = "\(name)|\(detail)"
        var pair = counts[key] ?? [0, 0]
        pair[0] += 1
        pair[1] += max(0, total)
        counts[key] = pair
        store[day] = counts
        UserDefaults.standard.set(store, forKey: storeKey)
    }

    /// Turning the setting off forgets everything that hasn't been sent.
    func clear() {
        lock.lock(); defer { lock.unlock() }
        UserDefaults.standard.removeObject(forKey: storeKey)
        UserDefaults.standard.removeObject(forKey: activeKey)
    }

    /// Starts sending: a minute after launch, then every hour. Only finished days go out.
    func start() {
        Self.count("launch")
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in self?.flush() }
        timer = Timer.scheduledTimer(withTimeInterval: 3600, repeats: true) { [weak self] _ in self?.flush() }
    }

    func flush() {
        guard Self.isEnabled else { return clear() }
        lock.lock()
        let store = UserDefaults.standard.dictionary(forKey: storeKey) as? [String: [String: [Int]]] ?? [:]
        lock.unlock()
        let today = Self.today()
        let weekAgo = Self.today(Date().addingTimeInterval(-7 * 86_400))
        for (day, counts) in store where day < today {
            if day < weekAgo { forget(day); continue } // too old for the server to take
            let events: [[String: Any]] = counts.prefix(100).compactMap { key, pair in
                let parts = key.split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
                guard parts.count == 2, pair.count == 2, pair[0] > 0 else { return nil }
                return ["n": parts[0], "d": parts[1], "c": pair[0], "s": pair[1]]
            }
            Task.detached { [weak self] in
                if await Self.send(day: day, events: events) { self?.forget(day) }
            }
        }
    }

    private func forget(_ day: String) {
        lock.lock(); defer { lock.unlock() }
        var store = UserDefaults.standard.dictionary(forKey: storeKey) as? [String: [String: [Int]]] ?? [:]
        store.removeValue(forKey: day)
        UserDefaults.standard.set(store, forKey: storeKey)
    }

    /// One day's counts. No Authorization header and no device header: nothing ties them to anyone.
    private static func send(day: String, events: [[String: Any]]) async -> Bool {
        guard !events.isEmpty else { return true }
        var request = URLRequest(url: SaydAPI.base.appending(path: "/v1/events"))
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["day": day, "app": SaydAPI.appVersion, "events": events])
        guard let (_, response) = try? await URLSession.shared.data(for: request) else { return false }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        debugLog("Sayd usage data:", day, events.count, "counts, status", status)
        // A refused batch (400) is dropped rather than retried forever.
        return status == 200 || status == 400
    }
}
