package com.yveskwameh.sayd

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Feedback and review moments (build 22, Yves 20 Nov 2026). The screens are in ui/Sheets.kt, the thumbs bar after a
 * paste in BubbleService. Everything goes to POST /v1/feedback (backend feedback.ts): the admin dashboard's Feedback
 * page, and an email to hello@getsayd.xyz when it has words or ticks. A dictation's text is never sent, only its
 * style and app, unless the person types it into the box themselves.
 *
 * The week question ("How was this week with Sayd?") is asked only at a success moment:
 *   - the 10th dictation that went through, and the 50th
 *   - a 7-day streak
 *   - the first week on Pro
 * and never within a day of a failed dictation, never twice within 14 days, and never again for 90 days after Great.
 * Great opens Google's review card. Okay and Not good open the feedback sheet.
 */
object Feedback {
    private const val DAY = 24 * 3600_000L

    /** Where the person was when they gave it, as the backend names it. */
    enum class Source(val key: String) { Week("week"), Thumbs("thumbs"), Sheet("sheet"), Failed("failed"), Pro("pro"), Settings("settings") }

    /** The tick chips (F2), the backend's REASONS keys, in the order the sheet shows them. */
    val reasons = listOf(
        "words" to "Words came out wrong",
        "slow" to "Too slow",
        "tab" to "The talk tab",
        "pidgin" to "Pidgin",
        "price" to "Price of Pro",
        "other" to "Something else",
    )

    /**
     * Sends it in the background. `done` runs on the calling thread's side as null on success or a message for people.
     * `details` is the "Include app details" switch: version, phone model and the last error, never the person's words.
     */
    fun send(
        c: Context, source: Source, answer: String? = null, reasons: List<String> = emptyList(), message: String = "",
        style: String? = null, app: String? = null, details: Boolean = true, reviewed: Boolean = false,
        done: (String?) -> Unit = {},
    ) {
        val token = Store.token(c) ?: return done("Sign in to send feedback.")
        val body = JSONObject().put("source", source.key).put("details", details)
        if (answer != null) body.put("answer", answer)
        if (reasons.isNotEmpty()) body.put("reasons", JSONArray(reasons))
        if (message.isNotBlank()) body.put("message", message.trim().take(2000))
        if (style != null) body.put("style", style)
        if (app != null) body.put("app", app)
        if (details) Store.lastError(c)?.let { body.put("lastError", it) }
        if (reviewed) body.put("reviewed", true)
        Thread {
            val err = try {
                Api.feedback(token, body)
                SaydLog.add("feedback: sent (${source.key}${answer?.let { ", $it" } ?: ""})")
                null
            } catch (e: ApiError) {
                e.message ?: "Sayd's server didn't take it. Try again later."
            } catch (e: Exception) {
                "Couldn't reach Sayd. Check your connection and try again."
            }
            android.os.Handler(android.os.Looper.getMainLooper()).post { done(err) }
        }.start()
    }

    /**
     * The success moment to ask about now, or null. Called when Home shows (nothing else open). Marks nothing: the
     * caller calls [asked] once the question is really on screen.
     */
    fun momentNow(c: Context, streak: Int, isPro: Boolean): String? {
        val now = System.currentTimeMillis()
        if (Store.token(c) == null) return null
        if (now - Store.lastFailureAt(c) < DAY) return null
        val last = Store.weekAskedAt(c)
        if (now - last < 14 * DAY) return null
        val used = Store.momentsUsed(c)
        if ("great" in used && now - last < 90 * DAY) return null
        // First week on Pro: remember the first day this phone saw Pro.
        if (isPro && Store.proSince(c) == 0L) Store.setProSince(c, now)
        if (!isPro) Store.setProSince(c, 0L)
        val good = Store.goodCount(c)
        return when {
            good >= 10 && "good10" !in used -> "good10"
            streak >= 7 && "streak7" !in used -> "streak7"
            isPro && Store.proSince(c) > 0 && now - Store.proSince(c) >= 7 * DAY && "proWeek" !in used -> "proWeek"
            good >= 50 && "good50" !in used -> "good50"
            else -> null
        }
    }

    fun asked(c: Context, moment: String) {
        Store.setWeekAskedAt(c, System.currentTimeMillis())
        Store.useMoment(c, moment)
        SaydLog.add("feedback: asked how the week went ($moment)")
    }

    /** Someone said Great: no week question for 90 days. */
    fun saidGreat(c: Context) = Store.useMoment(c, "great")

    /**
     * Thumbs after a paste in another app: about 1 in 10 dictations, never two in a row, and not in the first three
     * dictations on the phone (they're still learning the tab).
     */
    fun thumbsNow(c: Context): Boolean {
        // Debug builds: the --ez thumbsNext test hook sets 99, so the next paste asks whatever else is true.
        if (BuildConfig.DEBUG && Store.pastesSinceThumbs(c) >= 99) { Store.setPastesSinceThumbs(c, 0); return true }
        if (Store.goodCount(c) < 3) return false
        val n = Store.pastesSinceThumbs(c) + 1
        val ask = n >= 10 || (n >= 4 && Math.random() < 0.1)
        Store.setPastesSinceThumbs(c, if (ask) 0 else n)
        return ask
    }
}
