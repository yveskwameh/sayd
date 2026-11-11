package com.yveskwameh.sayd

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * A foreground service of type microphone, started when you tap the bubble and stopped when you finish.
 * Android only lets an app use the mic while it's "in use"; this service (with its notification) is how
 * Sayd stays in use while another app is on screen. Whether Android allows starting it from the bubble's
 * tap is one of the things this test build checks (see the log).
 */
class MicService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val manager = getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Listening", NotificationManager.IMPORTANCE_LOW))
        }
        val note = Notification.Builder(this, CHANNEL)
            .setContentTitle("Sayd is listening")
            .setContentText("Tap the bubble again when you're done.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(1, note)
            }
            running = true
            SaydLog.add("mic service: started in the foreground")
        } catch (e: Exception) {
            running = false
            SaydLog.add("mic service: Android refused to start it: ${e.javaClass.simpleName} ${e.message}")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "listening"
        @Volatile var running = false
    }
}
