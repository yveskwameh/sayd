import CryptoKit
import AuthenticationServices
import Foundation
import UIKit

/// `code` is the server's error name ("weekly_limit", "taste_used", "signed_out" and so on).
struct ApiError: LocalizedError {
    let status: Int
    let code: String
    let message: String
    var errorDescription: String? { message }
}

/// Sayd's server couldn't be reached, or the connection dropped. The message is written for people.
struct Offline: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// Sayd's own server, the same routes the Mac, Windows and Android apps use. A port of Android's Api.kt.
enum Api {
    static let base = "https://api.getsayd.xyz"
    /// "ios-0.1.0 (1)" for the admin dashboard, like Android's "android-0.0.4".
    static let version: String = {
        let info = Bundle.main.infoDictionary
        return "ios-\(info?["CFBundleShortVersionString"] as? String ?? "?") (\(info?["CFBundleVersion"] as? String ?? "?"))"
    }()
    /// "iPhone14,5, iOS 26.1": the model identifier and the iOS version. Never the phone's own name.
    static let device: String = {
        var info = utsname()
        uname(&info)
        let model = withUnsafeBytes(of: &info.machine) { raw in
            String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
        }
        return "\(model), iOS \(UIDevice.current.systemVersion)"
    }()

    private static let unreachable = "Couldn't reach Sayd. Check your connection or try Wi-Fi, then try again."

    static func startEmail(_ email: String) async throws {
        _ = try await send("POST", "/v1/auth/email/start", json: ["email": email])
    }

    /// Signs in and returns the session token. The account reply goes to Account.
    static func verifyEmail(_ email: String, code: String) async throws -> String {
        let reply = try await send("POST", "/v1/auth/email/verify", json: ["email": email, "code": code])
        await Account.shared.apply(reply)
        guard let token = reply["token"] as? String else { throw ApiError(status: 200, code: "server", message: "That code didn't work. Check it and try again.") }
        return token
    }

    /// Native Sign in with Apple. Needs the /v1/auth/apple/native route on the server (not built yet, see the iPhone plan).
    static func signInWithApple(identityToken: String, name: String?) async throws -> String {
        var body: [String: Any] = ["identityToken": identityToken]
        if let name, !name.isEmpty { body["name"] = name }
        let reply = try await send("POST", "/v1/auth/apple/native", json: body)
        await Account.shared.apply(reply)
        guard let token = reply["token"] as? String else { throw ApiError(status: 200, code: "server", message: "Apple sign-in didn't work. Try again, or use your email.") }
        return token
    }

    /// The plan and this week's words. Returns false only when the server says the session ended.
    static func refreshAccount() async -> Bool {
        do {
            let reply = try await send("GET", "/v1/me")
            await Account.shared.apply(reply)
            return true
        } catch let e as ApiError {
            return e.code != "signed_out"
        } catch {
            return true
        }
    }

    static func deleteAccount(reason: String?, note: String?) async throws {
        var body: [String: Any] = [:]
        if let reason { body["reason"] = reason }
        if let note, !note.isEmpty { body["note"] = String(note.prefix(500)) }
        _ = try await send("DELETE", "/v1/me", json: body)
    }

    static func signOut() async {
        _ = try? await send("POST", "/v1/auth/signout")
    }

    /// Whisper through the Worker. `wav` is 16 kHz mono 16-bit.
    static func transcribe(_ wav: Data, dictationId: String, vocabulary: [String]) async throws -> String {
        let boundary = "sayd" + UUID().uuidString.replacingOccurrences(of: "-", with: "")
        var body = Data()
        // The spelling hint, word for word as the Mac sends it. Without it Whisper wrote "Saeed".
        let words = (["Sayd"] + vocabulary).prefix(40).joined(separator: ", ")
        body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nNames and terms: \(words).\r\n".data(using: .utf8)!)
        body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n".data(using: .utf8)!)
        body.append(wav)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        let reply = try await send("POST", "/v1/transcribe", body: body, contentType: "multipart/form-data; boundary=\(boundary)",
                                   headers: ["X-Sayd-Dictation": dictationId], timeout: 25)
        await Account.shared.applyUsage(reply["usage"] as? [String: Any])
        return reply["text"] as? String ?? ""
    }

    /// The writing styles through the Worker (kind rewrite counts toward the week's words).
    static func chat(instructions: String, prompt: String, maxTokens: Int, timeout: Double, dictationId: String) async throws -> String {
        let reply = try await send("POST", "/v1/chat",
                                   json: ["instructions": instructions, "prompt": prompt, "maxTokens": maxTokens, "kind": "rewrite"],
                                   headers: ["X-Sayd-Dictation": dictationId], timeout: timeout)
        await Account.shared.applyUsage(reply["usage"] as? [String: Any])
        return reply["text"] as? String ?? ""
    }

    @discardableResult
    static func send(_ method: String, _ path: String, json: [String: Any]? = nil, body: Data? = nil, contentType: String? = nil,
                     headers: [String: String] = [:], timeout: Double = 20) async throws -> [String: Any] {
        var request = URLRequest(url: URL(string: base + path)!)
        request.httpMethod = method
        request.timeoutInterval = timeout
        request.setValue(version, forHTTPHeaderField: "X-Sayd-Version")
        request.setValue(device, forHTTPHeaderField: "X-Sayd-Device")
        if let token = Store.token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }
        if let json {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: json)
        } else if let body {
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        let data: Data, response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw Offline(message: unreachable)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let reply = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        if (200...299).contains(status) { return reply }
        await Account.shared.applyUsage(reply["usage"] as? [String: Any])
        throw ApiError(status: status, code: reply["error"] as? String ?? "server",
                       message: reply["message"] as? String ?? "Sayd's server answered \(status).")
    }
}

