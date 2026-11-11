import Foundation

/// Talks to Sayd's backend (the Cloudflare Worker). Groq and the other model keys live there, never in the app.
enum SaydAPI {
    static let base = URL(string: "https://api.getsayd.xyz")!
    private static let tokenAccount = "sayd.session"

    /// The dictation in progress, so Whisper and polishing for one dictation count its words once.
    nonisolated(unsafe) static var dictationID: String?

    /// The session token from sign-in, kept in the Keychain.
    static var token: String? {
        get { KeychainStore.get(tokenAccount) }
        set {
            if let newValue { KeychainStore.set(newValue, for: tokenAccount) } else { KeychainStore.delete(tokenAccount) }
        }
    }

    // MARK: What the server sends back

    struct Usage: Decodable, Sendable {
        let week: String
        let words: Int
        let limit: Int?   // nil on Pro: no limit
        let left: Int?
        /// Free's weekly taste of Pro styles, counted by the server since 11 Nov 2026 (missing from older servers).
        let taste: Taste?
        struct Taste: Decodable, Sendable { let words: Int; let limit: Int?; let left: Int? }
    }

    struct AccountReply: Decodable, Sendable {
        struct User: Decodable, Sendable { let id: String; let email: String; let name: String; let method: String }
        struct PlanInfo: Decodable, Sendable { let plan: String; let billing: String?; let renewsAt: Double?; let endsAt: Double?; let founderSeat: Int?; let priceCents: Int? }
        let token: String?
        /// True when Sayd only has a name guessed from the email address, so the app asks for the real one.
        let needsName: Bool?
        /// True only for Sayd's admins (set on the server). Developer options stay hidden for everyone else.
        let isAdmin: Bool?
        let user: User
        let plan: PlanInfo
        let usage: Usage
    }

    struct TextReply: Decodable, Sendable { let text: String; let usage: Usage? }
    struct Sent: Decodable, Sendable { let sent: Bool }
    struct Link: Decodable, Sendable { let url: String }
    struct OK: Decodable, Sendable { let ok: Bool }
    private struct ErrorReply: Decodable { let error: String; let message: String?; let usage: Usage?; let reason: String? }

    enum APIError: LocalizedError {
        case signedOut
        case weeklyLimit(Usage?)
        case proOnly
        case server(String)

        var errorDescription: String? {
            switch self {
            case .signedOut: return "Sign in to Sayd again."
            case .weeklyLimit: return "This week's cloud words are used up."
            case .proOnly: return "AI summaries are part of Pro."
            case .server(let message): return message
            }
        }
    }

    // MARK: About this Mac

    /// "1.0 (1)": the version and build from Info.plist.
    static let appVersion: String = {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(version) (\(build))"
    }()

    /// "Mac14,2, macOS 26.1": the hardware model identifier and the macOS version. Never the Mac's own name.
    static let deviceLabel: String = {
        var size = 0
        sysctlbyname("hw.model", nil, &size, nil, 0)
        var model = [CChar](repeating: 0, count: max(size, 1))
        sysctlbyname("hw.model", &model, &size, nil, 0)
        let modelName = String(cString: model)
        let os = ProcessInfo.processInfo.operatingSystemVersion
        let osText = os.patchVersion > 0 ? "\(os.majorVersion).\(os.minorVersion).\(os.patchVersion)" : "\(os.majorVersion).\(os.minorVersion)"
        return "\(modelName.isEmpty ? "Mac" : modelName), macOS \(osText)"
    }()

    // MARK: Sending

    static func send<T: Decodable>(
        _ path: String,
        method: String = "POST",
        json: [String: Any]? = nil,
        body: Data? = nil,
        contentType: String? = nil,
        timeout: TimeInterval = 20
    ) async throws -> T {
        var request = URLRequest(url: base.appending(path: path))
        request.httpMethod = method
        request.timeoutInterval = timeout
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let dictationID { request.setValue(dictationID, forHTTPHeaderField: "X-Sayd-Dictation") }
        // Which Sayd version and which kind of Mac, for the admin dashboard. No names, no serial numbers.
        request.setValue(appVersion, forHTTPHeaderField: "X-Sayd-Version")
        request.setValue(deviceLabel, forHTTPHeaderField: "X-Sayd-Device")
        if let json {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: json)
        } else if let body {
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 200 { return try JSONDecoder().decode(T.self, from: data) }

        let reply = try? JSONDecoder().decode(ErrorReply.self, from: data)
        debugLog("Sayd server:", path, status, reply?.error ?? "")
        switch (status, reply?.error) {
        case (401, "signed_out"):
            // The server ended this sign-in (signed out everywhere, the account deleted, or signed in on another
            // computer: one account works on one computer at a time). Sign out here too, whichever call found out.
            let elsewhere = reply?.reason == "other_computer"
            await MainActor.run { Account.shared.serverSignedOut(otherComputer: elsewhere) }
            throw APIError.signedOut
        case (402, _): throw APIError.weeklyLimit(reply?.usage)
        case (403, "pro_only"): throw APIError.proOnly
        case (403, "taste_used"):
            // The server says this week's Pro words are used (it keeps the true count): believe it, then fall back.
            if let usage = reply?.usage { await MainActor.run { Account.shared.syncUsage(usage) } }
            throw APIError.server(reply?.message ?? "This week's Pro words are used up.")
        default: throw APIError.server(reply?.message ?? "Sayd's server didn't answer (\(status)). Try again.")
        }
    }
}
