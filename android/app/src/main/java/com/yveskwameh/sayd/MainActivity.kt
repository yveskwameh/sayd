package com.yveskwameh.sayd

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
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
import android.widget.Toast
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Test build screen: sign in, the mic, the disclosure and the bubble, battery, plan, writing styles,
 * each app's style, Dictionary, a dictation to try again, History and the log. Plain views on purpose;
 * the real Sayd design comes after the design round.
 */
class MainActivity : Activity() {

    private lateinit var status: TextView
    private lateinit var account: TextView
    private lateinit var plan: TextView
    private lateinit var email: EditText
    private lateinit var code: EditText
    private lateinit var styles: LinearLayout
    private lateinit var appStyles: LinearLayout
    private lateinit var dictionary: EditText
    private lateinit var failed: LinearLayout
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
        col.addView(button("Sign out") {
            val t = Store.token(this)
            Store.setToken(this, null, null)
            Account.forget()
            if (t != null) Thread { Api.signOut(t) }.start()
            refresh()
        })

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

        col.addView(heading("Plan"))
        plan = text("")
        col.addView(plan)

        col.addView(heading("Writing style"))
        col.addView(text("Used in every app that doesn't have its own style."))
        styles = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(styles)

        col.addView(heading("Each app's style"))
        col.addView(text("Apps you've dictated in. Tap one to change its style."))
        appStyles = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(appStyles)

        col.addView(heading("Dictionary"))
        col.addView(text("Names and words Sayd should spell your way, one per line."))
        dictionary = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 3
            layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)
            setText(Store.dictionary(this@MainActivity).joinToString("\n"))
        }
        col.addView(dictionary)
        col.addView(button("Save Dictionary") {
            Store.setDictionary(this, dictionary.text.toString().split('\n').map { it.trim() }.filter { it.isNotEmpty() })
            Toast.makeText(this, "Saved", Toast.LENGTH_SHORT).show()
        })

        failed = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(failed)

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
        DevAccess.reEnableBubble(this)
        refresh()
        Store.token(this)?.let { t ->
            Thread {
                val ok = Api.refreshAccount(t)
                runOnUiThread {
                    if (!ok) Store.setToken(this, null, null)
                    refresh()
                }
            }.start()
        }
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

        plan.text = if (!signedIn) "Sign in to see your plan." else if (Account.isPro) {
            "${Account.planTitle}: unlimited words, every style."
        } else {
            val taste = Account.tasteLeft ?: Account.WEEKLY_PRO_TASTE
            "Free: ${"%,d".format(Account.cloudLeft)} of ${"%,d".format(Account.FREE_CLOUD_WORDS)} cloud words left this week.\n" +
                "${"%,d".format(taste)} of ${"%,d".format(Account.WEEKLY_PRO_TASTE)} Pro words left this week, then Instant until Monday."
        }

        styles.removeAllViews()
        val current = Store.mode(this)
        for (m in Writer.modes) {
            val pro = m == "polish" || m == "structure"
            val label = (if (m == current) "● " else "○ ") + Writer.title(m) + (if (pro && !Account.isPro) "  (Pro)" else "")
            styles.addView(button(label) { Store.setMode(this, m); refresh() })
        }
        styles.addView(text(Writer.summary(current)))

        appStyles.removeAllViews()
        val own = Store.appStyles(this)
        val apps = (Store.history(this).mapNotNull { it.app } + own.keys).distinct().take(12)
        if (apps.isEmpty()) appStyles.addView(text("None yet."))
        for (pkg in apps) {
            val style = own[pkg]?.let { Writer.shortTitle(it) } ?: "Same as above"
            appStyles.addView(button("${appName(pkg)}: $style") {
                // Same as above, then each style in turn.
                val order = listOf<String?>(null) + Writer.modes
                val next = order[(order.indexOf(own[pkg]) + 1) % order.size]
                Store.setAppStyle(this, pkg, next)
                refresh()
            })
        }

        failed.removeAllViews()
        Store.failed(this)?.let { (f, wav) ->
            failed.addView(heading("Didn't go through"))
            failed.addView(text("${f.reason}, ${time(f.time)}${f.app?.let { " in ${appName(it)}" } ?: ""}. Kept on this phone for 24 hours."))
            failed.addView(button("Try again (copies the text)") { retry(f, wav) })
            failed.addView(button("Delete") { Store.clearFailed(this); refresh() })
        }

        history.text = Store.history(this).take(30).joinToString("\n\n") { e ->
            "${time(e.time)}  ${e.app?.let { appName(it) } ?: "?"}  ${Writer.shortTitle(e.mode)}, ${e.how}\n${e.text}"
        }.ifBlank { "Nothing yet. Tap into a text field in another app and tap the bubble." }
        log.text = SaydLog.read().ifBlank { "Empty" }
    }

    private fun retry(f: Store.Failed, wav: ByteArray) {
        val token = Store.token(this) ?: return
        Toast.makeText(this, "Trying again...", Toast.LENGTH_SHORT).show()
        Thread {
            val message = try {
                val r = Dictation.run(this, token, wav, f.app)
                getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Sayd", r.text))
                Store.add(this, Store.Entry(System.currentTimeMillis(), f.app, r.mode, r.raw, r.text, "copied after trying again", r.engine))
                Store.clearFailed(this)
                "Copied. Paste it where you need it."
            } catch (e: Exception) {
                "It still didn't go through. Try again in a moment."
            }
            runOnUiThread { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); refresh() }
        }.start()
    }

    private fun appName(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) {
        pkg
    }

    private fun time(ms: Long) = SimpleDateFormat("d MMM HH:mm", Locale.getDefault()).format(Date(ms))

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
