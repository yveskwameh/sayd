package com.yveskwameh.sayd

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Toast
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs

/**
 * The floating bubble. Appears when you tap into a text field in any app; tap it to talk, tap again to finish.
 * The words go through Sayd's server and are typed into the field (see Inserter for how).
 */
class BubbleService : AccessibilityService() {

    private enum class State { IDLE, RECORDING, WORKING }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var windows: WindowManager
    private var bubble: FrameLayout? = null
    private var icon: ImageView? = null
    private var params: WindowManager.LayoutParams? = null
    private var state = State.IDLE
    private var recorder: Recorder? = null
    private var lastPackage: String? = null

    override fun onServiceConnected() {
        SaydLog.init(this)
        windows = getSystemService(WindowManager::class.java)
        SaydLog.add("bubble: service connected (Android ${android.os.Build.VERSION.SDK_INT})")
        Store.token(this)?.let { t -> worker.execute { if (!Api.refreshAccount(t)) Store.setToken(this, null, null) } }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Keyboards (Gboard, Samsung Keyboard) send events too; remember the app being typed in, not the keyboard.
        event?.packageName?.toString()?.let {
            val keyboard = it.contains("inputmethod") || it.contains("honeyboard") || it.contains("keyboard")
            if (it != packageName && !keyboard) lastPackage = it
        }
        main.removeCallbacks(check)
        main.postDelayed(check, 120)
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        hide(force = true)
        recorder?.stop()
        super.onDestroy()
    }

    // MARK: Showing and hiding

    private val check = Runnable {
        if (state != State.IDLE) return@Runnable
        val field = try {
            findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        } catch (_: Exception) {
            null
        }
        val visible = field != null && field.isEditable && !field.isPassword && field.packageName?.toString() != packageName
        if (visible) show(field?.packageName?.toString()) else hide()
    }

    private fun show(app: String?) {
        if (bubble != null) return
        val size = dp(56)
        val view = FrameLayout(this)
        val img = ImageView(this).apply {
            setImageResource(android.R.drawable.ic_btn_speak_now)
            setColorFilter(Color.WHITE)
            val pad = dp(14)
            setPadding(pad, pad, pad, pad)
        }
        view.addView(img, FrameLayout.LayoutParams(size, size))
        icon = img
        paint(State.IDLE)

        val metrics = resources.displayMetrics
        val p = WindowManager.LayoutParams(
            size, size,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = savedX ?: (metrics.widthPixels - size - dp(12))
            y = savedY ?: (metrics.heightPixels * 0.42f).toInt()
        }
        attachTouch(view, p)
        try {
            windows.addView(view, p)
            bubble = view
            params = p
            SaydLog.add("bubble: shown in $app")
        } catch (e: Exception) {
            SaydLog.add("bubble: could not show: ${e.message}")
        }
    }

    private fun hide(force: Boolean = false) {
        if (!force && state != State.IDLE) return
        bubble?.let {
            try {
                windows.removeView(it)
            } catch (_: Exception) {
            }
        }
        bubble = null
        icon = null
    }

