package com.yveskwameh.sayd

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors
import kotlin.math.abs

/**
 * Sayd's keyboard strip (Yves picked direction C, 11 Nov 2026): a slim strip over the top row of whatever keyboard
 * is open, with the mic and the four styles. Talking turns it Evergreen with your words moving across it; then
 * "Writing in Polish"; then "Polish · 14 words" with Undo. With no on-screen keyboard (a hardware keyboard),
 * a small mic dot by the edge does the same job.
 */
class BubbleService : AccessibilityService() {

    private enum class State { IDLE, RECORDING, WORKING, DONE }

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private lateinit var wm: WindowManager
    private var view: FrameLayout? = null
    private var params: WindowManager.LayoutParams? = null
    private var onKeyboard = false
    private var state = State.IDLE
    private var recorder: Recorder? = null
    private var lastPackage: String? = null
    private var startedAt = 0L
    private var inserter: Inserter? = null
    private var doneText = ""

    // Pieces of the strip that change while you talk.
    private var blocks: List<View> = emptyList()
    private var timer: TextView? = null

    override fun onServiceConnected() {
        SaydLog.init(this)
        wm = getSystemService(WindowManager::class.java)
        SaydLog.add("strip: service connected (Android ${android.os.Build.VERSION.SDK_INT})")
        Store.token(this)?.let { t -> worker.execute { if (!Api.refreshAccount(t)) Store.setToken(this, null, null) } }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Keyboards (Gboard, Samsung Keyboard) send events too; remember the app being typed in, not the keyboard.
        event?.packageName?.toString()?.let {
            val keyboard = it.contains("inputmethod") || it.contains("honeyboard") || it.contains("keyboard")
            // System UI (clock, notifications) sends events all the time. It only counts when its own field has focus, below.
            if (it != packageName && !keyboard && it != "com.android.systemui") lastPackage = it
        }
        main.removeCallbacks(check)
        main.postDelayed(check, 120)
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        remove()
        recorder?.stop()
        lowerOtherSounds(false)
        super.onDestroy()
    }

    // MARK: Where the strip goes

