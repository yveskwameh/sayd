package com.yveskwameh.sayd.ui

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import com.yveskwameh.sayd.Account
import com.yveskwameh.sayd.BubbleService
import com.yveskwameh.sayd.Store
import com.yveskwameh.sayd.Writer
import java.util.Calendar

enum class Screen { SignIn, Setup, Main }
enum class Tab { Home, History, Settings }
/** Pages that slide in over the tabs. The first seven are the desktop's Settings panes, in the same order. */
enum class Detail { None, General, Appearance, Shortcuts, Microphone, Styles, Privacy, Account, Dictionary, AppStyles, Hidden, Progress, Log, DeleteAccount }

/** What the talk screen is doing. */
sealed class Talk {
    data object Closed : Talk()
    data object Listening : Talk()
    data class Writing(val mode: String) : Talk()
    data class Result(val raw: String, val text: String, val mode: String, val note: String?) : Talk()
    /** `ours` when it went wrong on Sayd's side: the screen then offers to send a report (Problems.kt). */
    data class Problem(val message: String, val ours: Boolean = false, val note: String? = null) : Talk()
}

/** The four styles in the order the pill shows them. */
val pillModes = listOf("polish", "instant", "structure", "pidgin")

/** Everything the screens read. Lives as long as the activity; refresh() re-reads the phone. */
class SaydState(private val app: Context) {
    var screen by mutableStateOf(Screen.SignIn)
    var tab by mutableStateOf(Tab.Home)
    /** Open pages, the top one last. General then Hidden in goes back to General. */
    var details by mutableStateOf<List<Detail>>(emptyList())
    val detail: Detail get() = details.lastOrNull() ?: Detail.None
    fun openDetail(d: Detail) { if (details.lastOrNull() != d) details = details + d }
    fun backDetail() { details = details.dropLast(1) }
    fun closeDetails() { details = emptyList() }

    var signedIn by mutableStateOf(false)
    var email by mutableStateOf<String?>(null)
    var planTitle by mutableStateOf("Free")
    var isPro by mutableStateOf(false)
    /** Bumped when Google Play's prices or a purchase change (Billing.kt), so Plan and account redraws. */
    var billing by mutableStateOf(0)
    var cloudLeft by mutableIntStateOf(Account.FREE_CLOUD_WORDS)

    var micOn by mutableStateOf(false)
    var bubbleOn by mutableStateOf(false)
    var batteryOn by mutableStateOf(false)

    /** Setup card on top: 0 microphone, 1 typing (Accessibility), 2 battery, 3 "You're set". */
    var setupStep by mutableIntStateOf(0)

    var mode by mutableStateOf("polish")
    var history by mutableStateOf<List<Store.Entry>>(emptyList())
    /** Streak, week and level, worked out once per History change. */
    var stats by mutableStateOf(Stats(emptyList()))
    /** Words a day for the streak card. */
    var goal by mutableIntStateOf(1500)
    /** Recordings that didn't go through, newest first, kept until tried again or deleted (Recordings.kt). */
    var failed by mutableStateOf<List<com.yveskwameh.sayd.Recordings.Rec>>(emptyList())
    /** The recording kept with each History dictation, by the dictation's time. */
    var recordings by mutableStateOf<Map<Long, com.yveskwameh.sayd.Recordings.Rec>>(emptyMap())
    /** Failed recordings being tried again right now. */
    var retrying by mutableStateOf<Set<Long>>(emptySet())
    /** Settings › AI and privacy › Keep recordings: 7, 30, -1 (until deleted) or 0 (only ones that fail). */
    var keepRecordings by mutableIntStateOf(30)
    var recordingsBytes by mutableStateOf(0L)
    var dictionary by mutableStateOf<List<String>>(emptyList())
    var duck by mutableStateOf(true)
    var shareCrashReports by mutableStateOf(true)
    /** Goes up whenever the updater's state changes, so screens showing it redraw. */
    var updates by mutableIntStateOf(0)
    /** How the mic shows over other apps: strip, corner, field or bubble (Store.micStyle). */
    var micStyle by mutableStateOf("strip")
    /** "system", "light" or "dark", like the desktop's Appearance setting. */
    var appearance by mutableStateOf("system")
    var tucked by mutableStateOf<Set<String>>(emptySet())
    var appStyles by mutableStateOf<Map<String, String>>(emptyMap())
    /** History row to open (from a Recent card). */
    var openEntry by mutableStateOf(0L)

    var talk by mutableStateOf<Talk>(Talk.Closed)
    /** The first dictation after setup: the flood grows from the big mic in the middle. */
    var firstTalk by mutableStateOf(false)
    /** Time of a dictation that just landed in Recent, so it drops in. */
    var justAdded by mutableStateOf(0L)

    // Where things sit on screen, for the flood and the tape opening.
    var micCenter by mutableStateOf(Offset.Zero)
    var bigMicCenter by mutableStateOf(Offset.Zero)
    var tapeBounds by mutableStateOf(Rect.Zero)
    var dockBounds by mutableStateOf(Rect.Zero)

    var toast by mutableStateOf<String?>(null)
    /** A question before anything that can't be taken back (Confirm.kt). Shown over everything. */
    var confirm by mutableStateOf<ConfirmRequest?>(null)
    /** The week question, the feedback sheet or its thank-you (Sheets.kt). Shown over everything but a confirm. */
    var sheet by mutableStateOf<Sheet?>(null)
    /** A sheet asked for from outside the screens (thumbs down in another app), opened once Sayd is on screen. */
    var pendingSheet by mutableStateOf<Sheet?>(null)
    /** Settings › AI and privacy › Share how you use Sayd (Analytics.kt). */
    var shareUsage by mutableStateOf(true)
    /** Debug builds: shows the sign-in screens over a signed-in account, without signing out. */
    var previewSignIn = false

