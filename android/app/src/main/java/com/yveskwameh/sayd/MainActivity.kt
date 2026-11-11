package com.yveskwameh.sayd

import android.Manifest
import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.InputType
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Test build screen: sign in, allow the mic, read the disclosure and turn on the bubble, battery,
 * then the History and the log that show which way each dictation went in. Plain views on purpose;
 * the real Sayd design comes after the bubble works.
 */
class MainActivity : Activity() {

    private lateinit var status: TextView
    private lateinit var account: TextView
    private lateinit var email: EditText
    private lateinit var code: EditText
    private lateinit var history: TextView
    private lateinit var log: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SaydLog.init(this)

        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val pad = dp(20)
            setPadding(pad, pad * 2, pad, pad)
        }
        col.addView(title("Sayd bubble test"))
        status = text("")
        col.addView(status)

        col.addView(heading("1. Sign in"))
        account = text("")
        col.addView(account)
        email = field("Email", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        col.addView(email)
        col.addView(button("Send code") { sendCode() })
        code = field("6-digit code", InputType.TYPE_CLASS_NUMBER)
        col.addView(code)
        col.addView(button("Sign in") { verify() })
        col.addView(button("Sign out") { Store.setToken(this, null, null); refresh() })

        col.addView(heading("2. Microphone"))
        col.addView(button("Allow microphone") {
            val perms = mutableListOf(Manifest.permission.RECORD_AUDIO)
            if (Build.VERSION.SDK_INT >= 33) perms += Manifest.permission.POST_NOTIFICATIONS
            requestPermissions(perms.toTypedArray(), 1)
        })

        col.addView(heading("3. Turn on the bubble"))
        // Google Play asks for this disclosure, with a tap to agree, before sending people to Accessibility settings.
        col.addView(text(
            "Sayd uses Android's Accessibility service to see when you tap into a text field, so it can show its bubble " +
                "there, and to type the words you dictate into that field. Sayd doesn't read, collect or share anything else " +
                "on your screen. Your voice is sent to Sayd's server to be turned into text and isn't kept."
        ))
        col.addView(button("Agree and open Accessibility settings") {
            SaydLog.add("setup: agreed to the accessibility disclosure")
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        })

        col.addView(heading("4. Keep Sayd running"))
        col.addView(text("Phone makers stop apps in the background to save battery. This keeps the bubble alive."))
        col.addView(button("Allow running in the background") {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        })

        col.addView(heading("History"))
        history = mono()
        col.addView(history)

        col.addView(heading("Log (newest first)"))
        col.addView(button("Refresh") { refresh() })
        col.addView(button("Clear log") { SaydLog.clear(); refresh() })
        log = mono()
        col.addView(log)

        setContentView(ScrollView(this).apply { addView(col) })
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun refresh() {
        val signedIn = Store.token(this) != null
        val mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val bubble = bubbleOn()
        val battery = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        status.text = listOf(
            (if (signedIn) "✓" else "✗") + " Signed in",
            (if (mic) "✓" else "✗") + " Microphone",
            (if (bubble) "✓" else "✗") + " Bubble on",
            (if (battery) "✓" else "✗") + " Runs in the background",
            "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT}), ${Build.MANUFACTURER} ${Build.MODEL}",
        ).joinToString("\n")
        account.text = Store.email(this)?.let { "Signed in as $it" } ?: "Not signed in"
        history.text = Store.history(this).ifBlank { "Nothing yet. Tap into a text field in another app and tap the bubble." }
        log.text = SaydLog.read().ifBlank { "Empty" }
    }

    private fun bubbleOn(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val me = ComponentName(this, BubbleService::class.java).flattenToString()
        return enabled.split(':').any { it.equals(me, ignoreCase = true) }
    }

    private fun sendCode() {
        val address = email.text.toString().trim()
        if (address.isEmpty()) return
        Thread {
            val message = try {
                Api.startEmail(address)
                "Code sent to $address."
            } catch (e: Exception) {
                e.message ?: "Couldn't send the code."
            }
            runOnUiThread { account.text = message }
        }.start()
    }

    private fun verify() {
        val address = email.text.toString().trim()
        val digits = code.text.toString().trim()
        Thread {
            val message = try {
                val token = Api.verifyEmail(address, digits)
                Store.setToken(this, token, address)
                SaydLog.add("setup: signed in")
                null
            } catch (e: Exception) {
                e.message ?: "That code didn't work."
            }
            runOnUiThread {
                refresh()
                if (message != null) account.text = message
            }
        }.start()
    }

    // MARK: Plain views

    private fun title(s: String) = TextView(this).apply {
        text = s; textSize = 26f; setTypeface(typeface, Typeface.BOLD); setTextColor(Color.parseColor("#13301F"))
    }

    private fun heading(s: String) = TextView(this).apply {
        text = s; textSize = 18f; setTypeface(typeface, Typeface.BOLD); setPadding(0, dp(24), 0, dp(6))
    }

    private fun text(s: String) = TextView(this).apply { text = s; textSize = 15f; setLineSpacing(0f, 1.2f) }

    private fun mono() = TextView(this).apply { textSize = 12f; typeface = Typeface.MONOSPACE; setTextIsSelectable(true) }

    private fun field(hint: String, type: Int) = EditText(this).apply {
        this.hint = hint; inputType = type; layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)
    }

    private fun button(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        setOnClickListener(View.OnClickListener { action() })
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
}
