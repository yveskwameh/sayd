package com.yveskwameh.sayd

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Keeps Sayd up to date by itself, the Android side of the Mac's Updates.swift (Sparkle) and Windows' Updates.cs
 * (Velopack). Only the "direct" build (from getsayd.xyz) does this. A Play Store copy is updated by Google Play.
 *
 * Next to the releases (download.getsayd.xyz/android, Cloudflare R2 bucket sayd-downloads, folder android) sits
 * update.json, written by scripts/publish-android-update.sh:
 *   "version": "0.0.5", "code": 5, "apk": "sayd-0.0.5.apk", "sha256": "...", "notes": "...",
 *   "important": a version code. Copies older than it show the update more clearly.
 *   "minimum":   a version code. Copies older than it can't dictate until they update.
 *
 * Checked a quarter of a minute after Sayd opens, then every four hours while it's open. The download is quiet and
 * checked twice before it's offered: its SHA-256 must match update.json, and it must be signed with the same key as
 * the installed app. Installing it: on Android 12 and up Sayd asks for no confirmation once it's allowed to install
 * apps (UPDATE_PACKAGES_WITHOUT_USER_ACTION), so after the first time an update installs by itself in a few seconds.
 */
object Updates {
    private const val FEED_URL = "https://download.getsayd.xyz/android"
    /** Debug builds can be pointed at a test feed: adb shell am start ... --es updateFeed http://localhost:8000 */
    @Volatile var debugFeed: String? = null
    private val FEED get() = if (BuildConfig.DEBUG) debugFeed ?: FEED_URL else FEED_URL

    enum class State { Idle, Checking, Downloading, Ready, Installing, UpToDate, Failed, Off }

    @Volatile var state = if (BuildConfig.SELF_UPDATE) State.Idle else State.Off
        private set
    @Volatile var newVersion: String? = null
        private set
    @Volatile var notes: String = ""
        private set
    /** This copy is older than the last important release. */
    @Volatile var important = false
        private set
    /** This copy is older than the minimum: dictation waits until it updates. */
    @Volatile var required = false
        private set
    /** Called on the main thread whenever any of the above changes. */
    var changed: (() -> Unit)? = null

    private val main = Handler(Looper.getMainLooper())
    private var apk: File? = null
    private var started = false

    /** From MainActivity: first check after 15 seconds, then every four hours. */
    fun start(c: Context) {
        // Debug builds only check when asked (Settings, or a test feed), like the Mac's debug builds.
        if (!BuildConfig.SELF_UPDATE || BuildConfig.DEBUG || started) return
        started = true
        val app = c.applicationContext
        val again = object : Runnable {
            override fun run() {
                check(app)
                main.postDelayed(this, 4 * 3600_000L)
            }
        }
        main.postDelayed(again, 15_000)
    }

    @Volatile private var lastCheck = 0L
    private var appCtx: Context? = null
    private val soon = Runnable { appCtx?.let { check(it) } }

    /**
     * From MainActivity each time Sayd comes to the front. Swiping Sayd away doesn't end it while the strip is on (the
     * accessibility service keeps it running), so start() alone could leave someone a release behind for four hours.
     * Checks 15 seconds after opening when the last check is over 30 minutes old.
     */
    fun opened(c: Context) {
        if (!BuildConfig.SELF_UPDATE || BuildConfig.DEBUG || !started) return
        if (System.currentTimeMillis() - lastCheck < 30 * 60_000L) return
        appCtx = c.applicationContext
        main.removeCallbacks(soon)
        main.postDelayed(soon, 15_000)
    }

    fun check(c: Context) {
        if (!BuildConfig.SELF_UPDATE || state == State.Checking || state == State.Downloading || state == State.Installing) return
        set(State.Checking)
        lastCheck = System.currentTimeMillis()
        Thread {
            try {
                val info = JSONObject(get("$FEED/update.json"))
                val code = info.optInt("code", 0)
                important = BuildConfig.VERSION_CODE < info.optInt("important", 0)
                required = BuildConfig.VERSION_CODE < info.optInt("minimum", 0)
                if (code <= BuildConfig.VERSION_CODE) {
                    SaydLog.add("update: up to date (${BuildConfig.VERSION_NAME})")
                    set(State.UpToDate)
                    return@Thread
                }
                newVersion = info.optString("version")
                notes = info.optString("notes").lines().take(3).joinToString("\n")
                val file = File(c.cacheDir, "updates/sayd-$code.apk").apply { parentFile?.mkdirs() }
                if (!file.exists() || sha256(file) != info.optString("sha256").lowercase()) {
                    set(State.Downloading)
                    download("$FEED/${info.optString("apk")}", file)
                }
                when {
                    sha256(file) != info.optString("sha256").lowercase() -> fail(file, "the download didn't match update.json")
                    !sameSigner(c, file) -> fail(file, "the download isn't signed with Sayd's key")
                    else -> {
                        apk = file
                        SaydLog.add("update: $newVersion ready")
                        set(State.Ready)
                    }
                }
            } catch (e: Exception) {
                SaydLog.add("update: check failed (${e.javaClass.simpleName})")
                set(State.Failed)
            }
        }.start()
    }