    /** Re-reads the phone. Only the first call (and signing out) decides which screen shows. */
    fun refresh(initial: Boolean = false) {
        signedIn = Store.token(app) != null
        email = Store.email(app)
        planTitle = Account.planTitle
        isPro = Account.isPro
        cloudLeft = Account.cloudLeft
        micOn = app.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        bubbleOn = bubbleEnabled()
        batteryOn = app.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(app.packageName)
        mode = Store.mode(app)
        val h = Store.history(app)
        val g = Store.goal(app)
        if (h != history || g != goal) { history = h; goal = g; stats = Stats(h, g) }
        val all = com.yveskwameh.sayd.Recordings.all(app)
        failed = all.filter { it.failed && it.file != null }
        recordings = all.filter { it.status == "done" && it.entry != 0L && it.file != null }.associateBy { it.entry }
        keepRecordings = com.yveskwameh.sayd.Recordings.keepDays(app)
        recordingsBytes = com.yveskwameh.sayd.Recordings.bytesUsed(app)
        dictionary = Store.dictionary(app)
        duck = Store.duck(app)
        shareCrashReports = Store.shareCrashReports(app)
        shareUsage = Store.shareUsage(app)
        micStyle = Store.micStyle(app)
        appearance = Store.appearance(app)
        tucked = Store.tuckedApps(app)
        appStyles = Store.appStyles(app)
        if (!previewSignIn && (initial || !signedIn || screen == Screen.SignIn)) {
            when {
                !signedIn -> screen = Screen.SignIn
                !Store.setupDone(app) -> startSetup()
                else -> screen = Screen.Main
            }
        }
    }

    /** Whether a setup card's permission is on: 0 microphone, 1 typing, 2 battery. */
    fun granted(step: Int) = when (step) {
        0 -> micOn
        1 -> bubbleOn
        2 -> batteryOn
        else -> true
    }

    /** The card whose Android screen the person was sent to, so coming back moves on only for that card. */
    var awaiting by mutableIntStateOf(-1)

    /** The first card from `from` whose permission is still off, or 3 ("You're set") when they're all on. */
    fun nextNeeded(from: Int): Int = (from..2).firstOrNull { !granted(it) } ?: 3

    /**
     * Setup shows only what's still off (Yves, 12 Nov 2026: no need to walk through a permission that's already on).
     * All on: someone who has used Sayd on this phone goes straight to Home, someone new still gets "You're set"
     * and a first dictation, because that part teaches rather than sets up.
     */
    /** True when setup skips what's on (after a sign-in, from Home's card). Run setup again shows every card. */
    var skipDone = false

    /** When the app comes back to the front, setup moves past any card that turned on meanwhile. */
    fun recheckSetup() {
        if (screen != Screen.Setup || !skipDone || setupStep >= 3) return
        if (granted(setupStep)) startSetup(nextNeeded(setupStep))
    }

    fun startSetup(from: Int = nextNeeded(0)) {
        skipDone = true
        val first = from
        if (first == 3 && history.isNotEmpty()) {
            Store.setSetupDone(app, true)
            screen = Screen.Main
            tab = Tab.Home
            toast = "Welcome back. Everything is already on"
            return
        }
        setupStep = first
        screen = Screen.Setup
    }

    /** Moves past the card on top once its permission is on, skipping any that are already on. */
    fun advanceIfGranted() {
        if (setupStep < 3 && granted(setupStep)) moveOn()
    }

    /** To the next card that's off. Someone who has used Sayd here goes back to Home when none is left. */
    fun moveOn() {
        val next = nextNeeded(setupStep + 1)
        if (next == 3 && skipDone && history.isNotEmpty()) {
            Store.setSetupDone(app, true)
            screen = Screen.Main
            tab = Tab.Home
            toast = if (missing.isEmpty()) "All set" else null
            return
        }
        setupStep = next
    }

    /** What's off right now, for the card on Home. Empty when everything Sayd needs is on. */
    val missing: List<Int> get() = (0..2).filter { !granted(it) }

    fun pickMode(m: String) {
        mode = m
        Store.setMode(app, m)
    }

    private fun bubbleEnabled(): Boolean {
        val enabled = Settings.Secure.getString(app.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val me = ComponentName(app, BubbleService::class.java).flattenToString()
        return enabled.split(':').any { it.equals(me, ignoreCase = true) }
    }

    fun copy(text: String) {
        app.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Sayd", text))
    }

    fun appName(pkg: String?): String {
        if (pkg == null) return "Sayd"
        if (pkg == app.packageName) return "Sayd"
        return try {
            app.packageManager.getApplicationLabel(app.packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }

    val debuggable get() = app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    /** Words said since Monday 00:00 on this phone. */
    fun weekWords(): Int {
        val cal = Calendar.getInstance().apply {
            firstDayOfWeek = Calendar.MONDAY
            set(Calendar.DAY_OF_WEEK, Calendar.MONDAY)
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }
        if (cal.timeInMillis > System.currentTimeMillis()) cal.add(Calendar.WEEK_OF_YEAR, -1)
        val since = cal.timeInMillis
        return history.filter { it.time >= since }.sumOf { e -> e.text.split(Regex("\\s+")).count { it.isNotBlank() } }
    }

    fun styleName(m: String) = Writer.shortTitle(m)
}

/** Word blocks for a line of text: one block per word, width from the word's length, longer words lit. */
fun blocksFor(text: String, max: Int = 9): List<Pair<Float, Boolean>> =
    text.split(Regex("\\s+")).filter { it.isNotBlank() }.take(max).map { w ->
        val n = w.trim { !it.isLetterOrDigit() }.length
        (6f + n * 3.4f).coerceIn(8f, 34f) to (n >= 7)
    }
