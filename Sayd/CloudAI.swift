import Combine
import Foundation

/// Cloud AI providers Sayd can use for the writing styles.
/// For testing, you paste your own key (kept in the Keychain).
/// Before Sayd is sold, these calls move behind Sayd's own server so no key ever ships in the app.
enum CloudProvider: String, CaseIterable, Identifiable {
    case groq, cerebras, gemini, anthropic, moonshot

    var id: String { rawValue }

    var title: String {
        switch self {
        case .groq: return "Groq"
        case .cerebras: return "Cerebras"
        case .gemini: return "Google Gemini"
        case .anthropic: return "Claude (Anthropic)"
        case .moonshot: return "Kimi (Moonshot)"
        }
    }

    /// A good starting model. You can type a different one in Settings.
    var defaultModel: String {
        switch self {
        case .groq: return "openai/gpt-oss-20b"
        case .cerebras: return "llama3.1-8b"
        case .gemini: return "gemini-2.5-flash-lite"
        case .anthropic: return "claude-haiku-5-5"
        case .moonshot: return "kimi-k2.5"
        }
    }

    var note: String {
        switch self {
        case .groq: return "Free tier, no card. Very fast. Other models: llama-3.1-8b-instant, openai/gpt-oss-120b."
        case .cerebras: return "Free tier, 1 million tokens a day. Very fast."
        case .gemini: return "Free tier. Google may use free-tier text to improve its products."
        case .anthropic: return "Paid, about $0.0002 per dictation with Haiku 5.5."
        case .moonshot: return "Paid, and slower. Mainly for comparison."
        }
    }

    var keyPage: URL {
        switch self {
        case .groq: return URL(string: "https://console.groq.com/keys")!
        case .cerebras: return URL(string: "https://cloud.cerebras.ai")!
        case .gemini: return URL(string: "https://aistudio.google.com/apikey")!
        case .anthropic: return URL(string: "https://platform.claude.com/settings/keys")!
        case .moonshot: return URL(string: "https://platform.moonshot.ai/console/api-keys")!
        }
    }

    /// Every provider except Anthropic speaks the OpenAI "chat completions" format.
    fileprivate var endpoint: URL {
        switch self {
        case .groq: return URL(string: "https://api.groq.com/openai/v1/chat/completions")!
        case .cerebras: return URL(string: "https://api.cerebras.ai/v1/chat/completions")!
        case .gemini: return URL(string: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions")!
        case .anthropic: return URL(string: "https://api.anthropic.com/v1/messages")!
        case .moonshot: return URL(string: "https://api.moonshot.ai/v1/chat/completions")!
        }
    }

    fileprivate var keychainAccount: String { "cloud.\(rawValue)" }
}

@MainActor
final class CloudAI: ObservableObject {
    enum CloudError: LocalizedError {
        case noKey
        case http(Int, String)
        case badResponse

        var errorDescription: String? {
            switch self {
            case .noKey: return "No API key saved for this provider"
            case .http(let code, let body): return "Error \(code): \(body.prefix(200))"
            case .badResponse: return "The provider sent back something Sayd couldn't read"
            }
        }
    }

    /// Use the cloud for the AI styles when a key is saved.
    @Published var enabled: Bool = UserDefaults.standard.bool(forKey: "cloudEnabled") {
        didSet { UserDefaults.standard.set(enabled, forKey: "cloudEnabled") }
    }

    @Published var provider: CloudProvider = CloudProvider(rawValue: UserDefaults.standard.string(forKey: "cloudProvider") ?? "") ?? .groq {
        didSet { UserDefaults.standard.set(provider.rawValue, forKey: "cloudProvider") }
    }

    /// Bumped whenever a key is saved or removed, so the window refreshes.
    @Published private(set) var keysChanged = 0
    @Published var testResult = ""

    func model(for provider: CloudProvider) -> String {
        let saved = UserDefaults.standard.string(forKey: "cloudModel.\(provider.rawValue)") ?? ""
        return saved.isEmpty ? provider.defaultModel : saved
    }

    func setModel(_ model: String, for provider: CloudProvider) {
        UserDefaults.standard.set(model.trimmingCharacters(in: .whitespaces), forKey: "cloudModel.\(provider.rawValue)")
        objectWillChange.send()
    }

