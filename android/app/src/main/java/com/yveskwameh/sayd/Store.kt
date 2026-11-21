package com.yveskwameh.sayd

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Everything Sayd keeps, on the phone only: sign-in, settings, History, Dictionary, a failed recording. */
object Store {
    private const val PREFS = "sayd"
    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // MARK: Sign-in

    fun token(c: Context): String? = prefs(c).getString("token", null)
    fun email(c: Context): String? = prefs(c).getString("email", null)
    fun setToken(c: Context, token: String?, email: String?) {
        prefs(c).edit().putString("token", token).putString("email", email).apply()
    }

    // MARK: Writing styles

    /** The style for every app without its own (Polish by default, like the Mac). */
    fun mode(c: Context): String = prefs(c).getString("mode", "polish") ?: "polish"
    fun setMode(c: Context, mode: String) = prefs(c).edit().putString("mode", mode).apply()

    /** Each app's own style, by package name (com.whatsapp -> instant). */
    fun appStyles(c: Context): Map<String, String> {
        val json = JSONObject(prefs(c).getString("appStyles", "{}") ?: "{}")
        return json.keys().asSequence().associateWith { json.getString(it) }
    }

    fun setAppStyle(c: Context, pkg: String, mode: String?) {
        val json = JSONObject(prefs(c).getString("appStyles", "{}") ?: "{}")
        if (mode == null) json.remove(pkg) else json.put(pkg, mode)
        prefs(c).edit().putString("appStyles", json.toString()).apply()
    }

    fun styleFor(c: Context, pkg: String?): String {
        val chosen = pkg?.let { appStyles(c)[it] } ?: mode(c)
        return if (Account.allows(chosen)) chosen else "instant"
    }

    /** Apps where the person tucked the strip into its small tab. */
    fun tucked(c: Context, pkg: String?): Boolean =
        pkg != null && (prefs(c).getStringSet("tucked", emptySet()) ?: emptySet()).contains(pkg)

    fun setTucked(c: Context, pkg: String?, on: Boolean) {
        if (pkg == null) return
        val set = (prefs(c).getStringSet("tucked", emptySet()) ?: emptySet()).toMutableSet()
        if (on) set.add(pkg) else set.remove(pkg)
        prefs(c).edit().putStringSet("tucked", set).apply()
    }

    // MARK: Setup

    /** True once the person finished setup and their first dictation (or skipped it). */
    // "setupDone2": everyone, new or returning, sees the design D setup once after this update (Yves, 12 Nov 2026).
    fun setupDone(c: Context): Boolean = prefs(c).getBoolean("setupDone2", false)
    fun setSetupDone(c: Context, done: Boolean) = prefs(c).edit().putBoolean("setupDone2", done).apply()

    /** Every tucked app, for Settings, Hidden in. */
    fun tuckedApps(c: Context): Set<String> = prefs(c).getStringSet("tucked", emptySet()) ?: emptySet()

