import Foundation
import Sentry

/// Crash reports (Yves, 6 Nov 2026): Sentry's free plan, data stored in the EU. Apple's own crash reports only cover
/// App Store and TestFlight apps, so a Sayd crash would otherwise never reach us.
///
/// Anonymous, like the usage data, and behind the same switch (Settings, AI and privacy, "Share anonymous usage
/// data"): no IP address (sendDefaultPii off), no user or install id, no device id, no Mac name or account name, no
/// locale or timezone, no breadcrumbs (they could hold window titles), no tracing, no session tracking. A report holds the crash itself: where in Sayd's code it
/// happened, the Sayd version and the macOS version.
enum CrashReports {
    /// Not a secret: it only allows sending reports to Sayd's Sentry project, never reading them.
    private static let dsn = "https://a2ad73071da1329a6147014c8b4c2c2f@o4512386739666944.ingest.de.sentry.io/4512386797731920"
    private static var running = false

    /// A dictation that failed on Sayd's side (not a lost connection), sent as a message so we hear about it without
    /// anyone writing in. Only the reason in plain words, never what was said. Nothing is sent with the switch off.
    static func reportProblem(_ what: String) {
        guard running else { return }
        SentrySDK.capture(message: "Dictation didn't go through: \(what)") { scope in scope.setLevel(.error) }
    }

    /// At launch, and whenever the switch changes.
    static func update() {
        let on = Telemetry.isEnabled
        if on && !running {
            start()
        } else if !on && running {
            SentrySDK.close()
            running = false
        }
    }

    private static func start() {
        SentrySDK.start { options in
            options.dsn = dsn
            options.debug = false
            options.sendDefaultPii = false
            options.enableAutoSessionTracking = false
            options.maxBreadcrumbs = 0
            options.enableNetworkBreadcrumbs = false
            options.enableCaptureFailedRequests = false
            options.releaseName = "sayd@\(SaydAPI.appVersion.replacingOccurrences(of: " (", with: "+").replacingOccurrences(of: ")", with: ""))"
            #if DEBUG
            options.environment = "debug"
            #else
            options.environment = "production"
            #endif
            options.beforeSend = { event in scrub(event) }
        }
        running = true
    }

    /// Removes anything that could point to a person or a Mac before a report leaves (checked against a real test
    /// report, 7 Nov 2026): the user and install id, the Mac's name, breadcrumbs, the hashed device id
    /// (device_app_hash), the locale and timezone (culture), and the macOS account name inside file paths.
    private static func scrub(_ event: Event) -> Event {
        event.user = nil
        event.serverName = nil
        event.breadcrumbs = nil
        event.tags?.removeValue(forKey: "app.device")
        if var context = event.context {
            context.removeValue(forKey: "culture")
            context["app"]?.removeValue(forKey: "device_app_hash")
            context["device"]?.removeValue(forKey: "name")
            context["device"]?.removeValue(forKey: "locale")
            event.context = context
        }
        for meta in event.debugMeta ?? [] { meta.codeFile = meta.codeFile.map(hidePath) }
        let frames = (event.threads ?? []).flatMap { $0.stacktrace?.frames ?? [] }
            + (event.exceptions ?? []).flatMap { $0.stacktrace?.frames ?? [] }
        for frame in frames {
            frame.package = frame.package.map(hidePath)
            frame.fileName = frame.fileName.map(hidePath)
        }
        return event
    }

    /// "/Users/yves/Library/…" becomes "/Users/~/Library/…".
    private static func hidePath(_ path: String) -> String {
        path.replacingOccurrences(of: #"/Users/[^/]+/"#, with: "/Users/~/", options: .regularExpression)
    }

    /// Developer pane: sends a test report, to check reports reach Sentry.
    static func sendTest() {
        if !running { start() }
        SentrySDK.capture(message: "Test report from Sayd's Developer settings")
    }
}
