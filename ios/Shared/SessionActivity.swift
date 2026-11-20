import ActivityKit
import AppIntents
import Foundation

/// The Sayd session on the Lock Screen and in the Dynamic Island (Live Activity B, word blocks).
/// The app starts and updates it, the widget extension draws it.
struct SessionActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// ready (session on, waiting), listening or writing
        var phase: String
        /// The writing style's short name, like Polish.
        var style: String
        /// When the session ends if nobody talks.
        var endsAt: Date
        /// When this dictation started, for the timer while listening.
        var startedAt: Date?
        /// Twelve loudness values, 0 to 1, for the word blocks.
        var levels: [Double]
    }
}

/// Done on the Live Activity: write up what was said.
struct SessionDoneIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Done"
    func perform() async throws -> some IntentResult { Bridge.post(.stop); return .result() }
}

/// Cancel on the Live Activity: throw this dictation away.
struct SessionCancelIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Cancel"
    func perform() async throws -> some IntentResult { Bridge.post(.cancel); return .result() }
}

/// End session on the Live Activity.
struct SessionEndIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "End session"
    func perform() async throws -> some IntentResult { Bridge.post(.end); return .result() }
}