    /** Lower music and videos while you talk (on by default, like the Mac). */
    /**
     * How the mic shows over other apps (options to test with real people, 12 Nov 2026):
     * "strip" the full strip over the keyboard's top row, "corner" a small mic just above the keyboard,
     * "field" a mic at the right end of the text box, "bubble" a mic you drag anywhere and that sticks to an edge.
     */
    // The edge tab is the default for everyone (Yves, 13 Nov 2026: option 3, the keyboard stays untouched).
    // A new key, so earlier phones move to it once. "micStyle" held the old choice.
    fun micStyle(c: Context): String = prefs(c).getString("micStyle2", "bubble") ?: "bubble"
    /** The last plan the server confirmed, so the strip knows about Pro even when it starts offline. */
    fun lastPro(c: Context): Boolean = prefs(c).getBoolean("lastPro", false)
    fun rememberPlan(c: Context) { if (Account.known) prefs(c).edit().putBoolean("lastPro", Account.isPro).apply() }
    /**
     * Corner and Beside are Pro (Yves, 12 Nov 2026). Free has the edge tab and the strip. Debug builds have every style,
     * so they can be tested on any account.
     */
    fun proMic(c: Context): Boolean = lastPro(c) || Account.isPro ||
        (c.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
    fun setMicStyle(c: Context, style: String) = prefs(c).edit().putString("micStyle2", style).apply()
    /** Styles anyone can use, Free included. */
    fun freeMic(style: String) = style == "bubble" || style == "strip"
    /** Where the corner mic sits along the keyboard's top edge, 0 left to 1 right. */
    fun cornerSpot(c: Context): Float = prefs(c).getFloat("cornerSpot", 1f)
    fun setCornerSpot(c: Context, f: Float) = prefs(c).edit().putFloat("cornerSpot", f).apply()
    /** Where the bubble was left: which edge, and how far down the screen (0 top to 1 bottom). */
    fun bubbleSpot(c: Context): Pair<Boolean, Float> = prefs(c).getBoolean("bubbleRight", true) to prefs(c).getFloat("bubbleY", 1f)
    fun setBubbleSpot(c: Context, right: Boolean, y: Float) = prefs(c).edit().putBoolean("bubbleRight", right).putFloat("bubbleY", y).apply()

    /** Settings › AI and privacy › Share crash reports. On by default, like the Mac's "Share anonymous usage data". */
    fun shareCrashReports(c: Context): Boolean = prefs(c).getBoolean("shareCrashReports", true)
    fun setShareCrashReports(c: Context, on: Boolean) = prefs(c).edit().putBoolean("shareCrashReports", on).apply()

    fun duck(c: Context): Boolean = prefs(c).getBoolean("duck", true)
    fun setDuck(c: Context, on: Boolean) = prefs(c).edit().putBoolean("duck", on).apply()

    /** Match my phone, Light or Dark, like the desktop's Appearance setting. */
    fun appearance(c: Context): String = prefs(c).getString("appearance", "system") ?: "system"
    fun setAppearance(c: Context, value: String) = prefs(c).edit().putString("appearance", value).apply()

    // MARK: Dictionary

    fun dictionary(c: Context): List<String> =
        (prefs(c).getString("dictionary", "") ?: "").split('\n').map { it.trim() }.filter { it.isNotEmpty() }

    fun setDictionary(c: Context, words: List<String>) =
        prefs(c).edit().putString("dictionary", words.joinToString("\n")).apply()

    // MARK: History (newest first, up to 200)

    /** `secs` is how long the person spoke (0 for dictations saved before 12 Nov 2026, which only have an estimate). */
    data class Entry(val time: Long, val app: String?, val mode: String, val raw: String, val text: String, val how: String, val engine: String, val secs: Double = 0.0)

    @Synchronized
    fun add(c: Context, e: Entry) {
        // Every dictation that went through counts toward the review moments (Feedback.kt), even after History is cleared.
        prefs(c).edit().putInt("goodCount", goodCount(c) + 1).apply()
        val old = JSONArray(prefs(c).getString("history2", "[]") ?: "[]")
        val next = JSONArray()
        next.put(
            JSONObject().put("time", e.time).put("app", e.app ?: "").put("mode", e.mode).put("raw", e.raw)
                .put("text", e.text).put("how", e.how).put("engine", e.engine).put("secs", e.secs)
        )
        for (i in 0 until minOf(old.length(), 199)) next.put(old.get(i))
        prefs(c).edit().putString("history2", next.toString()).apply()
    }

    fun clearHistory(c: Context) = prefs(c).edit().remove("history2").apply()

    /** Removes one dictation (by its time) from History. */
    @Synchronized
    fun removeEntry(c: Context, time: Long) {
        val old = JSONArray(prefs(c).getString("history2", "[]") ?: "[]")
        val next = JSONArray()
        for (i in 0 until old.length()) {
            val o = old.getJSONObject(i)
            if (o.optLong("time") != time) next.put(o)
        }
        prefs(c).edit().putString("history2", next.toString()).apply()
    }

    /** Words a day for the streak card's goal. The Mac's default is 1,500. */
    fun goal(c: Context) = prefs(c).getInt("dailyGoal", 1500)
    fun setGoal(c: Context, words: Int) = prefs(c).edit().putInt("dailyGoal", words).apply()

    fun history(c: Context): List<Entry> {
        val arr = JSONArray(prefs(c).getString("history2", "[]") ?: "[]")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Entry(o.optLong("time"), o.optString("app").ifEmpty { null }, o.optString("mode"), o.optString("raw"),
                o.optString("text"), o.optString("how"), o.optString("engine"), o.optDouble("secs", 0.0))
        }
    }

