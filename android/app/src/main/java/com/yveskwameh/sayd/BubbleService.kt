package com.yveskwameh.sayd

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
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
    /** "Writing" while a dictation goes to the server; "Writing 2 of 4" for a long one sent in pieces. */
    private var workingLabel: TextView? = null
    private var inserter: Inserter? = null
    private var doneText = ""

    /** A compact mic (corner, field, bubble) can open the full strip for a moment, to change the style. */
    private var peek = false
    /** The focused text box on screen, for the mic that sits beside it. */
    private var fieldBounds: Rect? = null
    /** The mic style the current view was built for, so a change in Settings rebuilds it. */
    private var renderedStyle = ""
    private val micStyle get() = Store.micStyle(this).let { if (Store.freeMic(it) || Store.proMic(this)) it else "bubble" }
    /** The app's own buttons around the text box (send, voice note, attach), so a small mic never covers them. */
    private var controls: List<Rect> = emptyList()
    private val bubbleStyle get() = micStyle == "bubble"
    /** The small mic instead of the strip: only while idle, over a keyboard, in a compact style, and not peeking. */
    private val compact get() = state == State.IDLE && !peek && ((onKeyboard && micStyle != "strip") || bubbleStyle)

    // Pieces of the strip that change while you talk.
    private var blocks: List<View> = emptyList()
    private var timer: TextView? = null

    override fun onServiceConnected() {
        SaydLog.init(this)
        wm = getSystemService(WindowManager::class.java)
        SaydLog.add("strip: service connected (Android ${android.os.Build.VERSION.SDK_INT})")
        // A fresh start never holds the microphone. Android can re-bind accessibility services at any moment (Samsung
        // does it when its Assistant Menu re-registers), and a recording from before can't carry over.
        stopService(Intent(this, MicService::class.java))
        Store.token(this)?.let { t -> worker.execute { if (!Api.refreshAccount(t)) Store.setToken(this, null, null) else Store.rememberPlan(this) } }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Keyboards (Gboard, Samsung Keyboard) send events too; remember the app being typed in, not the keyboard.
        // Content changes come only for the keyboard: its top row switching between toolbar and suggestions. Other apps
        // send them constantly (timers, videos), so those are ignored straight away.
        if (event?.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            val pkg = event.packageName?.toString() ?: return
            if (!(pkg.contains("inputmethod") || pkg.contains("honeyboard") || pkg.contains("keyboard"))) return
            if (state != State.IDLE || micStyle != "strip") return
            main.removeCallbacks(check)
            main.postDelayed(check, 120)
            return
        }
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
        recorder?.let { r ->
            SaydLog.add("strip: Android closed the service while listening")
            // What was said so far is already in its file on the phone: keep it in History to try again.
            r.stop()
            if (r.seconds() >= 1f && r.heardSound) {
                Recordings.fail(this, r.sink.id, "Android closed Sayd while it was listening")
                toast("Sayd stopped listening. What you said is kept in Sayd's History.")
            } else {
                Recordings.discard(this, r.sink.id)
                toast("Sayd stopped listening. Tap the tab to try again.")
            }
        }
        recorder = null
        // Also let go of the microphone service, or Android keeps showing the mic as in use (seen 13 Nov 2026).
        stopService(Intent(this, MicService::class.java))
        lowerOtherSounds(false)
        hideThumbs()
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

    /**
     * Whether the keyboard's top row is showing word suggestions (autocorrect) rather than its toolbar. Suggestions
     * are words, the toolbar is icons: Samsung Keyboard's candidate_view and Gboard's suggestion strip both expose
     * their words as text, and their toolbar buttons only as descriptions (checked on the S10e, 13 Nov 2026).
     */
    private fun keyboardSuggesting(kb: Rect): Boolean = try {
        val root = getWindows().firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }?.root
        if (root == null) false else {
            val band = kb.top + dp(60)
            val queue = ArrayDeque<AccessibilityNodeInfo>().apply { add(root) }
            var n = 0
            var found = false
            while (queue.isNotEmpty() && n < 300 && !found) {
                val node = queue.removeFirst()
                n++
                // Only what's on screen: Samsung keeps its last suggestions in the tree, hidden, while the toolbar shows.
                // Samsung shows suggestions as text (candidate_view). Gboard shows them as descriptions inside
                // softkey_holder_fixed_candidates, which isn't there while its toolbar shows (emulator, 13 Nov 2026).
                val id = node.viewIdResourceName ?: ""
                if (node.isVisibleToUser && (!node.text.isNullOrBlank() || id.contains("candidate", ignoreCase = true))) {
                    val r = Rect().also { node.getBoundsInScreen(it) }
                    if (r.top < band && r.bottom > kb.top && r.width() > dp(8)) {
                        found = true
                        if (!suggesting) SaydLog.add("strip: keyboard suggesting (\"${node.text.toString().take(12)}\" ${node.viewIdResourceName?.substringAfterLast('/')})")
                    }
                }
                for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
            }
            found
        }
    } catch (_: Exception) {
        false
    }

    /** The last keyboard and text box positions seen, so the tab is placed only once they stop moving. */
    private var settleKb: Rect? = null
    private var settleField: Rect? = null
    private var settleTries = 0

    /** Apps already noted in the log as to how their text box was found (once per app per run). */
    private val reported = HashSet<String>()

    /** True while the keyboard shows suggestions, so the strip waits as a small mic at the row's end. */
    private var suggesting = false
    /** Whether the current view was built for that, so a change rebuilds it. */
    private var renderedSuggesting = false

    private val check: Runnable = Runnable {
        if (state == State.RECORDING || state == State.WORKING) {
            place() // keep it over the keyboard if the keyboard moves
            return@Runnable
        }
        // Android's focused box first, then a search of the app's windows (X, Instagram comments: TypingField.kt).
        val field = typingField(this)
        val kbNow = keyboardBounds()
        val kbUp = kbNow != null
        // The edge tab waits until the keyboard and the text box have stopped moving, then shows once in its place.
        // Placed while the keyboard was still sliding up, it showed over the keyboard and then jumped (Yves, 14 Nov
        // 2026). Same reading twice in a row, 80 ms apart, on any phone and keyboard; at most about two thirds of a second.
        if (bubbleStyle && state == State.IDLE && field != null) {
            val fieldNow = try { Rect().also { field.getBoundsInScreen(it) } } catch (_: Exception) { null }
            // No keyboard yet right after the tap: wait for it (a hardware keyboard never brings one, so not forever).
            val settled = kbNow == settleKb && fieldNow == settleField && (kbNow != null || settleTries >= 6)
            settleKb = kbNow?.let { Rect(it) }
            settleField = fieldNow
            if (!settled && settleTries < 8) {
                settleTries++
                main.removeCallbacks(check)
                main.postDelayed(check, 80)
                return@Runnable
            }
            settleTries = 0
        }
        val activePkg = try { rootInActiveWindow?.packageName?.toString() } catch (_: Exception) { null }
        // The keyboard is up in an app but no box can be found at all: still show, since the person is typing.
        // Android 13+ types at the cursor without the box; older phones get the words on the clipboard to paste.
        val blind = field == null && kbUp && activePkg != null && activePkg != packageName &&
            activePkg != "com.android.systemui" && !activePkg.contains("launcher")
        val visible = blind || (field != null && !field.isPassword && field.packageName?.toString() != packageName)
        val pkgNow = field?.packageName?.toString() ?: activePkg
        if (kbUp && pkgNow != null && pkgNow !in reported) {
            reported += pkgNow
            val direct = try { findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isEditable == true } catch (_: Exception) { false }
            SaydLog.add("strip: typing in $pkgNow: " + when {
                field != null && direct -> "Android reports the box"
                field != null -> "box found by searching (${field.className?.toString()?.substringAfterLast('.')})"
                else -> "no box found, showing anyway"
            })
        }
        if (blind) lastPackage = activePkg
        if (!visible) {
            // The bubble slides off the edge when you leave the text box. Everything else just goes.
            if (state == State.IDLE) { if (bubbleStyle && view != null) slideAway() else remove() }
            return@Runnable
        }
        // The focused field belongs to the app being typed in, so it names the app for History and per-app styles.
        field?.packageName?.toString()?.let { lastPackage = it }
        fieldBounds = try { Rect().also { field?.getBoundsInScreen(it) } } catch (_: Exception) { null }
        controls = if (micStyle != "strip") appControls() else emptyList()
        val kbRect = keyboardBounds()
        val kb = kbRect != null
        // The strip sits on the keyboard's top row. When that row shows suggestions, it steps aside (Yves, 13 Nov 2026:
        // the strip was covering autocorrect).
        val nowSuggesting = kbRect != null && state == State.IDLE && micStyle == "strip" && !peek && keyboardSuggesting(kbRect)
        if (suggesting && !nowSuggesting) SaydLog.add("strip: keyboard toolbar back")
        suggesting = nowSuggesting
        // The bubble looks the same with or without a keyboard: it only moves, it isn't rebuilt (a rebuild replayed
        // its slide-in, a flicker each time the keyboard opened or closed).
        if (view != null && bubbleStyle && state == State.IDLE && !peek && renderedStyle == micStyle) {
            onKeyboard = kb
            if (leaving) {
                // Back in a text box while it was sliding away: it slides back in.
                leaving = false
                slide?.cancel()
                val from = params?.x ?: 0
                params?.let { position(it) }
                val to = params?.x ?: 0
                params?.x = from
                slideX(from, to, null)
                return@Runnable
            }
            place()
            return@Runnable
        }
        if (view == null || kb != onKeyboard || renderedStyle != micStyle || suggesting != renderedSuggesting) {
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
        val slideIn = bubbleStyle && state == State.IDLE
        val target = p.x
        if (slideIn) p.x = if (target > resources.displayMetrics.widthPixels / 2) resources.displayMetrics.widthPixels else -p.width
        try {
            wm.addView(v, p)
            if (slideIn) slideX(p.x, target, null)
            SaydLog.add("strip: shown ${if (onKeyboard) "on the keyboard" else "as a dot"} in $lastPackage")
        } catch (e: Exception) {
            SaydLog.add("strip: could not show: ${e.message}")
            view = null
        }
    }

    private fun position(p: WindowManager.LayoutParams) {
        val kb = keyboardBounds()
        val metrics = resources.displayMetrics
        p.gravity = Gravity.TOP or Gravity.START
        if (bubbleStyle && state != State.IDLE) {
            placeFloating(p, kb)
            return
        }
        if (onKeyboard && kb != null && atRowEnd) {
            // Tucked away, or the keyboard is suggesting words: a small mic at the right end of the keyboard's top row,
            // where Samsung Keyboard has its Tips button and Gboard its own mic, so the suggestions stay in view.
            p.width = dp(48)
            p.height = dp(46)
            p.x = kb.right - dp(48)
            p.y = kb.top
        } else if (onKeyboard && kb != null && compact) {
            placeCompact(p, kb)
        } else if (onKeyboard && kb != null) {
            // Over the keyboard's own top row, so it never covers the app's message box.
            p.width = kb.width()
            p.height = dp(46)
            p.x = kb.left
            p.y = kb.top
        } else if (bubbleStyle && state == State.IDLE) {
            placeBubble(p, null)
        } else {
            p.width = dp(52)
            p.height = dp(52)
            p.x = dotX ?: (metrics.widthPixels - dp(64))
            p.y = dotY ?: (metrics.heightPixels * 0.42f).toInt()
        }
    }

    /**
     * Where the small mic goes in each compact style. It never sits on the keys, and never on the app's own buttons:
     * WhatsApp's voice-note button sits right next to its message box, just above the keyboard (Yves, 12 Nov 2026).
     */
    private fun placeCompact(p: WindowManager.LayoutParams, kb: Rect) {
        if (bubbleStyle) { placeBubble(p, kb); return }
        val size = dp(if (micStyle == "field") 44 else 52)
        p.width = size
        p.height = size
        val gap = dp(8)
        val fb = fieldBounds
        // The input bar: the text box plus the app's buttons beside it (send, voice note, attach, emoji).
        val barTop = inputBarTop(kb)
        if (micStyle == "field" && fb != null && fb.width() > dp(140) && fb.bottom <= kb.top + dp(4) && fb.top >= 0) {
            // Beside the text box: at its right end, inside it, unless an app button is there. Then just above it.
            val inside = Rect(fb.right - size - dp(4), fb.centerY() - size / 2, fb.right - dp(4), fb.centerY() + size / 2)
            if (controls.none { Rect.intersects(it, inside) }) {
                p.x = inside.left
                p.y = inside.top.coerceAtMost(kb.top - size)
            } else {
                p.x = fb.right - size
                p.y = barTop - size - gap
            }
            return
        }
        // The corner: above the whole input bar, along the keyboard's width.
        val f = Store.cornerSpot(this)
        p.x = (kb.left + gap + f * (kb.width() - size - gap * 2)).toInt()
        p.y = barTop - size - gap
    }

    /**
     * The edge tab's panel while you talk, and its pills after (Yves, 13 Nov 2026, option 3: the keyboard stays
     * untouched). Talking: the whole width, just above the app's message box and its buttons. Writing, then Added
     * with Undo: a pill beside the tab, on the tab's side.
     */
    private fun placeFloating(p: WindowManager.LayoutParams, kb: Rect?) {
        val screenW = resources.displayMetrics.widthPixels
        val screenH = resources.displayMetrics.heightPixels
        val bottom = kb?.let { inputBarTop(it) } ?: (screenH - dp(96))
        if (state == State.RECORDING) {
            p.width = screenW - dp(16)
            p.height = dp(104)
            p.x = dp(8)
            p.y = (bottom - p.height - dp(8)).coerceAtLeast(dp(56))
        } else {
            val right = Store.bubbleSpot(this).first
            p.gravity = Gravity.TOP or (if (right) Gravity.END else Gravity.START)
            p.width = WindowManager.LayoutParams.WRAP_CONTENT
            p.height = dp(48)
            p.x = dp(8)
            p.y = (bottom - p.height - dp(12)).coerceAtLeast(dp(56))
        }
    }

    /** What the edge tab's panel shows: talking with the styles, writing, or done with Undo. */
    private fun floatingPanel(): View {
        if (state == State.RECORDING) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = rounded(EVERGREEN, 20)
                setPadding(dp(8), dp(8), dp(8), dp(8))
            }
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
            recordingRow(row)
            card.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40)))
            // The four styles, so the style is picked while talking. It's kept for this app, like the strip's chips.
            val chips = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            val current = Store.styleFor(this, lastPackage)
            Writer.modes.forEachIndexed { i, m ->
                val on = m == current
                chips.addView(label(Writer.shortTitle(m), if (on) Color.parseColor("#0F3D25") else Color.WHITE, 13f, bold = on).apply {
                    gravity = Gravity.CENTER
                    background = rounded(if (on) MINT else Color.argb(30, 255, 255, 255), 999)
                    contentDescription = "Write in ${Writer.shortTitle(m)}" + if (on) ", chosen" else ""
                    setOnClickListener {
                        lastPackage?.let { Store.setAppStyle(this@BubbleService, it, m) }
                        SaydLog.add("strip: style for $lastPackage set to $m while talking")
                        render()
                    }
                }, LinearLayout.LayoutParams(0, dp(34), 1f).apply { if (i > 0) marginStart = dp(6) })
            }
            card.addView(chips, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(34)).apply { topMargin = dp(8) })
            if (openFromTab) { openFromTab = false; morphFromTab(card) }
            return card
        }
        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), 0, dp(8), 0)
            background = rounded(if (state == State.WORKING) EVERGREEN else SURFACE, 999)
        }
        if (state == State.WORKING) workingRow(pill) else doneRow(pill)
        growFromTab(pill, 0.85f, 220)
        return pill
    }

    /** The top of the app's input bar: the text box and any button level with it, or the keyboard when there's none. */
    private fun inputBarTop(kb: Rect): Int {
        val fb = fieldBounds ?: return kb.top
        // Only a text box sitting on the keyboard counts (a chat box). A box higher up leaves the corner at the keyboard.
        if (fb.bottom < kb.top - dp(120) || fb.top < 0) return kb.top
        var top = minOf(fb.top, kb.top)
        for (c in controls) if (c.bottom > fb.top && c.top < fb.bottom && c.bottom <= kb.top + dp(4)) top = minOf(top, c.top)
        return top
    }

    /**
     * The bubble: a tab docked to the left or right edge, at the height it was left, kept above the keyboard and
     * moved up off any of the app's buttons it would cover.
     */
    private fun placeBubble(p: WindowManager.LayoutParams, kb: Rect?) {
        // The touch area. The tab drawn inside it is 26 by 40 (compactMic).
        val w = dp(48)
        val h = dp(52)
        p.width = w
        p.height = h
        val screenW = resources.displayMetrics.widthPixels
        val screenH = resources.displayMetrics.heightPixels
        val (right, yf) = Store.bubbleSpot(this)
        p.x = if (right) screenW - w else 0
        // Never up in the app's top bar (Chrome's tabs and menu, a chat's call buttons).
        val top = dp(110)
        val bottom = ((kb?.let { inputBarTop(it) } ?: (screenH - dp(96))) - h - dp(8)).coerceAtLeast(top)
        val want = (yf * screenH).toInt().coerceIn(top, bottom)
        // Only what you see counts against the app's buttons: the 26 by 40 tab plus a small margin, not the whole
        // touch area around it, so it doesn't dodge buttons it isn't touching.
        val tabX = if (right) screenW - dp(26) else 0
        // Free unless the tab you see (26 by 40 dp) would hide a quarter or more of one of the app's buttons, or sit
        // mostly on one. The end of a long link (X's "View quotes ›" above its reply box) leaves the link easy to tap,
        // so it doesn't count; Instagram's emoji buttons and WhatsApp's voice-note button do.
        // Strict everywhere (nothing more than a sliver of a button under it), except right above the text box, the
        // spot Yves wants, where the end of a long link may sit under it (lenient). X's Reply button stays clear.
        fun free(y: Int, lenient: Boolean = false): Boolean {
            val tab = Rect(tabX, y + dp(6), tabX + dp(26), y + dp(46))
            val tabArea = tab.width() * tab.height()
            for (c in controls) {
                val i = Rect(tab)
                if (!i.intersect(c)) continue
                val hidden = i.width() * i.height()
                if (!lenient && hidden * 16 >= tabArea) return false
                if (hidden * 4 >= c.width() * c.height() || hidden * 10 >= tabArea * 6) return false
            }
            return true
        }
        // Dragged up the screen on purpose: kept there. Dragged back down near the message box: home again.
        val dragged = yf < 0.999f && want < bottom - dp(56)
        if (!dragged) {
            // Its home (Yves, 14 Nov 2026): just above the keyboard, never on it (on the keyboard it covered the
            // keyboard's "more" button). Where the app has buttons there (X's Reply), the nearest clear space above
            // the text box, as high as it takes.
            // In order, each must be clear: just above the keyboard (Chrome), just above the text box (chats), beside
            // the top of the text box on the edge (X's reply box, whose top edge has a "View quotes" link above it),
            // then the nearest clear space higher up (Instagram, above its emoji row). The tab you see spans
            // y + 6 dp to y + 46 dp of its window.
            val barTop = kb?.let { inputBarTop(it) } ?: (screenH - dp(96))
            val spots = listOfNotNull(
                kb?.let { it.top - h - dp(4) to false },
                (barTop - dp(50)) to true,
                if (kb != null && barTop < kb.top - dp(30)) (barTop - dp(6)) to false else null,
            )
            for ((s, lenient) in spots) if (s >= top && s + h <= (kb?.top ?: screenH) + dp(6) && free(s, lenient)) { p.y = s; return }
            var y = bottom
            while (y >= top) {
                if (free(y)) { p.y = y; return }
                y -= dp(8)
            }
            p.y = bottom
            return
        }
        // Dragged somewhere by the person: the free spot nearest to where they left it, looking up and down.
        var y = bottom
        var off = 0
        while (off <= bottom - top) {
            if (want - off >= top && free(want - off)) { y = want - off; break }
            if (want + off <= bottom && free(want + off)) { y = want + off; break }
            off += dp(8)
        }
        p.y = y
    }

    /** The app's buttons on screen, from the accessibility tree (tappable, visible, not text boxes, not whole rows). */
    private fun appControls(): List<Rect> {
        val out = ArrayList<Rect>()
        val root = try { rootInActiveWindow } catch (_: Exception) { null } ?: return out
        if (root.packageName?.toString() == packageName) return out
        val screenW = resources.displayMetrics.widthPixels
        val queue = ArrayDeque<AccessibilityNodeInfo>()
        queue.add(root)
        var n = 0
        while (queue.isNotEmpty() && n < 500) {
            val node = queue.removeFirst()
            n++
            try {
                if (node.isVisibleToUser && (node.isClickable || node.isLongClickable) && !node.isEditable) {
                    val r = Rect().also { node.getBoundsInScreen(it) }
                    if (r.width() in 1 until (screenW * 0.6f).toInt() && r.height() in 1 until dp(160)) out.add(r)
                }
                for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
            } catch (_: Exception) {
            }
        }
        return out
    }

    /** Moves the small mic's window sideways (the bubble sliding in or away). Snaps when animations are off. */
    private var slide: android.animation.ValueAnimator? = null
    /** True while the bubble slides away. Coming back to a text box cancels it. */
    private var leaving = false

    private fun slideX(from: Int, to: Int, done: (() -> Unit)?) {
        val v = view ?: return
        val p = params ?: return
        slide?.cancel()
        slide = android.animation.ValueAnimator.ofInt(from, to).apply {
            duration = 260
            interpolator = android.view.animation.DecelerateInterpolator()
            addUpdateListener {
                p.x = it.animatedValue as Int
                try { if (v.isAttachedToWindow) wm.updateViewLayout(v, p) } catch (_: Exception) {}
            }
            addListener(object : android.animation.AnimatorListenerAdapter() {
                override fun onAnimationEnd(a: android.animation.Animator) { done?.invoke() }
            })
            start()
        }
    }

    /** The bubble leaves by sliding off its edge, then goes. */
    private fun slideAway() {
        val p = params ?: return remove()
        val screenW = resources.displayMetrics.widthPixels
        val out = if (p.x > screenW / 2) screenW else -p.width
        if (p.x == out) return
        leaving = true
        slideX(p.x, out) { if (leaving && state == State.IDLE) { leaving = false; remove() } }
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
        stopWave()
        blocks = emptyList()
        timer = null
    }

    /** Builds the strip (or the dot) for the current state, in place. */
    private fun render() {
        val root = view ?: FrameLayout(this).also { view = it }
        root.removeAllViews()
        blocks = emptyList()
        timer = null
        renderedStyle = micStyle
        renderedSuggesting = suggesting
        if (bubbleStyle && state != State.IDLE) {
            val full = state == State.RECORDING
            root.addView(floatingPanel(), FrameLayout.LayoutParams(
                if (full) ViewGroup.LayoutParams.MATCH_PARENT else ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ))
            return
        }
        if (!onKeyboard && !(bubbleStyle && state == State.IDLE)) {
            root.addView(dot(), FrameLayout.LayoutParams(dp(52), dp(52)))
            return
        }
        if (atRowEnd) {
            root.addView(tab(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            return
        }
        if (compact) {
            root.addView(compactMic(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            return
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), 0, dp(8), 0)
            val dark = state == State.RECORDING || state == State.WORKING
            setBackgroundColor(if (dark) EVERGREEN else SURFACE)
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
        row.addView(circle(R.drawable.hi_mic, EVERGREEN, Color.WHITE, 34) { begin() })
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
        row.addView(circle(R.drawable.hi_down, SUNKEN, INK_SOFT, 30) {
            if (micStyle == "strip") setTucked(true) else { peek = false; render(); place() }
        }.apply { contentDescription = "Hide the styles" })
    }

    private fun recordingRow(row: LinearLayout) {
        row.addView(circle(R.drawable.hi_close, Color.argb(30, 255, 255, 255), Color.WHITE, 34) { cancel() })
        val words = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val widths = listOf(14, 22, 9, 30, 16, 11, 26, 18, 8, 20)
        // Mint word blocks that pulse in turn while Sayd listens, like the design canvas (startWave).
        blocks = widths.map { w ->
            View(this).apply { background = rounded(MINT, 3); alpha = 0.35f; scaleY = 0.7f }.also {
                words.addView(it, LinearLayout.LayoutParams(dp(w), dp(8)).apply { marginEnd = dp(4) })
            }
        }
        row.addView(words, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
        timer = label("0:00", Color.argb(200, 255, 255, 255), 12f).also { row.addView(it) }
        row.addView(circle(R.drawable.hi_check, MINT, EVERGREEN, 34) { finish() },
            LinearLayout.LayoutParams(dp(34), dp(34)).apply { marginStart = dp(10) })
    }

    private fun workingRow(row: LinearLayout) {
        val mode = Store.styleFor(this, lastPackage)
        val text = if (Writer.usesAI(mode)) "Writing in ${Writer.shortTitle(mode)}" else "Writing"
        val l = label(text, Color.WHITE, 14f, bold = true)
        workingLabel = l
        row.addView(l, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6) })
        val dots = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf(100, 170, 255).forEach { a ->
            dots.addView(View(this).apply { background = rounded(Color.argb(a, 110, 231, 160), 9) },
                LinearLayout.LayoutParams(dp(6), dp(6)).apply { marginEnd = dp(5) })
        }
        row.addView(dots, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(10) })
    }

    private fun doneRow(row: LinearLayout) {
        row.addView(circle(R.drawable.hi_check, GREEN, Color.WHITE, 28) {})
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
    private val tucked get() = state == State.IDLE && micStyle == "strip" && Store.tucked(this, lastPackage)
    /** The small mic at the end of the keyboard's top row: tucked away, or making room for the keyboard's suggestions. */
    private val atRowEnd get() = tucked || (state == State.IDLE && micStyle == "strip" && suggesting)

    private fun setTucked(on: Boolean) {
        Store.setTucked(this, lastPackage, on)
        SaydLog.add("strip: ${if (on) "tucked away" else "brought back"} in $lastPackage")
        render()
        place()
    }

    /**
     * The mic at the end of the keyboard's top row. Tucked: tap brings the strip back, press and hold talks.
     * Making room for suggestions: tap talks straight away (the strip comes back when the suggestions go).
     */
    private fun tab(): View = FrameLayout(this).apply {
        setBackgroundColor(Color.TRANSPARENT)
        val isTucked = tucked
        val pill = ImageView(this@BubbleService).apply {
            setImageResource(R.drawable.hi_mic)
            setColorFilter(Color.WHITE)
            val pad = dp(8)
            setPadding(pad, pad, pad, pad)
            background = rounded(EVERGREEN, 999)
            if (isTucked) {
                setOnClickListener { setTucked(false) }
                setOnLongClickListener { begin(); true }
                contentDescription = "Show Sayd"
            } else {
                setOnClickListener { begin() }
                contentDescription = "Talk to Sayd"
            }
        }
        addView(pill, FrameLayout.LayoutParams(dp(36), dp(36), Gravity.CENTER))
    }

    /**
     * The small mic for the corner, field and bubble styles. Tap talks. Press and hold opens the full strip with
     * the styles. The corner mic slides along the keyboard's top edge, the bubble goes anywhere and sticks to an edge.
     */
    @SuppressLint("ClickableViewAccessibility")
    private fun compactMic(): View {
        val icon = ImageView(this).apply {
            setImageResource(R.drawable.hi_mic)
            setColorFilter(Color.WHITE)
            if (bubbleStyle) setPadding(dp(6), dp(12), dp(6), dp(12)) else {
                val pad = dp(if (micStyle == "field") 11 else 14)
                setPadding(pad, pad, pad, pad)
            }
            background = if (bubbleStyle) edgeTab(EVERGREEN) else rounded(EVERGREEN, 999)
        }
        // The edge tab looks small, 26 by 40 dp against the edge (Yves, 13 Nov 2026: the first one was too big), but
        // takes taps anywhere in the 48 by 52 dp around it, so a thumb finds it without aiming.
        val v: View = if (bubbleStyle) FrameLayout(this).apply {
            val right = Store.bubbleSpot(this@BubbleService).first
            addView(icon, FrameLayout.LayoutParams(dp(26), dp(40), Gravity.CENTER_VERTICAL or (if (right) Gravity.END else Gravity.START)))
            // The tab sits where Android's Back gesture starts (a sideways swipe from the edge). Its own small area is
            // left out of that gesture, so dragging the tab moves the tab instead of going back (14 Nov 2026).
            addOnLayoutChangeListener { view, l, t, r, b, _, _, _, _ ->
                view.systemGestureExclusionRects = listOf(android.graphics.Rect(0, 0, r - l, b - t))
            }
        } else icon
        // The edge tab shows the styles in its panel while you talk, so holding it does nothing extra.
        v.contentDescription = if (bubbleStyle) "Talk to Sayd" else "Talk to Sayd. Press and hold for styles"
        // TalkBack: double tap talks, and the long-press action opens the styles.
        v.setOnClickListener { begin() }
        if (!bubbleStyle) v.setOnLongClickListener { peek = true; render(); place(); true }
        if (micStyle == "field") return v
        var downX = 0f; var downY = 0f; var startX = 0; var startY = 0; var moved = false; var held = false
        val hold = Runnable { if (!moved && !bubbleStyle) { held = true; peek = true; render(); place() } }
        v.setOnTouchListener { _, e ->
            val p = params ?: return@setOnTouchListener true
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { downX = e.rawX; downY = e.rawY; startX = p.x; startY = p.y; moved = false; held = false; main.postDelayed(hold, 450) }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX; val dy = e.rawY - downY
                    if (abs(dx) > dp(8) || abs(dy) > dp(8)) { moved = true; main.removeCallbacks(hold) }
                    if (moved) {
                        if (bubbleStyle) p.y = startY + dy.toInt() else p.x = startX + dx.toInt()
                        try { view?.let { wm.updateViewLayout(it, p) } } catch (_: Exception) {}
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    main.removeCallbacks(hold)
                    val kb = keyboardBounds()
                    if (moved && bubbleStyle) {
                        // Up and down its edge. A drag across the middle of the screen moves it to the other edge.
                        moved = false // the cancel that can follow an up doesn't count as a second drag
                        val screenW = resources.displayMetrics.widthPixels
                        // Across to the other side once the finger has travelled a third of the screen.
                        val travel = e.rawX - downX
                        val wasRight = Store.bubbleSpot(this).first
                        val right = if (wasRight) travel > -screenW / 3f else travel > screenW / 3f
                        SaydLog.add("strip: drag ended at x %.0f, travelled %.0f".format(e.rawX, travel))
                        Store.setBubbleSpot(this, right, p.y / resources.displayMetrics.heightPixels.toFloat())
                        SaydLog.add("strip: bubble mic moved to the ${if (right) "right" else "left"}, %.2f down".format(p.y / resources.displayMetrics.heightPixels.toFloat()))
                        // Rebuilt on the next frame, never inside its own touch: removing the view while it handles
                        // the touch crashed Sayd (14 Nov 2026, NullPointerException in FrameLayout.onMeasure).
                        main.post { if (state == State.IDLE && bubbleStyle) { render(); place() } }
                    } else if (moved && kb != null) {
                        run {
                            val gap = dp(8)
                            Store.setCornerSpot(this, ((p.x - kb.left - gap).toFloat() / (kb.width() - p.width - gap * 2)).coerceIn(0f, 1f))
                        }
                        SaydLog.add("strip: $micStyle mic moved")
                        place()
                    } else if (!moved && !held && e.action == MotionEvent.ACTION_UP) begin()
                }
            }
            true
        }
        return v
    }

    /** The edge dot, for when no on-screen keyboard is showing. */
    @SuppressLint("ClickableViewAccessibility")
    private fun dot(): View {
        val color = when (state) { State.RECORDING -> GREEN; State.WORKING -> GREY; else -> EVERGREEN }
        val icon = when (state) { State.RECORDING -> R.drawable.hi_check; else -> R.drawable.hi_mic }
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
        val from = state
        state = s
        if (s == State.IDLE) peek = false
        // The edge tab's panel grows out of the tab when talking starts (not on a re-render, such as a style tap).
        openFromTab = bubbleStyle && s == State.RECORDING && from != State.RECORDING
        if (openFromTab) holdTabFor(110)
        render()
        place()
        if (s == State.RECORDING) startWave() else stopWave()
    }

    /** True for the one render where the talking panel should grow out of the edge tab. */
    private var openFromTab = false
    private var wave: android.animation.ValueAnimator? = null

    /**
     * The word blocks pulse one after another while you speak, as on the design canvas: each 0.9 s, 0.12 s after
     * the one before, opacity 0.35 to 1 and height 0.7 to 1.15. Only your voice moves them (Yves, 13 Nov 2026):
     * in silence or room noise they rest, dim and flat. They rise quickly when you start and settle gently when you
     * stop. Off when the phone's "Remove animations" is on (Android stops animators then).
     */
    private fun startWave() {
        stopWave()
        var amp = 0f
        wave = android.animation.ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 900
            repeatCount = android.animation.ValueAnimator.INFINITE
            interpolator = android.view.animation.LinearInterpolator()
            addUpdateListener {
                val now = System.currentTimeMillis()
                // Loudness like the Mac's wave (-50 dB is 0, -10 dB is 1). Below about -40 dB is room noise, not speech.
                val target = (((recorder?.voice ?: 0f) - 0.25f) / 0.45f).coerceIn(0f, 1f)
                amp += (target - amp) * (if (target > amp) 0.35f else 0.08f)
                blocks.forEachIndexed { i, b ->
                    val phase = ((now - i * 120L).mod(900L)) / 900f
                    val pulse = (0.5f - 0.5f * kotlin.math.cos(phase * 2f * Math.PI.toFloat())) * amp
                    b.alpha = 0.35f + 0.65f * pulse
                    b.scaleY = 0.7f + 0.45f * pulse
                }
            }
            start()
        }
    }

    private fun stopWave() {
        wave?.cancel()
        wave = null
    }

    /**
     * A copy of the edge tab in its own window, left in place for a moment while the real window grows into the
     * panel. Android resizes a window a frame before the new content is drawn, which showed one empty frame where the
     * tab had been. Not touchable, and gone after [ms].
     */
    private fun holdTabFor(ms: Long) {
        val old = params ?: return
        if (view == null) return
        val gp = WindowManager.LayoutParams().apply {
            copyFrom(old)
            flags = flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        }
        val right = Store.bubbleSpot(this).first
        val ghost = FrameLayout(this).apply {
            addView(ImageView(this@BubbleService).apply {
                setImageResource(R.drawable.hi_mic)
                setColorFilter(Color.WHITE)
                setPadding(dp(6), dp(12), dp(6), dp(12))
                background = edgeTab(EVERGREEN)
            }, FrameLayout.LayoutParams(dp(26), dp(40), Gravity.CENTER_VERTICAL or (if (right) Gravity.END else Gravity.START)))
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        }
        try {
            wm.addView(ghost, gp)
            main.postDelayed({ try { wm.removeView(ghost) } catch (_: Exception) {} }, ms)
        } catch (_: Exception) {
        }
    }

    /**
     * The tab opens into the talking panel: the panel's first frame is the tab itself (same green, same size, same
     * place at the edge), then it stretches to its full size in 0.3 s while its buttons fade in. No blank frame between
     * the tab going and the panel coming (seen frame by frame, 13 Nov 2026). Snaps when animations are off.
     */
    private fun morphFromTab(card: View) {
        val right = Store.bubbleSpot(this).first
        val w = (resources.displayMetrics.widthPixels - dp(16)).toFloat()
        val h = dp(104).toFloat()
        card.pivotX = if (right) w else 0f
        card.pivotY = h - dp(26)
        card.scaleX = dp(26) / w
        card.scaleY = dp(40) / h
        val kids = (card as? ViewGroup)?.let { g -> (0 until g.childCount).map { g.getChildAt(it) } } ?: emptyList()
        kids.forEach { it.alpha = 0f }
        card.animate().scaleX(1f).scaleY(1f).setDuration(300)
            .setInterpolator(android.view.animation.DecelerateInterpolator(2f)).start()
        kids.forEach { it.animate().alpha(1f).setStartDelay(120).setDuration(180).start() }
    }

    /** Grows a view out of the edge tab's side (or eases a pill in). Snaps when animations are off. */
    private fun growFromTab(v: View, from: Float, ms: Long) {
        val right = Store.bubbleSpot(this).first
        v.alpha = 0f
        v.scaleX = from
        v.scaleY = if (from < 0.5f) 0.5f else from
        v.post {
            v.pivotX = if (right) v.width.toFloat() else 0f
            v.pivotY = v.height.toFloat()
            v.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(ms)
                .setInterpolator(android.view.animation.DecelerateInterpolator(2.2f)).start()
        }
    }

    private fun begin() {
        if (Store.token(this) == null) { toast("Open Sayd and sign in first."); return }
        if (Updates.required) { toast("Open Sayd and update it to keep dictating."); return }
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
            // Straight into a file on the phone (Recordings), so nothing said is lost if anything goes wrong later.
            val sink = try {
                Recordings.begin(this, lastPackage, Store.styleFor(this, lastPackage))
            } catch (e: Exception) {
                SaydLog.add("mic: couldn't make the recording file: ${e.javaClass.simpleName}")
                stopService(Intent(this, MicService::class.java))
                toast("Sayd couldn't save a recording. Your phone may be full.")
                return@postDelayed
            }
            val r = Recorder(sink)
            if (!r.start()) {
                sink.close()
                Recordings.discard(this, sink.id)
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
        val s = ((System.currentTimeMillis() - startedAt) / 1000).toInt()
        timer?.text = "%d:%02d".format(s / 60, s % 60)
        main.postDelayed({ tick() }, 80)
    }

    private fun cancel() {
        val r = recorder ?: return
        recorder = null
        r.stop()
        Recordings.discard(this, r.sink.id)
        lowerOtherSounds(false)
        stopService(Intent(this, MicService::class.java))
        SaydLog.add("tap: cancelled")
        moveTo(State.IDLE)
    }

    private fun finish() {
        val r = recorder ?: return
        recorder = null
        val seconds = r.seconds()
        r.stop()
        val rec = r.sink.id
        val audio = r.sink.file
        lowerOtherSounds(false)
        stopService(Intent(this, MicService::class.java))
        SaydLog.add("tap: stop, %.1f s recorded".format(seconds))
        if (seconds < 0.4f) { Recordings.discard(this, rec); moveTo(State.IDLE); return }
        // Whisper invents words for silence ("Thank you."), so silent recordings never go to the server.
        if (!r.heardSound) {
            Recordings.discard(this, rec)
            SaydLog.add("tap: nothing heard, not sent")
            toast("Sayd didn't hear anything. Check the microphone.")
            moveTo(State.IDLE)
            return
        }
        val app = lastPackage
        Recordings.working(this, rec, seconds.toDouble())
        val token = Store.token(this)
        if (token == null) {
            Recordings.fail(this, rec, "Signed out")
            toast("Open Sayd and sign in. Your recording is kept in Sayd's History.")
            return moveTo(State.IDLE)
        }
        moveTo(State.WORKING)
        worker.execute {
            try {
                val result = Dictation.run(this, token, audio, app) { n, of ->
                    main.post { workingLabel?.text = "Writing $n of $of" }
                }
                val ins = Inserter(this)
                val how = ins.insert(result.text)
                val time = System.currentTimeMillis()
                Store.add(this, Store.Entry(time, app, result.mode, result.raw, result.text, how.label, result.engine, seconds.toDouble()))
                Recordings.done(this, rec, time)
                SaydLog.add("done: ${Writer.shortTitle(result.mode)}, ${how.label}")
                val words = result.text.split(Regex("""\s+""")).count { it.isNotEmpty() }
                // T2 (build 22): about 1 in 10 pastes, ask "Did this come out right?" once the Undo pill has gone.
                val askThumbs = how != Inserter.How.CLIPBOARD && Feedback.thumbsNow(this)
                main.post {
                    inserter = ins
                    doneText = if (how == Inserter.How.CLIPBOARD) "Copied. Long-press and Paste"
                    else "${Writer.shortTitle(result.mode)} · $words ${if (words == 1) "word" else "words"}"
                    result.note?.let { toast(it) }
                    showDone()
                    if (askThumbs) main.postDelayed({ showThumbs(result.mode, app) }, 4300)
                }
            } catch (e: Dictation.NothingHeard) {
                // A short one with no words is dropped. A long one is kept: the recording may still matter to them.
                if (seconds < 30f) Recordings.discard(this, rec) else Recordings.fail(this, rec, "No words came back")
                main.post { toast(e.message ?: ""); moveTo(State.IDLE) }
            } catch (e: Throwable) {
                // Whatever went wrong, the recording stays on the phone (3 Dec 2026: a "too long" answer used to throw
                // it away). No internet, or Sayd's side, or the server's own reason: say which, and where it is.
                SaydLog.add(if (e is ApiError) "server: ${e.status} ${e.code}" else "server: failed ${e.javaClass.simpleName}: ${e.message}")
                if (e is ApiError && e.code == "signed_out") Store.setToken(this, null, null)
                val p = Problems.describe(this, e)
                Recordings.fail(this, rec, when (p.kind) {
                    Problems.Kind.Offline -> "No internet"
                    Problems.Kind.Ours -> "Sayd's side"
                    Problems.Kind.Refused -> p.short.take(80)
                })
                if (p.kind == Problems.Kind.Ours) Problems.report(this, e, "strip")
                val text = "${p.short} Your recording is kept in Sayd."
                main.post { toast(text); moveTo(State.IDLE) }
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

    // MARK: Thumbs after a paste (T2, approved by Yves 20 Nov 2026)

    private var thumbs: View? = null
    private val thumbsGone = Runnable { hideThumbs() }

    /**
     * Sayd's own small bar above the keyboard in the app the words went into: "Did this come out right?" with thumbs
     * up and down, and a thin line that runs out over 6 seconds, then it goes by itself. Thumbs up is counted. Thumbs
     * down opens Sayd on the feedback sheet with the dictation's style and app, never its text.
     */
    private fun showThumbs(mode: String, app: String?) {
        if (state != State.IDLE || recorder != null) return
        val kb = keyboardBounds() ?: return
        hideThumbs()
        val bar = FrameLayout(this).apply { background = rounded(INK, 18) }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(8), dp(8), dp(10))
        }
        row.addView(label("Did this come out right?", SURFACE, 14f, bold = true),
            LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        fun thumb(icon: Int, what: String, onTap: () -> Unit) = circle(icon, Color.argb(64, 127, 127, 127), SURFACE, 40, onTap).apply {
            contentDescription = what
            (layoutParams as LinearLayout.LayoutParams).marginStart = dp(8)
        }
        row.addView(thumb(R.drawable.hi_thumb_up, "Yes, it came out right") {
            hideThumbs()
            Feedback.send(this, Feedback.Source.Thumbs, "up", style = mode, app = app)
            toast("Thanks")
        })
        row.addView(thumb(R.drawable.hi_thumb_down, "No, tell Sayd what went wrong") {
            hideThumbs()
            startActivity(Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("thumbsDown", true).putExtra("style", mode).putExtra("app", app))
        })
        bar.addView(row, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        // The 6-second line along the bottom edge.
        val line = View(this).apply { background = rounded(MINT, 2); pivotX = 0f }
        bar.addView(line, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.BOTTOM).apply {
            leftMargin = dp(16); rightMargin = dp(16); bottomMargin = dp(5)
        })
        val width = resources.displayMetrics.widthPixels - dp(28)
        val p = WindowManager.LayoutParams(
            width, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(14)
            y = kb.top - dp(64) - dp(10)
        }
        try {
            wm.addView(bar, p)
            thumbs = bar
            bar.alpha = 0f
            bar.translationY = dp(12).toFloat()
            bar.animate().alpha(1f).translationY(0f).setDuration(260).start()
            line.animate().scaleX(0f).setDuration(6000).setInterpolator(android.view.animation.LinearInterpolator()).start()
            main.postDelayed(thumbsGone, 6000)
            SaydLog.add("thumbs: asked in $app")
        } catch (e: Exception) {
            SaydLog.add("thumbs: couldn't show (${e.message})")
        }
    }

    private fun hideThumbs() {
        main.removeCallbacks(thumbsGone)
        val v = thumbs ?: return
        thumbs = null
        try { wm.removeView(v) } catch (_: Exception) {}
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

    /** The bubble's shape: round on the side facing the screen, flat against the edge it's docked to. */
    private fun edgeTab(color: Int) = GradientDrawable().apply {
        setColor(color)
        val r = dp(14).toFloat()
        val right = Store.bubbleSpot(this@BubbleService).first
        cornerRadii = if (right) floatArrayOf(r, r, 0f, 0f, 0f, 0f, r, r) else floatArrayOf(0f, 0f, r, r, r, r, 0f, 0f)
    }

    private fun rounded(color: Int, radiusDp: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radiusDp).toFloat()
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()

    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    // The desktop's Palette (Sayd/Theme.swift), light and dark, so the strip matches the app and a dark keyboard.
    private val night get() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    private val EVERGREEN get() = if (night) Color.parseColor("#14532D") else Color.parseColor("#0F3D25")
    private val GREEN get() = if (night) Color.parseColor("#4ADE80") else Color.parseColor("#14804A")
    private val MINT get() = Color.parseColor("#4ADE80")
    private val SURFACE get() = if (night) Color.parseColor("#101913") else Color.WHITE
    private val ACCENT_SOFT get() = if (night) Color.parseColor("#13301F") else Color.parseColor("#DDF3E5")
    private val ACCENT_TEXT get() = if (night) Color.parseColor("#6EE7A0") else Color.parseColor("#126B3E")
    private val INK get() = if (night) Color.parseColor("#EEF6F0") else Color.parseColor("#0F1A14")
    private val INK_SOFT get() = if (night) Color.parseColor("#9DB1A4") else Color.parseColor("#4F5F56")
    private val SUNKEN get() = if (night) Color.parseColor("#16231A") else Color.parseColor("#EDF3EE")
    private val LINE get() = if (night) Color.parseColor("#223127") else Color.parseColor("#DFE8E1")
    private val GREY get() = Color.parseColor("#7F9A8B")

    companion object {
        private var dotX: Int? = null
        private var dotY: Int? = null
    }
}
