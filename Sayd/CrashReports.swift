import Foundation
import Sentry

/// Crash reports (Yves, 6 Nov 2026): Sentry's free plan, data stored in the EU. Apple's own crash reports only cover
/// App Store and TestFlight apps, so a Sayd crash would otherwise never reach us.
///
/// Anonymous, like the usage data, and behind the same switch (Settings, AI and privacy, "Share anonymous usage
/// data"): no IP address (sendDefaultPii off), no user or install id, no Mac name, no breadcrumbs (they could hold
/// window titles), no tracing, no session tracking. A report holds the crash itself: where in Sayd's code it
/// happened, the Sayd version and the macOS version.
enum CrashReports {
    /// Not a secret: it only allows sending reports to Sayd's Sentry project, never reading them.
    private static let dsn = "https://a2ad73071da1329a6147014c8b4c2c2f@o4512386739666944.ingest.de.sentry.io/4512386797731920"
    private static var running = false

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
            options.beforeSend = { event in
                // Nothing that could point to a person or a Mac.
                event.user = nil
                event.serverName = nil
                event.breadcrumbs = nil
                if var device = event.context?["device"] {
                    device.removeValue(forKey: "name")
                    event.context?["device"] = device
                }
                return event
            }
        }
        running = true
    }

    /// Developer pane: sends a test report, to check reports reach Sentry.
    static func sendTest() {
        if !running { start() }
        SentrySDK.capture(message: "Test report from Sayd's Developer settings")
    }
}