    // MARK: A dictation that didn't go through (kept on the phone for 24 hours, never on the server)

    data class Failed(val app: String?, val mode: String, val reason: String, val time: Long)

    private fun failedFile(c: Context) = File(c.filesDir, "failed.wav")

    fun saveFailed(c: Context, wav: ByteArray, f: Failed) {
        noteFailure(c, f.reason)
        failedFile(c).writeBytes(wav)
        prefs(c).edit().putString("failed", JSONObject().put("app", f.app ?: "").put("mode", f.mode)
            .put("reason", f.reason).put("time", f.time).toString()).apply()
    }

    fun failed(c: Context): Pair<Failed, ByteArray>? {
        val raw = prefs(c).getString("failed", null) ?: return null
        val o = JSONObject(raw)
        val f = Failed(o.optString("app").ifEmpty { null }, o.optString("mode"), o.optString("reason"), o.optLong("time"))
        val file = failedFile(c)
        if (!file.exists() || System.currentTimeMillis() - f.time > 24 * 3600_000L) {
            clearFailed(c); return null
        }
        return f to file.readBytes()
    }

    fun clearFailed(c: Context) {
        failedFile(c).delete()
        prefs(c).edit().remove("failed").apply()
    }

    // MARK: Feedback and review moments (build 22, Feedback.kt)

    /** Dictations that went through on this phone, ever. */
    fun goodCount(c: Context) = prefs(c).getInt("goodCount", 0)

    /** When the last dictation failed and why, so Sayd never asks how the week went right after one. */
    fun noteFailure(c: Context, reason: String) =
        prefs(c).edit().putLong("lastFailureAt", System.currentTimeMillis()).putString("lastError", reason.take(80)).apply()
    fun lastFailureAt(c: Context) = prefs(c).getLong("lastFailureAt", 0L)
    fun lastError(c: Context): String? = prefs(c).getString("lastError", null)

    /** The week question: when it was last asked, which moments were used, and when someone said Great. */
    fun weekAskedAt(c: Context) = prefs(c).getLong("weekAskedAt", 0L)
    fun setWeekAskedAt(c: Context, t: Long) = prefs(c).edit().putLong("weekAskedAt", t).apply()
    fun momentsUsed(c: Context): Set<String> = prefs(c).getStringSet("momentsUsed", emptySet()) ?: emptySet()
    fun useMoment(c: Context, m: String) = prefs(c).edit().putStringSet("momentsUsed", momentsUsed(c) + m).apply()

    /** The first day this phone saw the account on Pro, for "first week on Pro". */
    fun proSince(c: Context) = prefs(c).getLong("proSince", 0L)
    fun setProSince(c: Context, t: Long) = prefs(c).edit().putLong("proSince", t).apply()

    /** Thumbs on pastes: dictations since the last ask, so it's about 1 in 10 and never twice in a row. */
    fun pastesSinceThumbs(c: Context) = prefs(c).getInt("pastesSinceThumbs", 0)
    fun setPastesSinceThumbs(c: Context, n: Int) = prefs(c).edit().putInt("pastesSinceThumbs", n).apply()

    /** Settings › AI and privacy › Share how you use Sayd (PostHog, Analytics.kt). On by default (Yves, 20 Nov 2026). */
    fun shareUsage(c: Context): Boolean = prefs(c).getBoolean("shareUsage", true)
    fun setShareUsage(c: Context, on: Boolean) = prefs(c).edit().putBoolean("shareUsage", on).apply()
}
