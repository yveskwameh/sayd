package com.yveskwameh.sayd

import android.os.Build
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/** `code` is the server's error name ("weekly_limit", "taste_used", "signed_out"...). */
class ApiError(val status: Int, val code: String, message: String) : Exception(message)

/** Sayd's own server, the same routes the Mac and Windows apps use. Call these off the main thread. */
object Api {
    private const val BASE = "https://api.getsayd.xyz"
    private const val VERSION = "android-0.0.4"
    private val device = "Android ${Build.MANUFACTURER} ${Build.MODEL}".take(60)

    fun startEmail(email: String) {
        send("POST", "/v1/auth/email/start", JSONObject().put("email", email), null)
    }

    /** Signs in and returns the session token; the account reply goes to Account. */
    fun verifyEmail(email: String, code: String): String {
        val reply = send("POST", "/v1/auth/email/verify", JSONObject().put("email", email).put("code", code), null)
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
        val conn = open("POST", "/v1/transcribe", token, 25_000)
        conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        conn.setRequestProperty("X-Sayd-Dictation", dictationId)
        conn.outputStream.use { it.write(body.toByteArray()) }
        val reply = read(conn)
        Account.applyUsage(reply.optJSONObject("usage"))
        return reply.optString("text", "")
    }

    /** The writing styles through the Worker (kind rewrite counts toward the week's words, and the taste of Pro on Free). */
    fun chat(token: String, instructions: String, prompt: String, maxTokens: Int, timeoutMs: Int, dictationId: String): String {
        val body = JSONObject().put("instructions", instructions).put("prompt", prompt).put("maxTokens", maxTokens).put("kind", "rewrite")
        val conn = open("POST", "/v1/chat", token, timeoutMs)
        conn.setRequestProperty("Content-Type", "application/json")
        conn.setRequestProperty("X-Sayd-Dictation", dictationId)
        conn.outputStream.use { it.write(body.toString().toByteArray()) }
        val reply = read(conn)
        Account.applyUsage(reply.optJSONObject("usage"))
        return reply.optString("text", "")
    }

    private fun send(method: String, path: String, json: JSONObject?, token: String?): JSONObject {
        val conn = open(method, path, token, 20_000)
        if (json != null) {
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(json.toString().toByteArray()) }
        }
        return read(conn)
    }

    private fun open(method: String, path: String, token: String?, readTimeoutMs: Int): HttpURLConnection {
        val conn = URL(BASE + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.doOutput = method != "GET"
        conn.connectTimeout = 10_000
        conn.readTimeout = readTimeoutMs
        conn.setRequestProperty("X-Sayd-Version", VERSION)
        conn.setRequestProperty("X-Sayd-Device", device)
        if (token != null) conn.setRequestProperty("Authorization", "Bearer $token")
        return conn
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
