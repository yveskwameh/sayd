package com.yveskwameh.sayd

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability
import com.google.android.play.core.review.ReviewManagerFactory

/**
 * Updates and reviews through Google Play (build 22, Yves 20 Nov 2026). Play build only; the direct build keeps its own
 * updater (Updates.kt).
 *
 * Updates: Google's in-app update. Flexible by default: Google asks once, downloads in the background while Sayd keeps
 * working, then Sayd's own slim bar on Home (U2) says it's ready with Restart. A release sent with in-app update
 * priority 4 or 5 (set through the Play Developer API when the release is created) uses Google's full-screen update
 * instead, for a broken build. Google's own ask for a flexible update shows at most once every three days per version.
 *
 * Reviews: Google's In-App Review card. Google decides whether it shows and limits how often.
 */
object PlayUpdates {
    enum class State { Off, Idle, Downloading, Ready }

    @Volatile var state = if (BuildConfig.SELF_UPDATE) State.Off else State.Idle
        private set
    /** 0 to 1 while downloading. */
    @Volatile var progress = 0f
        private set
    /** Called on the main thread when state or progress change. */
    var changed: (() -> Unit)? = null

    private var manager: AppUpdateManager? = null
    private val listener = InstallStateUpdatedListener { s ->
        when (s.installStatus()) {
            InstallStatus.DOWNLOADING -> {
                val total = s.totalBytesToDownload()
                progress = if (total > 0) s.bytesDownloaded().toFloat() / total else 0f
                set(State.Downloading)
            }
            InstallStatus.DOWNLOADED -> { SaydLog.add("play update: downloaded"); set(State.Ready) }
            InstallStatus.FAILED, InstallStatus.CANCELED -> set(State.Idle)
            else -> {}
        }
    }

    /** From MainActivity on every resume: picks up a finished download, resumes a must-update, or offers a new one. */
    fun check(a: Activity, launcher: ActivityResultLauncher<IntentSenderRequest>) {
        if (BuildConfig.SELF_UPDATE || BuildConfig.DEBUG) return
        val m = manager ?: AppUpdateManagerFactory.create(a.applicationContext).also { manager = it; it.registerListener(listener) }
        m.appUpdateInfo.addOnSuccessListener { info ->
            when {
                info.installStatus() == InstallStatus.DOWNLOADED -> set(State.Ready)
                // A must-update that was interrupted: show Google's screen again.
                info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS ->
                    start(m, info, launcher, AppUpdateType.IMMEDIATE)
                info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE -> offer(a, m, info, launcher)
            }
        }.addOnFailureListener { SaydLog.add("play update: couldn't check (${it.javaClass.simpleName})") }
    }

    private fun offer(c: Context, m: AppUpdateManager, info: AppUpdateInfo, launcher: ActivityResultLauncher<IntentSenderRequest>) {
        if (info.updatePriority() >= 4 && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
            SaydLog.add("play update: important (${info.availableVersionCode()}), full screen")
            start(m, info, launcher, AppUpdateType.IMMEDIATE)
            return
        }
        if (!info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) return
        val prefs = c.getSharedPreferences("sayd", Context.MODE_PRIVATE)
        val key = "playUpdateAsked${info.availableVersionCode()}"
        if (System.currentTimeMillis() - prefs.getLong(key, 0L) < 3 * 24 * 3600_000L) return
        prefs.edit().putLong(key, System.currentTimeMillis()).apply()
        SaydLog.add("play update: offering ${info.availableVersionCode()}")
        start(m, info, launcher, AppUpdateType.FLEXIBLE)
    }

    private fun start(m: AppUpdateManager, info: AppUpdateInfo, launcher: ActivityResultLauncher<IntentSenderRequest>, type: Int) {
        try {
            m.startUpdateFlowForResult(info, launcher, AppUpdateOptions.newBuilder(type).build())
        } catch (e: Exception) {
            SaydLog.add("play update: couldn't start (${e.javaClass.simpleName})")
        }
    }

    /** The U2 bar's Restart: Google installs the downloaded update and opens Sayd again. */
    fun restart() {
        manager?.completeUpdate()
    }

    private fun set(s: State) {
        state = s
        android.os.Handler(android.os.Looper.getMainLooper()).post { changed?.invoke() }
    }

    // MARK: Reviews

    /** Google's review card. done(true) once Google's flow finished, done(false) when it couldn't start. */
    fun askReview(a: Activity, done: (Boolean) -> Unit) {
        val rm = ReviewManagerFactory.create(a.applicationContext)
        rm.requestReviewFlow().addOnCompleteListener { req ->
            if (!req.isSuccessful) {
                SaydLog.add("review: couldn't start")
                done(false)
                return@addOnCompleteListener
            }
            rm.launchReviewFlow(a, req.result).addOnCompleteListener {
                SaydLog.add("review: Google's card finished")
                done(true)
            }
        }
    }

    /**
     * Settings › Rate Sayd. Google's card, but Google shows it only a few times a year, so after the first tap (or if the
     * card can't start) the row opens Sayd's page in the Play Store instead, where a rating can always be left.
     */
    fun rate(a: Activity) {
        val prefs = a.getSharedPreferences("sayd", Context.MODE_PRIVATE)
        val recent = System.currentTimeMillis() - prefs.getLong("rateTappedAt", 0L) < 30L * 24 * 3600_000L
        prefs.edit().putLong("rateTappedAt", System.currentTimeMillis()).apply()
        if (recent) return openStore(a)
        askReview(a) { ok -> if (!ok) openStore(a) }
    }

    private fun openStore(a: Activity) {
        try {
            a.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=${a.packageName}")).setPackage("com.android.vending"))
        } catch (_: Exception) {
            a.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=${a.packageName}")))
        }
    }
}
