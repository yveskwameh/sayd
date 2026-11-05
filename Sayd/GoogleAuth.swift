import AppKit
import CryptoKit
import Foundation

/// Google sign-in in the user's default browser (Chrome, Arc, Brave, Firefox, Safari and so on), the way most Mac apps do it.
///
/// Sayd opens Google's page in the browser with a one-time PKCE check (no secret in the app). After the user picks
/// their account, Google sends the browser back to Sayd through the app's own link
/// (com.googleusercontent.apps.…:/oauth2redirect). Sayd swaps the code for Google's ID token and hands that to the backend.
@MainActor
enum GoogleAuth {
    static let clientID = "6285970191-236j02465hs34j6ocfavhdp65fq47rsi.apps.googleusercontent.com"
    static let scheme = "com.googleusercontent.apps.6285970191-236j02465hs34j6ocfavhdp65fq47rsi"
    static var redirectURI: String { "\(scheme):/oauth2redirect" }

    enum Failure: LocalizedError {
        case cancelled
        case failed

        var errorDescription: String? {
            switch self {
            case .cancelled: return "Google sign-in was cancelled."
            case .failed: return "Google sign-in didn't work. Try again."
            }
        }
    }

    private struct Pending {
        let state: String
        let continuation: CheckedContinuation<String, Error>
    }

    private static var pending: Pending?

    /// Opens Google in the default browser and waits until it sends the user back. Returns Google's ID token.
    static func signIn() async throws -> String {
        // Clicking again starts over (for example if the browser tab was closed).
        cancel()
        let verifier = randomString(48)
        let challenge = base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = randomString(24)

        var components = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        components.queryItems = [
            URLQueryItem(name: "client_id", value: clientID),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]
        guard let url = components.url else { throw Failure.failed }

        let code: String = try await withCheckedThrowingContinuation { continuation in
            pending = Pending(state: state, continuation: continuation)
            NSWorkspace.shared.open(url)
        }
        return try await exchange(code: code, verifier: verifier)
    }

    /// Called when the browser opens Sayd's link. Returns true when it was Google's reply.
    @discardableResult
    static func handle(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == scheme.lowercased() else { return false }
        NSApp.activate()
        guard let waiting = pending else { return true }
        pending = nil
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }

        if value("state") != waiting.state {
            waiting.continuation.resume(throwing: Failure.failed)
        } else if let code = value("code") {
            waiting.continuation.resume(returning: code)
        } else if value("error") == "access_denied" {
            waiting.continuation.resume(throwing: Failure.cancelled)
        } else {
            waiting.continuation.resume(throwing: Failure.failed)
        }
        return true
    }

    /// Stops waiting for the browser.
    static func cancel() {
        pending?.continuation.resume(throwing: Failure.cancelled)
        pending = nil
    }

    // MARK: Code for token

    private static func exchange(code: String, verifier: String) async throws -> String {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let fields = [
            "code": code,
            "client_id": clientID,
            "code_verifier": verifier,
            "redirect_uri": redirectURI,
            "grant_type": "authorization_code",
        ]
        request.httpBody = fields.map { "\($0.key)=\(formEncode($0.value))" }.joined(separator: "&").data(using: .utf8)

        let (data, response) = try await URLSession.shared.data(for: request)
        struct Reply: Decodable { let id_token: String? }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200, let token = (try? JSONDecoder().decode(Reply.self, from: data))?.id_token else {
            debugLog("Sayd Google:", status, String(data: data, encoding: .utf8) ?? "")
            throw Failure.failed
        }
        return token
    }

    // MARK: Helpers

    private static func randomString(_ bytes: Int) -> String {
        var data = Data(count: bytes)
        _ = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
        return base64URL(data)
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func formEncode(_ text: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return text.addingPercentEncoding(withAllowedCharacters: allowed) ?? text
    }
}
