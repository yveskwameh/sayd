package com.yveskwameh.sayd

import android.content.Context
import java.util.UUID

/**
 * One dictation, from recording to finished text, the same order as the Mac and Windows:
 * Whisper through Sayd's server, Instant cleanup, then the app's writing style through the server.
 * If the style fails or Free's Pro words are used up, the Instant version is used, so nothing is lost.
 */
object Dictation {

    class Result(val raw: String, val text: String, val mode: String, val engine: String, val note: String?)

    class NothingHeard : Exception("Sayd didn't hear any words.")

    /**
     * With no speech in it, Whisper tends to hand back its spelling hint ("Sayd.", "Names and terms: Sayd.").
     * A reply made only of hint words is treated as nothing heard (found on 12 Nov 2026: room noise came back as "Sayd.").
     */
    fun echoesHint(raw: String, dictionary: List<String>): Boolean {
        fun words(s: String) = s.lowercase().split(Regex("[^\\p{L}\\p{N}']+")).filter { it.isNotEmpty() }
        val said = words(raw)
        if (said.isEmpty() || said.size > 12) return false
        val hint = (listOf("names", "and", "terms", "sayd") + dictionary.flatMap { words(it) }).toSet()
        return said.all { it in hint }
    }

    /** Call off the main thread. Throws ApiError (signed out, weekly limit) or IOException (no internet). */
    fun run(c: Context, token: String, wav: ByteArray, pkg: String?): Result {
        val id = UUID.randomUUID().toString()
        if (Account.limitReached) throw ApiError(402, "weekly_limit", "This week's cloud words are used up. They come back on Monday.")

        val started = System.currentTimeMillis()
        val raw = Api.transcribe(token, wav, id, Store.dictionary(c)).trim()
        SaydLog.add("server: words back in ${System.currentTimeMillis() - started} ms (${raw.length} chars)")
        var text = TextCleaner.clean(raw)
        if (text.isBlank() || echoesHint(raw, Store.dictionary(c))) throw NothingHeard()

        var mode = Store.styleFor(c, pkg)
        var engine = "Instant"
        var note: String? = null
        if (Writer.usesAI(mode)) {
            val t = System.currentTimeMillis()
            try {
                text = TextCleaner.tidy(Writer.rewrite(token, text, mode, Store.dictionary(c), id))
                engine = "Sayd cloud"
                SaydLog.add("style: ${Writer.shortTitle(mode)} in ${System.currentTimeMillis() - t} ms")
            } catch (e: ApiError) {
                SaydLog.add("style: ${e.code}, used Instant")
                note = if (e.code == "taste_used") "Pro words used until Monday, so Sayd used Instant." else "The ${Writer.shortTitle(mode)} style didn't go through, so Sayd used Instant."
                if (mode == "structure") text = TextCleaner.paragraphs(text)
                mode = "instant"
            } catch (e: Exception) {
                SaydLog.add("style: failed ${e.javaClass.simpleName}, used Instant")
                note = "The ${Writer.shortTitle(mode)} style didn't go through, so Sayd used Instant."
                if (mode == "structure") text = TextCleaner.paragraphs(text)
                mode = "instant"
            }
        }
        return Result(raw, text, mode, engine, note)
    }

    /** Writes the same words again in another style (the talk screen's "Try another style"). Call off the main thread. */
    fun restyle(c: Context, token: String, raw: String, mode: String): Result {
        val id = UUID.randomUUID().toString()
        val cleaned = TextCleaner.clean(raw)
        if (cleaned.isBlank()) throw NothingHeard()
        if (!Writer.usesAI(mode)) return Result(raw, cleaned, "instant", "Instant", null)
        if (!Account.allows(mode)) {
            return Result(raw, if (mode == "structure") TextCleaner.paragraphs(cleaned) else cleaned, "instant", "Instant",
                "${Writer.shortTitle(mode)} is part of Pro, so Sayd used Instant.")
        }
        return try {
            Result(raw, TextCleaner.tidy(Writer.rewrite(token, cleaned, mode, Store.dictionary(c), id)), mode, "Sayd cloud", null)
        } catch (e: Exception) {
            SaydLog.add("restyle: failed ${e.javaClass.simpleName}")
            Result(raw, if (mode == "structure") TextCleaner.paragraphs(cleaned) else cleaned, "instant", "Instant",
                "The ${Writer.shortTitle(mode)} style didn't go through, so Sayd used Instant.")
        }
    }
}
