import AppKit
import CryptoKit
import Foundation

/// Sign in with Apple, through Apple's web sign-in in the default browser (10 Nov 2026).
///
/// Apple doesn't allow its built-in Sign in with Apple in apps signed with Developer ID (outside the Mac App Store),
/// so Sayd works like it does with Google: it makes a secret verifier, asks Sayd's server to start (sending only the
/// verifier's SHA-256), and opens Apple's page in the browser. Apple sends the result to Sayd's server, which opens
/// sayd://apple?state=…&code=… The app then trades that one-time code plus its verifier for a session
/// (backend/src/apple.ts). A copied link is useless without the verifier, which never leaves this Mac.
@MainActor
enum AppleAuth {
    enum Failure: LocalizedError {
        case cancelled
        case failed

        var errorDescription: String? {
            switch self {
            case .cancelled: return "Sign in with Apple was cancelled."
            case .failed: return "Sign in with Apple didn't work. Try again."
            }
        }
    }

    struct Result { let state: String; let code: String; let verifier: String }

    private struct Started: Decodable, Sendable { let url: String; let state: String }

    private struct Pending {
        let state: String
        let continuation: CheckedContinuation<String, Error>
    }

    private static var pending: Pending?

    /// Opens Apple's sign-in page in the default browser and waits until Sayd's server sends the person back.
    static func signIn() async throws -> Result {
        // Clicking again starts over (for example if the browser tab was closed).
        cancel()
        let verifier = randomString(32)
        let challenge = base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let started: Started = try await SaydAPI.send("/v1/auth/apple/start", json: ["challenge": challenge])
        guard let url = URL(string: started.url) else { throw Failure.failed }
        let code: String = try await withCheckedThrowingContinuation { continuation in
            pending = Pending(state: started.state, continuation: continuation)
            NSWorkspace.shared.open(url)
        }
        return Result(state: started.state, code: code, verifier: verifier)
    }

    /// Called when the browser opens a sayd:// link. Returns true when it was Apple's hand-back (sayd://apple).
    @discardableResult
    static func handle(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "sayd", url.host?.lowercased() == "apple" else { return false }
        NSApp.activate()
        guard let waiting = pending else { return true }
        pending = nil
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        if value("error") == "cancelled" {
            waiting.continuation.resume(throwing: Failure.cancelled)
        } else if value("state") == waiting.state, let code = value("code"), !code.isEmpty {
            waiting.continuation.resume(returning: code)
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
}
