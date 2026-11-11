package com.yveskwameh.sayd

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Test-build log: every step (bubble shown, mic started, which way the text went in) goes to Logcat and a file the app shows. */
object SaydLog {
    private var file: File? = null
    private val time = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)

    fun init(context: Context) {
        if (file == null) file = File(context.filesDir, "bubble-log.txt")
    }

    @Synchronized
    fun add(line: String) {
        android.util.Log.i("Sayd", line)
        val f = file ?: return
        try {
            if (f.length() > 200_000) f.writeText("")
            f.appendText("${time.format(Date())}  $line\n")
        } catch (_: Exception) {
        }
    }

    fun read(): String = try {
        file?.takeIf { it.exists() }?.readLines()?.takeLast(120)?.reversed()?.joinToString("\n") ?: ""
    } catch (_: Exception) {
        ""
    }

    fun clear() {
        try {
            file?.writeText("")
        } catch (_: Exception) {
        }
    }
}
