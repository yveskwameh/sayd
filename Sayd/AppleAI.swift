import Foundation
import FoundationModels

/// Apple's on-device AI (Foundation Models), which only exists on macOS 26 and later.
/// Sayd runs on macOS 14 and later (Yves, 9 Nov 2026), so everything that touches Apple's model lives here,
/// behind availability checks. On older macOS, `available` is false and Sayd writes with Qwen or the cloud.
@MainActor
final class AppleAI {
    /// One session per set of instructions (a writing style), kept between dictations so the instructions are read once.
    /// Stored as AnyObject because LanguageModelSession doesn't exist before macOS 26.
    private var sessions: [String: AnyObject] = [:]

    var available: Bool {
        guard #available(macOS 26, *) else { return false }
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    func prewarm(_ instructions: String) {
        guard #available(macOS 26, *) else { return }
        session(for: instructions).prewarm()
    }

    /// Rewrites with the style's own session, then drops it so dictations never mix.
    func rewrite(_ instructions: String, prompt: String) async throws -> String {
        guard #available(macOS 26, *) else { throw AIWriter.Failure.unavailable }
        let session = session(for: instructions)
        defer { sessions[instructions] = nil }
        return try await session.respond(to: prompt, options: GenerationOptions(samplingMode: .greedy)).content
    }

    /// A one-off answer with its own instructions, such as a summary.
    func answer(instructions: String, prompt: String) async throws -> String {
        guard #available(macOS 26, *) else { throw AIWriter.Failure.unavailable }
        let session = LanguageModelSession(instructions: instructions)
        return try await session.respond(to: prompt, options: GenerationOptions(samplingMode: .greedy)).content
    }

    @available(macOS 26, *)
    private func session(for instructions: String) -> LanguageModelSession {
        if let existing = sessions[instructions] as? LanguageModelSession, !existing.isResponding { return existing }
        let session = LanguageModelSession(instructions: instructions)
        sessions[instructions] = session
        return session
    }

    /// What Settings shows about Apple's AI.
    static func describe() -> String {
        guard #available(macOS 26, *) else { return "Apple AI: needs macOS 26" }
        switch SystemLanguageModel.default.availability {
        case .available: return "Apple AI: ready"
        case .unavailable(.deviceNotEligible): return "Apple AI: not supported on this Mac"
        case .unavailable(.appleIntelligenceNotEnabled): return "Apple AI: Apple Intelligence is off"
        case .unavailable(.modelNotReady): return "Apple AI: still downloading"
        case .unavailable: return "Apple AI: unavailable"
        }
    }
}
