package com.yveskwameh.sayd

import android.content.Context
import io.sentry.Sentry
import io.sentry.SentryLevel
import io.sentry.android.core.SentryAndroid

/**
 * Crash reports (12 Nov 2026), the Android side of the Mac's CrashReports.swift: Sentry's free plan, data stored in
 * the EU, project sayd-android. Without it a crash on a tester's phone never reaches us (this morning's crash was
 * only found because the phone was on a cable).
 *
 * Anonymous, like the Mac, and behind Settings › AI and privacy › Share crash reports (on by default, like the Mac's
 * switch): no IP address, no user or install id, no device or account name, no breadcrumbs (they could hold what
 * was on screen), no screenshots or view trees, no sessions, no tracing. A report holds the crash itself: where in
 * Sayd's code it happened, the Sayd version and the Android version and phone model.
 */
object CrashReports {
    /** Not a secret: it only allows sending reports to the sayd-android project, never reading them. */
    private const val DSN = "https://c26e063ab650f1d32b7959028f39e587@o4512386739666944.ingest.de.sentry.io/4512418259206224"
    private var running = false

    /** At launch (SaydApplication), and whenever the switch changes. */
    fun update(c: Context) {
        val on = Store.shareCrashReports(c)
        if (on && !running) start(c)
        else if (!on && running) {
            Sentry.close()
            running = false
        }
    }

    private fun start(c: Context) {
        try {
            SentryAndroid.init(c.applicationContext) { o ->
                o.dsn = DSN
                o.isDebug = false
                o.isSendDefaultPii = false
                o.isEnableAutoSessionTracking = false
                o.maxBreadcrumbs = 0
                o.isAttachScreenshot = false
                o.isAttachViewHierarchy = false
                o.isEnableUserInteractionBreadcrumbs = false
                o.isEnableActivityLifecycleBreadcrumbs = false
                o.isEnableAppLifecycleBreadcrumbs = false
                o.isEnableSystemEventBreadcrumbs = false
                o.isEnableNetworkEventBreadcrumbs = false
                o.isEnableAppComponentBreadcrumbs = false
                o.tracesSampleRate = null
                o.release = "sayd-android@${BuildConfig.VERSION_NAME}+${BuildConfig.VERSION_CODE}"
                o.environment = if (BuildConfig.DEBUG) "debug" else "production"
                o.setBeforeSend { event, _ ->
                    event.user = null
                    event.serverName = null
                    event.breadcrumbs = null
                    event.contexts.device?.let { d -> d.name = null; d.timezone = null; d.locale = null; d.id = null }
                    event
                }
            }
            running = true
        } catch (e: Exception) {
            SaydLog.add("crash reports: couldn't start (${e.javaClass.simpleName})")
        }
    }

    /**
     * A failure on Sayd's side that didn't crash the app (Problems.kt): a short message, no words from the person.
     * Only when crash reports are on.
     */
    fun reportProblem(c: Context, what: String) {
        if (!Store.shareCrashReports(c)) return
        try {
            if (!running) start(c)
            Sentry.captureMessage(what, SentryLevel.ERROR)
        } catch (_: Exception) {}
    }

    /** Debug builds: sends a test report, to check reports reach Sentry. Nothing crashes. */
    fun sendTest(c: Context) {
        if (!running) start(c)
        Sentry.captureMessage("Test report from Sayd for Android's Test log", SentryLevel.INFO)
        SaydLog.add("crash reports: test report sent")
    }
}