/// Google and Apple sign-in for iPhone, the same flows as the Mac (GoogleAuth.swift and AppleAuth.swift on `app`),
/// shown in Apple's sign-in sheet (ASWebAuthenticationSession) instead of the default browser.
/// Google: PKCE with the same Google client (it's tied to the bundle id com.yveskwameh.sayd, which the iPhone app shares),
/// then /v1/auth/google with Google's ID token. Apple: Sayd's server starts Apple's web sign-in and hands back
/// sayd://apple?state=…&code=…, traded with the verifier at /v1/auth/apple/finish. No server change needed.
@MainActor
enum WebSignIn {
    enum Failure: LocalizedError {
        case cancelled
        case failed(String)
        var errorDescription: String? {
            switch self {
            case .cancelled: return nil
            case .failed(let m): return m
            }
        }
    }

    static let googleClientID = "6285970191-236j02465hs34j6ocfavhdp65fq47rsi.apps.googleusercontent.com"
    static let googleScheme = "com.googleusercontent.apps.6285970191-236j02465hs34j6ocfavhdp65fq47rsi"

    /// Returns Sayd's session token and the account's email.
    static func google() async throws -> (String, String) {
        let verifier = randomString(48)
        let state = randomString(24)
        var c = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        let redirect = "\(googleScheme):/oauth2redirect"
        c.queryItems = [
            .init(name: "client_id", value: googleClientID),
            .init(name: "redirect_uri", value: redirect),
            .init(name: "response_type", value: "code"),
            .init(name: "scope", value: "openid email profile"),
            .init(name: "code_challenge", value: base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))),
            .init(name: "code_challenge_method", value: "S256"),
            .init(name: "state", value: state),
            .init(name: "prompt", value: "select_account"),
        ]
        let back = try await present(c.url!, scheme: googleScheme)
        let items = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard items.first(where: { $0.name == "state" })?.value == state,
              let code = items.first(where: { $0.name == "code" })?.value else {
            throw Failure.failed("Google sign-in didn't work. Try again, or use your email.")
        }
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let fields = ["code": code, "client_id": googleClientID, "code_verifier": verifier, "redirect_uri": redirect, "grant_type": "authorization_code"]
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        request.httpBody = fields.map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: allowed) ?? $0.value)" }
            .joined(separator: "&").data(using: .utf8)
        let (data, _) = try await URLSession.shared.data(for: request)
        guard let idToken = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["id_token"] as? String else {
            throw Failure.failed("Google sign-in didn't work. Try again, or use your email.")
        }
        let reply = try await Api.send("POST", "/v1/auth/google", json: ["idToken": idToken])
        return try finish(reply)
    }

    /// Apple's built-in Sign in with Apple sheet (what App Review expects on iPhone), then /v1/auth/apple/native.
    static func apple() async throws -> (String, String) {
        let cred = try await NativeApple.request()
        guard let data = cred.identityToken, let idToken = String(data: data, encoding: .utf8) else {
            throw Failure.failed("Sign in with Apple didn't work. Try again.")
        }
        let name = [cred.fullName?.givenName, cred.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
        let reply = try await Api.send("POST", "/v1/auth/apple/native", json: ["identityToken": idToken, "name": name])
        return try finish(reply)
    }

    private static func finish(_ reply: [String: Any]) throws -> (String, String) {
        Account.shared.apply(reply)
        guard let token = reply["token"] as? String else { throw Failure.failed("That didn't go through. Try again.") }
        let email = (reply["user"] as? [String: Any])?["email"] as? String ?? ""
        return (token, email)
    }

    /// Runs Apple's sheet and waits for the person's answer.
    private final class NativeApple: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
        private var cont: CheckedContinuation<ASAuthorizationAppleIDCredential, Error>?
        private static var current: NativeApple?

        @MainActor
        static func request() async throws -> ASAuthorizationAppleIDCredential {
            let me = NativeApple()
            current = me
            defer { current = nil }
            return try await withCheckedThrowingContinuation { cont in
                me.cont = cont
                let req = ASAuthorizationAppleIDProvider().createRequest()
                req.requestedScopes = [.fullName, .email]
                let c = ASAuthorizationController(authorizationRequests: [req])
                c.delegate = me
                c.presentationContextProvider = me
                c.performRequests()
            }
        }

        func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
            if let cred = authorization.credential as? ASAuthorizationAppleIDCredential { cont?.resume(returning: cred) }
            else { cont?.resume(throwing: Failure.failed("Sign in with Apple didn't work. Try again.")) }
            cont = nil
        }

        func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
            let cancelled = (error as? ASAuthorizationError)?.code == .canceled
            cont?.resume(throwing: cancelled ? Failure.cancelled : Failure.failed("Sign in with Apple didn't work. Try again, or use your email."))
            cont = nil
        }

        func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
            MainActor.assumeIsolated {
                UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
            }
        }
    }

    private static var session: ASWebAuthenticationSession?
    private static let anchor = Anchor()

    private static func present(_ url: URL, scheme: String) async throws -> URL {
        try await withCheckedThrowingContinuation { cont in
            let s = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { back, error in
                if let back { cont.resume(returning: back) }
                else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { cont.resume(throwing: Failure.cancelled) }
                else { cont.resume(throwing: Failure.failed("That sign-in didn't go through. Try again, or use your email.")) }
            }
            s.presentationContextProvider = anchor
            session = s
            s.start()
        }
    }

    private final class Anchor: NSObject, ASWebAuthenticationPresentationContextProviding {
        func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
            UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
        }
    }

    private static func randomString(_ bytes: Int) -> String {
        var data = Data(count: bytes)
        _ = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
        return base64URL(data)
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
