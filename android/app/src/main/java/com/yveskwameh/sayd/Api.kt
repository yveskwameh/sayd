package com.yveskwameh.sayd

import android.os.Build
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** `code` is the server's error name ("weekly_limit", "taste_used", "signed_out"...). */
class ApiError(val status: Int, val code: String, message: String) : Exception(message)

/**
 * Sayd's server couldn't be reached, or the connection dropped (no signal, a network that blocks the address, a timeout).
 * The message is written for people, never the raw Java error. It stays an IOException, so a dictation that hits it is
 * still kept on the phone for Try again, as before.
 */
class Offline(message: String, cause: Throwable? = null) : IOException(message, cause)

/** Sayd's own server, the same routes the Mac and Windows apps use. Call these off the main thread. */
object Api {
    private const val BASE = "https://api.getsayd.xyz"
    /** "android-0.2.1": the real version, so the server and the dashboard know which build sent it (was fixed at 0.0.4). */
    private val VERSION = "android-${BuildConfig.VERSION_NAME}"
    private val device = "Android ${Build.MANUFACTURER} ${Build.MODEL}".take(60)

    /** How long to wait for a connection. Was 10 s, which slow mobile networks ran past (14 Nov 2026). */
    private const val CONNECT_TIMEOUT = 20_000
    private const val UNREACHABLE = "Couldn't reach Sayd. Check your connection or try Wi-Fi, then try again."
    private const val CUT_OFF = "The connection to Sayd dropped. Check your connection, then try again."

    fun startEmail(email: String) {
        send("POST", "/v1/auth/email/start", JSONObject().put("email", email), null)
    }

    /** Signs in and returns the session token; the account reply goes to Account. */
    fun verifyEmail(email: String, code: String): String {
        val reply = send("POST", "/v1/auth/email/verify", JSONObject().put("email", email).put("code", code), null)
        Account.apply(reply)
        return reply.getString("token")
    }

    /** Signs in with a Google ID token (GoogleSignIn.kt), the same route as the Mac. Returns the session token. */
    fun signInWithGoogle(idToken: String): String {
        val reply = send("POST", "/v1/auth/google", JSONObject().put("idToken", idToken), null)
        Account.apply(reply)
        return reply.getString("token")
    }

    /**
     * The plan and this week's words. Returns false only when the server says the session ended.
     * A network failure (no signal, a timeout, a TLS handshake cut off on mobile data) keeps the last known plan:
     * it used to escape from here and crash the whole app, strip included, on a weak connection (12 Nov 2026).
     */
    fun refreshAccount(token: String): Boolean = try {
        Account.apply(send("GET", "/v1/me", null, token))
        true
    } catch (e: ApiError) {
        e.code != "signed_out"
    } catch (e: Exception) {
        SaydLog.add("account: couldn't refresh (${e.javaClass.simpleName}), keeping the last plan")
        true
    }

    /**
     * Deletes the account and everything the server keeps about it (a Pro subscription is cancelled first), like the
     * Mac's Settings › Plan and account › Delete account. The server ends every session. `reason` is one of
     * too_expensive, not_accurate, not_using, switching, privacy, other (optional), `note` up to 500 characters.
     */
    fun deleteAccount(token: String, reason: String?, note: String?) {
        val body = JSONObject()
        if (reason != null) body.put("reason", reason)
        if (!note.isNullOrBlank()) body.put("note", note.take(500))
        send("DELETE", "/v1/me", body, token)
    }

    /**
     * A Google Play purchase (Billing.kt): Sayd's server checks it with Google, gives the plan and acknowledges it.
     * Returns { result: "pro" | "founder" | "free" | "pending", account }. Safe to send again.
     */
    fun playPurchase(token: String, purchaseToken: String, productId: String): JSONObject {
        val reply = send("POST", "/v1/billing/play", JSONObject().put("token", purchaseToken).put("productId", productId), token)
        reply.optJSONObject("account")?.let { Account.apply(it) }
        return reply
    }

    /**
     * Feedback (build 22): the week question, thumbs and the feedback sheet, the same route as the other apps.
     * `body` has source, answer, reasons, message, style, app, lastError, details and reviewed (backend feedback.ts).
     */
    fun feedback(token: String, body: JSONObject) {
        send("POST", "/v1/feedback", body, token)
    }

    fun signOut(token: String) {
        try {
            send("POST", "/v1/auth/signout", null, token)
        } catch (_: Exception) {
        }
    }

