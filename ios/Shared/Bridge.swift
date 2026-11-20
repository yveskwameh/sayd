import Foundation

/// How the Sayd app, the Sayd keyboard and the Live Activity talk to each other during a session.
/// Messages are Darwin notifications (no data, just a name). The data sits in the App Group's UserDefaults,
/// which the keyboard can read only with Full Access.
enum Bridge {
    static let defaults = UserDefaults(suiteName: SaydShared.appGroup) ?? .standard

    enum Note: String {
        /// Keyboard to app: start keeping what's said (the mic was tapped).
        case start = "com.yveskwameh.sayd.start"
        /// Keyboard or Live Activity to app: done talking, write it up.
        case stop = "com.yveskwameh.sayd.stop"
        /// Keyboard or Live Activity to app: throw this dictation away.
        case cancel = "com.yveskwameh.sayd.cancel"
        /// Live Activity or keyboard to app: end the session.
        case end = "com.yveskwameh.sayd.end"
        /// App to keyboard: the phase changed (read Key.phase).
        case state = "com.yveskwameh.sayd.state"
        /// App to keyboard: new live words (read Key.live).
        case live = "com.yveskwameh.sayd.live"
    }

    enum Key {
        /// off, ready, listening, writing, added, problem
        static let phase = "session.phase"
        static let heartbeat = "session.heartbeat"
        static let endsAt = "session.endsAt"
        static let startedAt = "session.startedAt"
        static let live = "session.live"
        static let request = "session.request"
        static let resultFor = "session.resultFor"
        static let resultText = "session.resultText"
        static let resultMode = "session.resultMode"
        static let problem = "session.problem"
        /// The writing style, the same key as the app's Store.mode.
        static let mode = "mode"
    }

    /// The app writes a heartbeat every 2 seconds while a session runs. Older than 6 seconds means the app was stopped.
    static var sessionOn: Bool {
        let beat = defaults.double(forKey: Key.heartbeat)
        return beat > 0 && Date().timeIntervalSince1970 - beat < 6 && (defaults.string(forKey: Key.phase) ?? "off") != "off"
    }

    static func post(_ note: Note) {
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(note.rawValue as CFString), nil, nil, true)
    }

    private static var handlers: [String: () -> Void] = [:]

    /// Calls `handler` on the main thread whenever `note` is posted, from any process.
    static func observe(_ note: Note, _ handler: @escaping () -> Void) {
        let first = handlers[note.rawValue] == nil
        handlers[note.rawValue] = handler
        guard first else { return }
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, name, _, _ in
            guard let key = name?.rawValue as String? else { return }
            DispatchQueue.main.async { Bridge.handlers[key]?() }
        }, note.rawValue as CFString, nil, .deliverImmediately)
    }
}
