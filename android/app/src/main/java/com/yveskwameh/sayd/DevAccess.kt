package com.yveskwameh.sayd

import android.content.ComponentName
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.provider.Settings

/**
 * Development only. Android Studio's Run force-stops the app, and Android switches off the accessibility service
 * of any app that is force-stopped, so the bubble was off after every build. In debug builds, once this is run on
 * a phone (it survives reinstalls from Android Studio, not an uninstall):
 *
 *   ~/Library/Android/sdk/platform-tools/adb shell pm grant com.yveskwameh.sayd android.permission.WRITE_SECURE_SETTINGS
 *
 * the app turns its own bubble back on whenever it opens. Release builds never declare the permission
 * (it lives in src/debug/AndroidManifest.xml), so this does nothing for people who install Sayd from Play.
 */
object DevAccess {
    private const val PERMISSION = "android.permission.WRITE_SECURE_SETTINGS"

    fun reEnableBubble(c: Context) {
        val debuggable = c.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        if (!debuggable || c.checkSelfPermission(PERMISSION) != PackageManager.PERMISSION_GRANTED) return
        val me = ComponentName(c, BubbleService::class.java).flattenToString()
        val resolver = c.contentResolver
        val current = Settings.Secure.getString(resolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
        if (current.split(':').any { it.equals(me, ignoreCase = true) }) return
        try {
            Settings.Secure.putString(resolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, if (current.isBlank()) me else "$current:$me")
            Settings.Secure.putInt(resolver, Settings.Secure.ACCESSIBILITY_ENABLED, 1)
            SaydLog.add("dev: bubble turned back on after the build")
        } catch (e: Exception) {
            SaydLog.add("dev: couldn't turn the bubble back on: ${e.message}")
        }
    }
}