    func hasKey(_ provider: CloudProvider) -> Bool { KeychainStore.get(provider.keychainAccount) != nil }

    func saveKey(_ key: String, for provider: CloudProvider) {
        let key = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty else { return }
        KeychainStore.set(key, for: provider.keychainAccount)
        keysChanged += 1
    }

    func removeKey(for provider: CloudProvider) {
        KeychainStore.delete(provider.keychainAccount)
        keysChanged += 1
    }

    /// True when the cloud is switched on and the chosen provider has a key.
    var isReady: Bool { enabled && (usesOwnKey || SaydAPI.token != nil) }

    /// Your own key is used only with Developer options on. Everyone else goes through Sayd's server.
    var usesOwnKey: Bool { UserDefaults.standard.bool(forKey: "developerMode") && hasKey(provider) }

    var label: String { "\(provider.title), \(model(for: provider))" }

    /// Opens the secure connection to the provider while you're still speaking,
    /// so the real request skips the handshake (about 0.2 to 0.5 seconds on a slower connection).
    func warmUp() {
        var request = URLRequest(url: provider.endpoint)
        request.httpMethod = "HEAD"
        request.timeoutInterval = 5
        URLSession.shared.dataTask(with: request).resume()
    }

    /// Sends one request and returns the text.
    func respond(instructions: String, prompt: String, maxTokens: Int, kind: String = "rewrite") async throws -> String {
        if !usesOwnKey {
            do {
                let reply: SaydAPI.TextReply = try await SaydAPI.send(
                    "/v1/chat", json: ["instructions": instructions, "prompt": prompt, "maxTokens": maxTokens, "kind": kind])
                if kind == "rewrite", let usage = reply.usage { Account.shared.noteServerUsage(usage) }
                return reply.text
            } catch SaydAPI.APIError.weeklyLimit(let usage) {
                if let usage { Account.shared.syncUsage(usage) }
                throw SaydAPI.APIError.weeklyLimit(usage)
            }
        }
        let provider = self.provider
        guard let key = KeychainStore.get(provider.keychainAccount) else { throw CloudError.noKey }
        let model = model(for: provider)

        var request = URLRequest(url: provider.endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")

        let body: [String: Any]
        if provider == .anthropic {
            request.setValue(key, forHTTPHeaderField: "x-api-key")
            request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
            body = [
                "model": model,
                "max_tokens": maxTokens,
                "temperature": 0,
                "system": instructions,
                "messages": [["role": "user", "content": prompt]],
            ]
        } else {
            request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
            var openAIBody: [String: Any] = [
                "model": model,
                "max_tokens": maxTokens,
                "temperature": 0,
                "messages": [
                    ["role": "system", "content": instructions],
                    ["role": "user", "content": prompt],
                ],
            ]
            // Reasoning models think before answering, which adds delay. Keep it minimal.
            if model.contains("gpt-oss") { openAIBody["reasoning_effort"] = "low" }
            body = openAIBody
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            throw CloudError.http(status, String(data: data, encoding: .utf8) ?? "")
        }
        guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CloudError.badResponse
        }

        if provider == .anthropic {
            let blocks = json["content"] as? [[String: Any]] ?? []
            let text = blocks.compactMap { $0["type"] as? String == "text" ? $0["text"] as? String : nil }.joined()
            guard !text.isEmpty else { throw CloudError.badResponse }
            return text
        } else {
            let choices = json["choices"] as? [[String: Any]] ?? []
            guard let message = choices.first?["message"] as? [String: Any],
                  let text = message["content"] as? String, !text.isEmpty else { throw CloudError.badResponse }
            return text
        }
    }

    /// Sends a short sample and reports how long it took, so you can compare providers.
    func test() async {
        testResult = "Testing \(provider.title)…"
        let started = Date()
        do {
            let reply = try await respond(
                instructions: "Rewrite the user's text as clean written English. Output only the rewritten text.",
                prompt: "so um yeah I think we should meet on monday no sorry tuesday and the the plan is to finish the app",
                maxTokens: 80
            )
            let seconds = Date().timeIntervalSince(started)
            testResult = String(format: "%.2fs: ", seconds) + reply.trimmingCharacters(in: .whitespacesAndNewlines)
        } catch {
            testResult = "Failed: \(error.localizedDescription)"
        }
    }
}
