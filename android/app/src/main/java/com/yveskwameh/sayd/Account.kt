package com.yveskwameh.sayd

import org.json.JSONObject

/**
 * The plan and this week's words, from the server (/v1/me and every transcribe or chat reply).
 * The server counts both the week's cloud words and Free's taste of Pro, so they follow the account.
 */
object Account {
    const val FREE_CLOUD_WORDS = 4_000
    const val WEEKLY_PRO_TASTE = 1_000

    @Volatile var name: String? = null
    /** The Sayd user id, given to Google Play so a purchase can only count for this account (Billing.kt). */
    @Volatile var id: String? = null
    @Volatile var plan: String = "free"
    @Volatile var cloudWords: Int = 0
    /** Free's Pro words left this week; null until the server has said. */
    @Volatile var tasteLeft: Int? = null
    /** True once the server has told us the plan in this run (not just the Free default). */
    @Volatile var known = false

    val isPro get() = plan != "free"
    val planTitle get() = when (plan) { "pro" -> "Pro"; "founder" -> "Founding member"; else -> "Free" }
    val cloudLeft get() = maxOf(0, FREE_CLOUD_WORDS - cloudWords)
    val limitReached get() = !isPro && cloudWords >= FREE_CLOUD_WORDS
    private val tasting get() = (tasteLeft ?: WEEKLY_PRO_TASTE) > 0

    /** Pidgin laid out like Structure: Pro, or Free while the taste lasts. */
    val richPidgin get() = isPro || tasting

    /** Polish and Structure are Pro; Free gets them while the weekly taste lasts, then Instant. */
    fun allows(mode: String) = isPro || mode == "instant" || mode == "pidgin" || tasting

    fun apply(reply: JSONObject) {
        reply.optJSONObject("user")?.let { u ->
            name = u.optString("name", name ?: "")
            u.optString("id", "").takeIf { it.isNotEmpty() }?.let { id = it }
        }
        reply.optJSONObject("plan")?.let { p -> plan = p.optString("plan", "free"); known = true }
        applyUsage(reply.optJSONObject("usage"))
    }

    fun applyUsage(usage: JSONObject?) {
        if (usage == null) return
        if (usage.has("words")) cloudWords = usage.optInt("words", cloudWords)
        usage.optJSONObject("taste")?.let { t ->
            tasteLeft = if (t.isNull("left")) null else t.optInt("left", tasteLeft ?: WEEKLY_PRO_TASTE)
        }
    }

    fun forget() {
        name = null; id = null; plan = "free"; cloudWords = 0; tasteLeft = null; known = false
    }
}