    /** Installs the downloaded update. Asks for "Install unknown apps" the first time. Sayd restarts by itself. */
    fun install(c: Context, askPermission: (Intent) -> Unit) {
        val file = apk ?: return
        if (!c.packageManager.canRequestPackageInstalls()) {
            askPermission(Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:${c.packageName}")))
            return
        }
        set(State.Installing)
        c.getSharedPreferences("sayd", Context.MODE_PRIVATE).edit().putLong("updateTappedAt", System.currentTimeMillis()).apply()
        Thread {
            try {
                val installer = c.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(c.packageName)
                    if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                }
                val id = installer.createSession(params)
                installer.openSession(id).use { session ->
                    session.openWrite("sayd.apk", 0, file.length()).use { out -> file.inputStream().use { it.copyTo(out) }; session.fsync(out) }
                    val intent = Intent(c, UpdateReceiver::class.java)
                    val pending = PendingIntent.getBroadcast(c, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
                    session.commit(pending.intentSender)
                }
                SaydLog.add("update: installing $newVersion")
            } catch (e: Exception) {
                SaydLog.add("update: install failed (${e.javaClass.simpleName})")
                installFailed(c, cancelled = false)
            }
        }.start()
    }

    /**
     * Android didn't install the update (refused, or the person cancelled its confirm). Before 15 Nov 2026 this only
     * reached the log, and the card stayed on "Updating", which looked like it had worked. Now the card offers Update
     * again (the download is still there) and Sayd says what happened.
     */
    fun installFailed(c: Context, cancelled: Boolean) {
        set(if (apk?.exists() == true) State.Ready else State.Failed)
        val text = if (cancelled) "The update was cancelled. Tap Update when you're ready."
            else "Sayd couldn't install the update. Tap Update to try again."
        main.post { android.widget.Toast.makeText(c.applicationContext, text, android.widget.Toast.LENGTH_LONG).show() }
    }

    private fun fail(file: File, why: String) {
        file.delete()
        SaydLog.add("update: not offered, $why")
        set(State.Failed)
    }

    private fun set(s: State) {
        state = s
        main.post { changed?.invoke() }
    }

    private fun get(url: String): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000; conn.readTimeout = 15_000
        conn.setRequestProperty("Cache-Control", "no-cache")
        return conn.inputStream.bufferedReader().use { it.readText() }.also { conn.disconnect() }
    }

    private fun download(url: String, to: File) {
        val part = File(to.path + ".part")
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000; conn.readTimeout = 60_000
        conn.inputStream.use { input -> part.outputStream().use { input.copyTo(it) } }
        conn.disconnect()
        part.renameTo(to)
    }

    private fun sha256(f: File): String {
        if (!f.exists()) return ""
        val md = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { s -> val buf = ByteArray(65536); while (true) { val n = s.read(buf); if (n < 0) break; md.update(buf, 0, n) } }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    /** The downloaded APK must be signed by the same key as the Sayd that's installed. */
    private fun sameSigner(c: Context, f: File): Boolean {
        val pm = c.packageManager
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val new = pm.getPackageArchiveInfo(f.path, flags)?.signingInfo?.apkContentsSigners ?: return false
        val mine = pm.getPackageInfo(c.packageName, flags).signingInfo?.apkContentsSigners ?: return false
        return new.map { it.toCharsString() }.toSet() == mine.map { it.toCharsString() }.toSet()
    }
}

/** Hears back from Android's installer: asks the person once when Android still wants a confirmation. */
class UpdateReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (confirm != null) c.startActivity(confirm)
                SaydLog.add("update: Android asked to confirm")
            }
            PackageInstaller.STATUS_SUCCESS -> SaydLog.add("update: installed")
            else -> {
                SaydLog.add("update: install failed ($status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)})")
                Updates.installFailed(c, cancelled = status == PackageInstaller.STATUS_FAILURE_ABORTED)
            }
        }
    }
}

/** Sayd was just replaced by its own update. If the person started it from the open app, open it again. */
class UpdatedReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        SaydLog.init(c)
        SaydLog.add("update: now ${BuildConfig.VERSION_NAME}")
        val prefs = c.getSharedPreferences("sayd", Context.MODE_PRIVATE)
        val asked = prefs.getLong("updateTappedAt", 0L)
        prefs.edit().remove("updateTappedAt").apply()
        if (System.currentTimeMillis() - asked > 5 * 60_000L) return
        try {
            c.startActivity(Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            SaydLog.add("update: couldn't reopen (${e.javaClass.simpleName})")
        }
    }
}
