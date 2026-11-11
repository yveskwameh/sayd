package com.yveskwameh.sayd

import android.content.Context

/** The sign-in token and a short history, kept on the phone only. */
object Store {
    private const val PREFS = "sayd"

    fun token(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("token", null)

    fun setToken(context: Context, token: String?, email: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("token", token)
            .putString("email", email)
            .apply()
    }

    fun email(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("email", null)

    /** Every dictation is kept here first, so nothing is lost even when typing it in fails. */
    fun addHistory(context: Context, text: String, how: String) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val old = prefs.getString("history", "") ?: ""
        val line = "[$how] " + text.replace("\n", " ")
        val lines = (listOf(line) + old.split("\n").filter { it.isNotBlank() }).take(30)
        prefs.edit().putString("history", lines.joinToString("\n")).apply()
    }

    fun history(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("history", "") ?: ""
}