    /** The on-screen keyboard's place on the screen, or null when none is showing. */
    private fun keyboardBounds(): Rect? = try {
        getWindows().firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }?.let { w ->
            Rect().also { w.getBoundsInScreen(it) }.takeIf { it.height() > dp(80) }
        }
    } catch (_: Exception) {
        null
    }

    private val check = Runnable {
        if (state == State.RECORDING || state == State.WORKING) {
            place() // keep it over the keyboard if the keyboard moves
            return@Runnable
        }
        val field = try {
            findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        } catch (_: Exception) {
            null
        }
        val visible = field != null && field.isEditable && !field.isPassword && field.packageName?.toString() != packageName
        if (!visible) {
            if (state == State.IDLE) remove()
            return@Runnable
        }
        // The focused field belongs to the app being typed in, so it names the app for History and per-app styles.
        field?.packageName?.toString()?.let { lastPackage = it }
        val kb = keyboardBounds() != null
        if (view == null || kb != onKeyboard) {
            remove()
            onKeyboard = kb
            render()
            show()
        } else {
            place()
        }
    }

    private fun show() {
        val v = view ?: return
        val p = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP or Gravity.START }
        params = p
        position(p)
        try {
            wm.addView(v, p)
            SaydLog.add("strip: shown ${if (onKeyboard) "on the keyboard" else "as a dot"} in $lastPackage")
        } catch (e: Exception) {
            SaydLog.add("strip: could not show: ${e.message}")
            view = null
        }
    }

    private fun position(p: WindowManager.LayoutParams) {
        val kb = keyboardBounds()
        val metrics = resources.displayMetrics
        if (onKeyboard && kb != null && tucked) {
            // Tucked away: a small mic tab at the right end of the keyboard's top row.
            p.width = dp(48)
            p.height = dp(46)
            p.x = kb.right - dp(48)
            p.y = kb.top
        } else if (onKeyboard && kb != null) {
            // Over the keyboard's own top row, so it never covers the app's message box.
            p.width = kb.width()
            p.height = dp(46)
            p.x = kb.left
            p.y = kb.top
        } else {
            p.width = dp(52)
            p.height = dp(52)
            p.x = dotX ?: (metrics.widthPixels - dp(64))
            p.y = dotY ?: (metrics.heightPixels * 0.42f).toInt()
        }
    }

    private fun place() {
        val v = view ?: return
        val p = params ?: return
        position(p)
        try {
            wm.updateViewLayout(v, p)
        } catch (_: Exception) {
        }
    }

    private fun remove() {
        view?.let {
            try {
                wm.removeView(it)
            } catch (_: Exception) {
            }
        }
        view = null
        blocks = emptyList()
        timer = null
    }

    /** Builds the strip (or the dot) for the current state, in place. */
    private fun render() {
        val root = view ?: FrameLayout(this).also { view = it }
        root.removeAllViews()
        blocks = emptyList()
        timer = null
        if (!onKeyboard) {
            root.addView(dot(), FrameLayout.LayoutParams(dp(52), dp(52)))
            return
        }
        if (tucked) {
            root.addView(tab(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            return
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), 0, dp(8), 0)
            val dark = state == State.RECORDING || state == State.WORKING
            setBackgroundColor(if (dark) EVERGREEN else Color.WHITE)
        }
        when (state) {
            State.IDLE -> idleRow(row)
            State.RECORDING -> recordingRow(row)
            State.WORKING -> workingRow(row)
            State.DONE -> doneRow(row)
        }
        root.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        // A hairline under the light strip, where it meets the keys.
        if (state == State.IDLE || state == State.DONE) {
            root.addView(View(this).apply { setBackgroundColor(LINE) },
                FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1, Gravity.BOTTOM))
        }
    }

    private fun idleRow(row: LinearLayout) {
        row.addView(circle(R.drawable.ic_mic, EVERGREEN, Color.WHITE, 34) { begin() })
        val chips = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val current = Store.styleFor(this, lastPackage)
        for (m in Writer.modes) {
            val on = m == current
            chips.addView(chip(Writer.shortTitle(m), on) {
                lastPackage?.let { Store.setAppStyle(this, it, m) }
                SaydLog.add("strip: style for $lastPackage set to $m")
                render()
            })
        }
        row.addView(HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(chips)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(6) })
        // Hide: tucks Sayd into a small mic tab at the right end, giving the keyboard's own top row back.
        // It stays tucked in this app until the tab is tapped.
        row.addView(circle(R.drawable.ic_chevron_down, SUNKEN, INK_SOFT, 30) { setTucked(true) })
    }

    private fun recordingRow(row: LinearLayout) {
        row.addView(circle(R.drawable.ic_close, Color.argb(30, 255, 255, 255), Color.WHITE, 34) { cancel() })
        val words = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val widths = listOf(14, 22, 9, 30, 16, 11, 26, 18, 8, 20)
        blocks = widths.map { w ->
            View(this).apply { background = rounded(Color.argb(90, 255, 255, 255), 3) }.also {
                words.addView(it, LinearLayout.LayoutParams(dp(w), dp(9)).apply { marginEnd = dp(4) })
            }
        }
        row.addView(words, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
        timer = label("0:00", Color.argb(200, 255, 255, 255), 12f).also { row.addView(it) }
        row.addView(circle(R.drawable.ic_check, MINT, EVERGREEN, 34) { finish() },
            LinearLayout.LayoutParams(dp(34), dp(34)).apply { marginStart = dp(10) })
    }

    private fun workingRow(row: LinearLayout) {
        val mode = Store.styleFor(this, lastPackage)
        val text = if (Writer.usesAI(mode)) "Writing in ${Writer.shortTitle(mode)}" else "Writing"
        row.addView(label(text, Color.WHITE, 14f, bold = true), LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6) })
        val dots = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf(100, 170, 255).forEach { a ->
            dots.addView(View(this).apply { background = rounded(Color.argb(a, 110, 231, 160), 9) },
                LinearLayout.LayoutParams(dp(6), dp(6)).apply { marginEnd = dp(5) })
        }
        row.addView(dots, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(10) })
    }

    private fun doneRow(row: LinearLayout) {
        row.addView(circle(R.drawable.ic_check, GREEN, Color.WHITE, 28) {})
        row.addView(label(doneText, INK, 14f, bold = true),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(10) })
        if (inserter?.undo != null) {
            row.addView(label("Undo", ACCENT_TEXT, 14f, bold = true).apply {
                setPadding(dp(12), dp(10), dp(8), dp(10))
                setOnClickListener { undoLast() }
            })
        }
    }

    /** Whether the strip is tucked away in the app being typed in (remembered per app). */
    private val tucked get() = state == State.IDLE && Store.tucked(this, lastPackage)

    private fun setTucked(on: Boolean) {
        Store.setTucked(this, lastPackage, on)
        SaydLog.add("strip: ${if (on) "tucked away" else "brought back"} in $lastPackage")
        render()
        place()
    }

    /** The tucked tab: tap brings the strip back; press and hold starts talking straight away. */
    private fun tab(): View = FrameLayout(this).apply {
        setBackgroundColor(Color.TRANSPARENT)
        val pill = ImageView(this@BubbleService).apply {
            setImageResource(R.drawable.ic_mic)
            setColorFilter(Color.WHITE)
            val pad = dp(8)
            setPadding(pad, pad, pad, pad)
            background = rounded(EVERGREEN, 999)
            setOnClickListener { setTucked(false) }
            setOnLongClickListener { begin(); true }
            contentDescription = "Show Sayd"
        }
        addView(pill, FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER))
    }

    /** The edge dot, for when no on-screen keyboard is showing. */
    @SuppressLint("ClickableViewAccessibility")
    private fun dot(): View {
        val color = when (state) { State.RECORDING -> GREEN; State.WORKING -> GREY; else -> EVERGREEN }
        val icon = when (state) { State.RECORDING -> R.drawable.ic_check; else -> R.drawable.ic_mic }
        val v = ImageView(this).apply {
            setImageResource(icon)
            setColorFilter(Color.WHITE)
            val pad = dp(14)
            setPadding(pad, pad, pad, pad)
            background = rounded(color, 999)
        }
        var downX = 0f; var downY = 0f; var startX = 0; var startY = 0; var moved = false
        v.setOnTouchListener { _, e ->
            val p = params ?: return@setOnTouchListener true
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { downX = e.rawX; downY = e.rawY; startX = p.x; startY = p.y; moved = false }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX; val dy = e.rawY - downY
                    if (abs(dx) > dp(6) || abs(dy) > dp(6)) moved = true
                    if (moved) {
                        p.x = startX + dx.toInt(); p.y = startY + dy.toInt()
                        try { view?.let { wm.updateViewLayout(it, p) } } catch (_: Exception) {}
                    }
                }
                MotionEvent.ACTION_UP -> if (moved) { dotX = p.x; dotY = p.y } else when (state) {
                    State.IDLE, State.DONE -> begin()
                    State.RECORDING -> finish()
                    State.WORKING -> {}
                }
            }
            true
        }
        return v
    }

    // MARK: Talking

    private fun moveTo(s: State) {
        state = s
        render()
        place()
    }

    private fun begin() {
        if (Store.token(this) == null) { toast("Open Sayd and sign in first."); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            toast("Open Sayd and allow the microphone."); return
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
            startedAt = System.currentTimeMillis()
            if (Store.duck(this)) lowerOtherSounds(true)
            moveTo(State.RECORDING)
            tick()
        }, 180)
    }

    /** Lights the word blocks with your voice and runs the timer. */
    private fun tick() {
        if (state != State.RECORDING) return
        val level = (recorder?.level ?: 0f).coerceIn(0f, 0.6f) / 0.6f
        val lit = (level * blocks.size).toInt()
        val phase = ((System.currentTimeMillis() / 120) % blocks.size.coerceAtLeast(1)).toInt()
        blocks.forEachIndexed { i, b ->
            val on = ((i - phase + blocks.size) % blocks.size) < lit
            b.background = rounded(if (on) MINT else Color.argb(90, 255, 255, 255), 3)
        }
        val s = ((System.currentTimeMillis() - startedAt) / 1000).toInt()
        timer?.text = "%d:%02d".format(s / 60, s % 60)
        main.postDelayed({ tick() }, 80)
    }

    private fun cancel() {
        val r = recorder ?: return
        recorder = null
        r.stop()
        lowerOtherSounds(false)
        stopService(Intent(this, MicService::class.java))
        SaydLog.add("tap: cancelled")
        moveTo(State.IDLE)
    }

    private fun finish() {
        val r = recorder ?: return
        recorder = null
        val seconds = r.seconds()
        val wav = r.stop()
        lowerOtherSounds(false)
        stopService(Intent(this, MicService::class.java))
        SaydLog.add("tap: stop, %.1f s recorded".format(seconds))
        if (seconds < 0.4f) { moveTo(State.IDLE); return }
        // Whisper invents words for silence ("Thank you."), so silent recordings never go to the server.
        if (!r.heardSound) {
            SaydLog.add("tap: nothing heard, not sent")
            toast("Sayd didn't hear anything. Check the microphone.")
            moveTo(State.IDLE)
            return
        }
        val token = Store.token(this) ?: return moveTo(State.IDLE)
        val app = lastPackage
        moveTo(State.WORKING)
        worker.execute {
            try {
                val result = Dictation.run(this, token, wav, app)
                val ins = Inserter(this)
                val how = ins.insert(result.text)
                Store.add(this, Store.Entry(System.currentTimeMillis(), app, result.mode, result.raw, result.text, how.label, result.engine, seconds.toDouble()))
                SaydLog.add("done: ${Writer.shortTitle(result.mode)}, ${how.label}")
                val words = result.text.split(Regex("""\s+""")).count { it.isNotEmpty() }
                main.post {
                    inserter = ins
                    doneText = if (how == Inserter.How.CLIPBOARD) "Copied. Long-press and Paste"
                    else "${Writer.shortTitle(result.mode)} · $words ${if (words == 1) "word" else "words"}"
                    result.note?.let { toast(it) }
                    showDone()
                }
            } catch (e: Dictation.NothingHeard) {
                main.post { toast(e.message ?: ""); moveTo(State.IDLE) }
            } catch (e: ApiError) {
                SaydLog.add("server: ${e.status} ${e.code}")
                if (e.code == "signed_out") Store.setToken(this, null, null)
                val retryable = e.status >= 500 || e.status == 429
                if (retryable) Store.saveFailed(this, wav, Store.Failed(app, Store.styleFor(this, app), "Sayd's server was busy", System.currentTimeMillis()))
                main.post { toast(if (retryable) "Didn't go through. Open Sayd to try again." else e.message ?: "Sayd's server didn't answer."); moveTo(State.IDLE) }
            } catch (e: Exception) {
                // Keep the recording on the phone so it can be tried again without saying it again.
                SaydLog.add("server: failed ${e.javaClass.simpleName}: ${e.message}")
                Store.saveFailed(this, wav, Store.Failed(app, Store.styleFor(this, app), "No internet", System.currentTimeMillis()))
                main.post { toast("Didn't go through. Open Sayd to try again."); moveTo(State.IDLE) }
            }
        }
    }

    /** "Polish · 14 words" with Undo for 4 seconds, then back to the mic and styles. */
    private fun showDone() {
        if (!onKeyboard) { moveTo(State.IDLE); return }
        moveTo(State.DONE)
        main.removeCallbacks(backToIdle)
        main.postDelayed(backToIdle, 4000)
    }

    private val backToIdle = Runnable {
        if (state == State.DONE) {
            inserter = null
            moveTo(State.IDLE)
            main.post(check)
        }
    }

    private fun undoLast() {
        val undo = inserter?.undo ?: return
        worker.execute {
            val ok = try { undo() } catch (_: Exception) { false }
            SaydLog.add("undo: ${if (ok) "done" else "couldn't"}")
            main.post {
                if (!ok) toast("Couldn't undo here. The text is still in History.")
                inserter = null
                moveTo(State.IDLE)
            }
        }
    }

    // MARK: Lowering other sounds while you talk (like "Lower other sounds" on the Mac)

    private var focus: AudioFocusRequest? = null

    private fun lowerOtherSounds(on: Boolean) {
        val audio = getSystemService(AudioManager::class.java)
        if (on) {
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attrs).build()
            val granted = audio.requestAudioFocus(req)
            focus = req
            SaydLog.add("sound: other sounds lowered (${if (granted == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) "granted" else "refused"})")
        } else {
            focus?.let { audio.abandonAudioFocusRequest(it) }
            focus = null
        }
    }

    // MARK: Small views in Sayd's style (no shadows, no gradients)

    private fun circle(icon: Int, bg: Int, fg: Int, sizeDp: Int, onTap: () -> Unit) = ImageView(this).apply {
        setImageResource(icon)
        setColorFilter(fg)
        val pad = dp(sizeDp) / 4
        setPadding(pad, pad, pad, pad)
        background = rounded(bg, 999)
        layoutParams = LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp))
        setOnClickListener { onTap() }
    }

    private fun chip(text: String, on: Boolean, onTap: () -> Unit) = label(text, if (on) ACCENT_TEXT else INK_SOFT, 13f, bold = on).apply {
        background = rounded(if (on) ACCENT_SOFT else SUNKEN, 999)
        setPadding(dp(11), dp(6), dp(11), dp(6))
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(6) }
        setOnClickListener { onTap() }
    }

    private fun label(text: String, color: Int, size: Float, bold: Boolean = false) = TextView(this).apply {
        this.text = text
        setTextColor(color)
        textSize = size
        maxLines = 1
        if (bold) typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }

    private fun rounded(color: Int, radiusDp: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radiusDp).toFloat()
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    companion object {
        private val EVERGREEN = Color.parseColor("#13301F")
        private val GREEN = Color.parseColor("#1F9D57")
        private val MINT = Color.parseColor("#6EE7A0")
        private val ACCENT_SOFT = Color.parseColor("#DDF3E5")
        private val ACCENT_TEXT = Color.parseColor("#126B3E")
        private val INK = Color.parseColor("#0E1A14")
        private val INK_SOFT = Color.parseColor("#3E4C45")
        private val SUNKEN = Color.parseColor("#F0F3F1")
        private val LINE = Color.parseColor("#DCE3DF")
        private val GREY = Color.parseColor("#8A9590")
        private var dotX: Int? = null
        private var dotY: Int? = null
    }
}
