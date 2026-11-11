package com.yveskwameh.sayd

import android.os.Build
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

class ApiError(val status: Int, message: String) : Exception(message)

/** Sayd's own server, the same routes the Mac and Windows apps use. Call these off the main thread. */
object Api {
    private const val BASE = "https://api.getsayd.xyz"
    private const val VERSION = "android-0.0.1"
    private val device = "Android ${Build.MANUFACTURER} ${Build.MODEL}".take(60)

    fun startEmail(email: String) {
        postJson("/v1/auth/email/start", JSONObject().put("email", email), null)
    }

    /** Returns the session token. */
    fun verifyEmail(email: String, code: String): String {
        val reply = postJson("/v1/auth/email/verify", JSONObject().put("email", email).put("code", code), null)
        return reply.getString("token")
    }

    /** Whisper through the Worker. `wav` is 16 kHz mono 16-bit. */
    fun transcribe(token: String, wav: ByteArray, dictationId: String): String {
        val boundary = "sayd" + UUID.randomUUID().toString().replace("-", "")
        val body = ByteArrayOutputStream()
        body.write("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n".toByteArray())
        body.write(wav)
        body.write("\r\n--$boundary--\r\n".toByteArray())

        val conn = open("/v1/transcribe", token)
        conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        conn.setRequestProperty("X-Sayd-Dictation", dictationId)
        conn.outputStream.use { it.write(body.toByteArray()) }
        return read(conn).getString("text")
    }

    private fun postJson(path: String, json: JSONObject, token: String?): JSONObject {
        val conn = open(path, token)
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(json.toString().toByteArray()) }
        return read(conn)
    }

    private fun open(path: String, token: String?): HttpURLConnection {
        val conn = URL(BASE + path).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 10_000
        conn.readTimeout = 25_000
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
            throw ApiError(status, json.optString("message", "Sayd's server answered $status."))
        }
        return json
    }
}
