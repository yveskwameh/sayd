import ActivityKit
import Foundation

/// The Sayd session shown on the Lock Screen and in the Dynamic Island.
/// Shared by the app (starts and updates it) and the widget extension (draws it).
struct SessionActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// listening, working or ready
        var phase: String
        /// When the session ends by itself, if it has a length.
        var endsAt: Date?
    }
}
