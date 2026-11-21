package com.yveskwameh.sayd

import android.app.Application
import android.content.Context
import com.posthog.PersonProfiles
import com.posthog.PostHog
import com.posthog.android.PostHogAndroid
import com.posthog.android.PostHogAndroidConfig

/**
 * Product analytics and session replay with PostHog (build 22, Yves 20 Nov 2026: on by default, with an off switch).
 * EU cloud, free tier (1 million events and 2,500 phone recordings a month). Settings › AI and privacy › Share how you
 * use Sayd turns it off.
 *
 * What it sees: which screens open and which buttons are tapped, and replays of Sayd's own screens recorded as
 * screenshots with every piece of text and every image hidden, so a replay never shows what someone said or what Sayd
 * wrote. Anonymous: no account id, email or name is ever sent (person profiles off), and the phone's log isn't sent.
 * Only Sayd's own screens are recorded, never other apps or the strip over them.
 *
 * The project token is public (it can only send events) and comes from the build: -PposthogToken=phc_… or
 * POSTHOG_TOKEN in ~/.gradle/gradle.properties. Without one, analytics stays off.
 */
object Analytics {
    private const val HOST = "https://eu.i.posthog.com"
    private var started = false

    /** At launch (SaydApplication), and whenever the switch changes. */
    fun update(c: Context) {
        val token = BuildConfig.POSTHOG_TOKEN
        if (token.isBlank()) return
        val on = Store.shareUsage(c)
        try {
            if (on && !started) start(c.applicationContext as Application, token)
            else if (on) PostHog.optIn()
            else if (started) PostHog.optOut()
        } catch (e: Exception) {
            SaydLog.add("analytics: couldn't change (${e.javaClass.simpleName})")
        }
    }

    private fun start(app: Application, token: String) {
        val config = PostHogAndroidConfig(projectToken = token, host = HOST).apply {
            personProfiles = PersonProfiles.NEVER
            captureDeepLinks = false
            capturePushNotificationSubscriptions = false
            capturePushNotificationOpened = false
            sessionReplay = true
            sessionReplayConfig.screenshot = true
            sessionReplayConfig.maskAllTextInputs = true
            sessionReplayConfig.maskAllImages = true
            sessionReplayConfig.captureLogcat = false
            debug = false
        }
        PostHogAndroid.setup(app, config)
        started = true
        SaydLog.add("analytics: on")
    }
}
