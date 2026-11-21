package com.yveskwameh.sayd

import android.app.Application

/** Starts what the whole app shares, the screens and the strip alike: the log and crash reports. */
class SaydApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        SaydLog.init(this)
        CrashReports.update(this)
        Analytics.update(this)
    }
}
