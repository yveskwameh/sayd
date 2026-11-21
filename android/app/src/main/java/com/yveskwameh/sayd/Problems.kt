package com.yveskwameh.sayd

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/**
 * What went wrong with a dictation, in plain words that say whose side it's on (Yves, 21 Nov 2026: "That didn't go
 * through" didn't say why).
 *   Offline: the phone has no internet. People can fix it: check Wi-Fi or mobile data.
 *   Ours:    the internet works but Sayd's server failed or couldn't be reached. Our fault: try again soon, and
 *            report it. These also send an anonymous report to Sentry (when crash reports are on), so it's seen at once.
 *   Refused: the server said no for a reason it explains itself (the weekly limit, signed out), shown as it says.
 */
object Problems {
    enum class Kind { Offline, Ours, Refused }

    data class Problem(val kind: Kind, val message: String, val short: String)

    fun describe(c: Context, e: Throwable): Problem = when {
        e is ApiError && e.status < 500 && e.status != 429 ->
            Problem(Kind.Refused, e.message ?: "Sayd's server said no to that.", e.message ?: "Sayd's server said no to that.")
        e is Offline && !online(c) -> Problem(
            Kind.Offline,
            "No internet connection. Check your Wi-Fi or mobile data, then try again.",
            "No internet. Check your connection.",
        )
        else -> Problem(
            Kind.Ours,
            "Something went wrong on our side, not yours. Try again in a moment.",
            "Something went wrong on our side. Try again soon.",
        )
    }

    /** Whether the phone has a network that reaches the internet, as Android sees it. */
    fun online(c: Context): Boolean = try {
        val cm = c.getSystemService(ConnectivityManager::class.java)
        val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
        caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (_: Exception) {
        true
    }

    /** Our side: a short anonymous report (what failed, never the person's words), if crash reports are on. */
    fun report(c: Context, e: Throwable, where: String) {
        val what = if (e is ApiError) "server ${e.status} ${e.code}" else e.javaClass.simpleName
        CrashReports.reportProblem(c, "Dictation failed ($where): $what")
    }
}