    /** Whisper through the Worker. `wav` is 16 kHz mono 16-bit. */
    fun transcribe(token: String, wav: ByteArray, dictationId: String, vocabulary: List<String> = emptyList()): String {
        val boundary = "sayd" + UUID.randomUUID().toString().replace("-", "")
        val body = ByteArrayOutputStream()
        // The spelling hint, word for word as the Mac's WhisperCloud.viaSayd sends it. Without it Whisper wrote "Saeed".
        val words = (listOf("Sayd") + vocabulary).take(40).joinToString(", ")
        body.write("--$boundary\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nNames and terms: $words.\r\n".toByteArray())
        body.write("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n".toByteArray())
        body.write(wav)
        body.write("\r\n--$boundary--\r\n".toByteArray())
        val headers = mapOf("Content-Type" to "multipart/form-data; boundary=$boundary", "X-Sayd-Dictation" to dictationId)
        val reply = talk {
            val conn = connect("POST", "/v1/transcribe", token, 25_000, headers)
            conn.outputStream.use { it.write(body.toByteArray()) }
            read(conn)
        }
        Account.applyUsage(reply.optJSONObject("usage"))
        return reply.optString("text", "")
    }

    /** The writing styles through the Worker (kind rewrite counts toward the week's words, and the taste of Pro on Free). */
    fun chat(token: String, instructions: String, prompt: String, maxTokens: Int, timeoutMs: Int, dictationId: String): String {
        val body = JSONObject().put("instructions", instructions).put("prompt", prompt).put("maxTokens", maxTokens).put("kind", "rewrite")
        // One try with the old 10 s wait: the words are already turned into text here, and a failed polish falls back to
        // Instant, so it shouldn't keep the person waiting for a second attempt.
        val headers = mapOf("Content-Type" to "application/json", "X-Sayd-Dictation" to dictationId)
        val reply = talk {
            val conn = connect("POST", "/v1/chat", token, timeoutMs, headers, tries = 1, connectTimeoutMs = 10_000)
            conn.outputStream.use { it.write(body.toString().toByteArray()) }
            read(conn)
        }
        Account.applyUsage(reply.optJSONObject("usage"))
        return reply.optString("text", "")
    }

    private fun send(method: String, path: String, json: JSONObject?, token: String?): JSONObject = talk {
        val headers = if (json != null) mapOf("Content-Type" to "application/json") else emptyMap()
        val conn = connect(method, path, token, 20_000, headers)
        if (json != null) conn.outputStream.use { it.write(json.toString().toByteArray()) }
        read(conn)
    }

    /**
     * Opens the connection, and if it can't connect, waits a second and tries once more. Nothing has been sent when
     * connecting fails, so the second try can't send an email code twice or count words twice. Headers go in before
     * connecting, because HttpURLConnection refuses them after.
     */
    private fun connect(
        method: String, path: String, token: String?, readTimeoutMs: Int, headers: Map<String, String> = emptyMap(),
        tries: Int = 2, connectTimeoutMs: Int = CONNECT_TIMEOUT,
    ): HttpURLConnection {
        var last: IOException? = null
        for (attempt in 1..tries) {
            val conn = URL(BASE + path).openConnection() as HttpURLConnection
            conn.requestMethod = method
            conn.doOutput = method != "GET"
            conn.connectTimeout = connectTimeoutMs
            conn.readTimeout = readTimeoutMs
            conn.setRequestProperty("X-Sayd-Version", VERSION)
            conn.setRequestProperty("X-Sayd-Device", device)
            if (token != null) conn.setRequestProperty("Authorization", "Bearer $token")
            headers.forEach { (name, value) -> conn.setRequestProperty(name, value) }
            try {
                conn.connect()
                return conn
            } catch (e: IOException) {
                conn.disconnect()
                last = e
                SaydLog.add("api: couldn't connect for $path (${e.javaClass.simpleName}), try $attempt of $tries")
                if (attempt < tries) Thread.sleep(1_000)
            }
        }
        throw Offline(UNREACHABLE, last)
    }

    /** Runs one request and turns any network error into Offline with a plain message. Server refusals stay ApiError. */
    private inline fun <T> talk(block: () -> T): T = try {
        block()
    } catch (e: Offline) {
        throw e
    } catch (e: IOException) {
        SaydLog.add("api: connection dropped (${e.javaClass.simpleName})")
        throw Offline(CUT_OFF, e)
    }

    private fun read(conn: HttpURLConnection): JSONObject {
        val status = conn.responseCode
        val stream = if (status in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        val json = try {
            JSONObject(text)
        } catch (_: Exception) {
            JSONObject()
        }
        if (status !in 200..299) {
            // Refusals carry this week's usage too (limits and the taste of Pro).
            json.optJSONObject("usage")?.let { Account.applyUsage(it) }
            throw ApiError(status, json.optString("error", "server"), json.optString("message", "Sayd's server answered $status."))
        }
        return json
    }
}
