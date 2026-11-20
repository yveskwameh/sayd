package com.yveskwameh.sayd

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.WindowCompat
import com.yveskwameh.sayd.ui.Host
import com.yveskwameh.sayd.ui.SaydApp
import com.yveskwameh.sayd.ui.SaydState
import com.yveskwameh.sayd.ui.Screen

/**
 * Sayd's own screens (design D, approved 12 Nov 2026), in Jetpack Compose.
 * The bubble itself lives in BubbleService and doesn't need this screen to be open.
 */
class MainActivity : ComponentActivity(), Host {

    private lateinit var state: SaydState
    private var micDone: ((Boolean) -> Unit)? = null

    private val micPrompt = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val granted = result[Manifest.permission.RECORD_AUDIO] == true
        SaydLog.add("setup: microphone ${if (granted) "allowed" else "refused"}")
        micDone?.invoke(granted)
        micDone = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        SaydLog.init(this)
        state = SaydState(applicationContext)
        state.refresh(initial = true)
        setContent { SaydApp(state, this) }
        // Updates (direct build only): checked after 15 seconds, then every four hours.
        Updates.changed = { state.updates++ }
        if (BuildConfig.DEBUG) intent?.getStringExtra("updateFeed")?.let { Updates.debugFeed = it; Updates.check(this) }
        Updates.start(this)
        // Pro through Google Play (Play build only): prices, and purchases sent to Sayd's server.
        Billing.onChange = { state.refresh(); state.billing++ }
        Billing.start(this) { Store.token(this) }
        // Debug builds only: shows the welcome and sign-in screens without signing out (the account stays).
        if (BuildConfig.DEBUG && intent?.getBooleanExtra("previewSignIn", false) == true) { state.previewSignIn = true; state.screen = com.yveskwameh.sayd.ui.Screen.SignIn }
        // Debug builds only: Home, History and Settings without an account (an emulator with no sign-in). Nothing is sent.
        if (BuildConfig.DEBUG && intent?.getBooleanExtra("previewMain", false) == true) { state.previewSignIn = true; state.screen = com.yveskwameh.sayd.ui.Screen.Main }
        // Debug builds only: adb shell am start -n com.yveskwameh.sayd/.MainActivity --ez sendTestReport true
        if (BuildConfig.DEBUG && intent?.getBooleanExtra("sendTestReport", false) == true) CrashReports.sendTest(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (BuildConfig.DEBUG) intent.getStringExtra("updateFeed")?.let { Updates.debugFeed = it; Updates.check(this) }
    }

    override fun onResume() {
        super.onResume()
        DevAccess.reEnableBubble(this)
        Updates.opened(this)
        state.refresh()
        // Coming back from Android's settings: move past the card whose switch is now on.
        state.recheckSetup()
        if (state.screen == Screen.Setup && state.awaiting == state.setupStep) {
            state.awaiting = -1
            state.advanceIfGranted()
        }
        Store.token(this)?.let { t ->
            Thread {
                val ok = Api.refreshAccount(t)
                Store.rememberPlan(this)
                runOnUiThread {
                    if (!ok) Store.setToken(this, null, null)
                    state.refresh()
                    // Renewals and cancellations made in Google Play reach the server on every open.
                    if (ok) Billing.start(this) { Store.token(this) }
                }
            }.start()
        }
    }

    // MARK: Host

    override fun requestMic(done: (Boolean) -> Unit) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            done(true); return
        }
        val prefs = getSharedPreferences("sayd", MODE_PRIVATE)
        // After two refusals Android stops asking, so send the person to Sayd's page in Settings instead.
        if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO) && prefs.getBoolean("micAsked", false)) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            done(false); return
        }
        prefs.edit().putBoolean("micAsked", true).apply()
        micDone = done
        val perms = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= 33) perms += Manifest.permission.POST_NOTIFICATIONS
        micPrompt.launch(perms.toTypedArray())
    }

    override fun openAccessibility() {
        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    override fun requestBattery() {
        if (!BuildConfig.BATTERY_PROMPT) {
            // Play build: no one-tap box (see src/direct/AndroidManifest.xml), so Sayd's App info page, where Battery
            // has Unrestricted. Coming back, setup sees it's on and moves on.
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            // Android's own notice, so it shows over App info (Sayd's notes only show inside Sayd). The row is
            // "Battery" on Samsung and "App battery usage" on Pixel.
            android.widget.Toast.makeText(this, "Tap the battery row, then choose Unrestricted", android.widget.Toast.LENGTH_LONG).show()
            return
        }
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    override fun buyPro(plan: Billing.Plan) {
        val id = Account.id
        if (id == null) {
            Billing.message = "Couldn't load your account yet. Check your connection and try again."
            state.billing++
            return
        }
        Billing.buy(this, plan, id)
    }

    override fun openUrl(url: String) {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
    }

    override fun lightBars(light: Boolean) {
        val c = WindowCompat.getInsetsController(window, window.decorView)
        c.isAppearanceLightStatusBars = light
        c.isAppearanceLightNavigationBars = light
    }
}