    private fun paint(s: State) {
        val color = when (s) {
            State.IDLE -> Color.parseColor("#13301F")
            State.RECORDING -> Color.parseColor("#1F9D57")
            State.WORKING -> Color.parseColor("#8A9590")
        }
        icon?.background = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(color)
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachTouch(view: View, p: WindowManager.LayoutParams) {
        var downX = 0f
        var downY = 0f
        var startX = 0
        var startY = 0
        var moved = false
        view.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> {
                    downX = e.rawX; downY = e.rawY; startX = p.x; startY = p.y; moved = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX
                    val dy = e.rawY - downY
                    if (abs(dx) > dp(6) || abs(dy) > dp(6)) moved = true
                    if (moved) {
                        p.x = startX + dx.toInt(); p.y = startY + dy.toInt()
                        try {
                            windows.updateViewLayout(view, p)
                        } catch (_: Exception) {
                        }
                    }
                }
                MotionEvent.ACTION_UP -> {
                    if (moved) {
                        savedX = p.x; savedY = p.y
                    } else {
                        tapped()
                    }
                }
            }
            true
        }
    }

    // MARK: Talking

    private fun tapped() {
        when (state) {
            State.IDLE -> begin()
            State.RECORDING -> finish()
            State.WORKING -> {}
        }
    }

    private fun begin() {
        val token = Store.token(this)
        if (token == null) {
            toast("Open Sayd and sign in first.")
            return
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            toast("Open Sayd and allow the microphone.")
            return
        }
        SaydLog.add("tap: start talking in $lastPackage")
        try {
            startForegroundService(Intent(this, MicService::class.java))
        } catch (e: Exception) {
            SaydLog.add("mic service: start threw ${e.javaClass.simpleName}: ${e.message}")
        }
        // Give the service a moment to reach the foreground before opening the mic.
        main.postDelayed({
            val r = Recorder()
            if (!r.start()) {
                stopService(Intent(this, MicService::class.java))
                toast("Android didn't let Sayd use the microphone.")
                return@postDelayed
            }
            recorder = r
            lowerOtherSounds(true)
            state = State.RECORDING
            paint(State.RECORDING)
            pulse()
        }, 180)
    }

    private fun pulse() {
        if (state != State.RECORDING) {
            icon?.scaleX = 1f; icon?.scaleY = 1f
            return
        }
        val s = 1f + (recorder?.level ?: 0f).coerceIn(0f, 0.5f) * 0.5f
        icon?.scaleX = s; icon?.scaleY = s
        main.postDelayed({ pulse() }, 60)
    }

    private fun finish() {
        val r = recorder ?: return
        recorder = null
        state = State.WORKING
        paint(State.WORKING)
        val seconds = r.seconds()
        val wav = r.stop()
        lowerOtherSounds(false)
        stopService(Intent(this, MicService::class.java))
        SaydLog.add("tap: stop, %.1f s recorded".format(seconds))
        if (seconds < 0.4f) {
            reset()
            return
        }
        // Whisper invents words for silence ("Thank you.", "I'm not sure what it is."), so silent recordings never go to the server.
        if (!r.heardSound) {
            SaydLog.add("tap: nothing heard, not sent")
            toast("Sayd didn't hear anything. Check the microphone.")
            reset()
            return
        }
        val token = Store.token(this) ?: return reset()
        val app = lastPackage
        worker.execute {
            try {
                val result = Dictation.run(this, token, wav, app)
                val how = Inserter(this).insert(result.text)
                Store.add(this, Store.Entry(System.currentTimeMillis(), app, result.mode, result.raw, result.text, how.label, result.engine))
                SaydLog.add("done: ${Writer.shortTitle(result.mode)}, ${how.label}")
                main.post {
                    when {
                        how == Inserter.How.CLIPBOARD -> toast("Copied. Long-press the field and tap Paste.")
                        result.note != null -> toast(result.note)
                    }
                    reset()
                }
            } catch (e: Dictation.NothingHeard) {
                main.post { toast(e.message ?: ""); reset() }
            } catch (e: ApiError) {
                SaydLog.add("server: ${e.status} ${e.code}")
                if (e.code == "signed_out") Store.setToken(this, null, null)
                val retryable = e.status >= 500 || e.status == 429
                if (retryable) Store.saveFailed(this, wav, Store.Failed(app, Store.styleFor(this, app), "Sayd's server was busy", System.currentTimeMillis()))
                main.post { toast(if (retryable) "Didn't go through. Open Sayd to try again." else e.message ?: "Sayd's server didn't answer."); reset() }
            } catch (e: Exception) {
                // Keep the recording on the phone so it can be tried again without saying it again.
                SaydLog.add("server: failed ${e.javaClass.simpleName}: ${e.message}")
                Store.saveFailed(this, wav, Store.Failed(app, Store.styleFor(this, app), "No internet", System.currentTimeMillis()))
                main.post { toast("Didn't go through. Open Sayd to try again."); reset() }
            }
        }
    }

    // MARK: Lowering other sounds while you talk (like "Lower other sounds" on the Mac)

    private var focus: android.media.AudioFocusRequest? = null

    private fun lowerOtherSounds(on: Boolean) {
        val audio = getSystemService(android.media.AudioManager::class.java)
        if (on) {
            val attrs = android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_ASSISTANT)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            val req = android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(attrs)
                .build()
            val granted = audio.requestAudioFocus(req)
            focus = req
            SaydLog.add("sound: other sounds lowered (${if (granted == android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED) "granted" else "refused"})")
        } else {
            focus?.let { audio.abandonAudioFocusRequest(it) }
            focus = null
        }
    }

    private fun reset() {
        state = State.IDLE
        paint(State.IDLE)
        main.post(check)
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    companion object {
        private var savedX: Int? = null
        private var savedY: Int? = null
    }
}
