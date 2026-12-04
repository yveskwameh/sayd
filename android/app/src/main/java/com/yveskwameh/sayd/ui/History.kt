package com.yveskwameh.sayd.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.layout.layout
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.Store
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * History grows out of the tape window (A): the clip goes from the window's rounded rectangle to the whole screen.
 * `progress` 0 is the window, 1 is full screen. Only the clip and alpha change, so the list is laid out once.
 */
@Composable
fun HistoryLayer(
    state: SaydState,
    progress: () -> Float,
    expanded: Long,
    fromHome: Boolean = true,
    modifier: Modifier = Modifier,
    /** False while History is closed: it stays built, off screen, so opening it never has to build the rows first. */
    visible: Boolean = true,
    /** Goes up by one on every opening. */
    openCount: Int = 0,
    onToggle: (Long) -> Unit,
    onRetry: (Long) -> Unit,
    onDeleteFailed: (Long) -> Unit,
    onDelete: (Long) -> Unit = {},
) {
    // Search, like the desktop's: what you said, what Sayd wrote, or the app's name.
    var query by remember { mutableStateOf("") }
    val shown = remember(state.history, query) {
        if (query.isBlank()) state.history else state.history.filter { e ->
            e.text.contains(query, true) || e.raw.contains(query, true) || state.appName(e.app).contains(query, true)
        }
    }
    // Each row's day ("Today", "Yesterday", "Monday 9 November"), worked out once per change, not per frame.
    val days = remember(shown) { dayLabels(shown) }
    val density = LocalDensity.current
    val corner = with(density) { 28.dp.toPx() }
    // One path, reused every frame (no allocation while it animates).
    val path = remember { Path() }
    Box(
        modifier
            .fillMaxSize()
            // Closed: placed off screen, so it takes no touches and draws nothing, but its rows stay built.
            .layout { m, c ->
                val p = m.measure(c)
                layout(p.width, p.height) { p.place(if (visible) 0 else p.width * 3, 0) }
            }
            // And TalkBack doesn't find it while it's closed.
            .then(if (visible) Modifier else Modifier.clearAndSetSemantics { })
            .drawWithContent {
                val p = progress()
                if (p <= 0f) return@drawWithContent
                // From Home it grows out of the history card. From another tab, out of the History button in the dock.
                val dock = state.dockBounds
                val from = when {
                    fromHome && state.tapeBounds != Rect.Zero -> state.tapeBounds
                    // The dock lies flat in portrait and stands as a rail in landscape. History is its middle third either way.
                    dock != Rect.Zero && dock.height > dock.width -> Rect(dock.left, dock.top + dock.height / 3f, dock.right, dock.top + dock.height * 2f / 3f)
                    dock != Rect.Zero -> Rect(dock.left + dock.width / 3f, dock.top, dock.left + dock.width * 2f / 3f, dock.bottom)
                    else -> Rect(0f, size.height * 0.3f, size.width, size.height * 0.45f)
                }
                val r = lerp(from, Rect(0f, 0f, size.width, size.height), p)
                path.reset()
                path.addRoundRect(RoundRect(r, CornerRadius(corner * (1f - p))))
                clipPath(path) { this@drawWithContent.drawContent() }
            }
            .background(C.hero),
    ) {
        // The window's own blocks, fading out as it opens, so the change is seamless.
        Box(
            Modifier
                .offset { IntOffset(state.tapeBounds.left.roundToInt(), state.tapeBounds.top.roundToInt()) }
                .width(with(density) { state.tapeBounds.width.toDp() })
                .graphicsLayer { alpha = if (fromHome) (1f - progress() * 2f).coerceIn(0f, 1f) else 0f }
                .padding(horizontal = 20.dp, vertical = 18.dp),
        ) { TapePeek(state) }

        // Opens at the top. Only a Recent card (which opens one dictation) scrolls, to that row, once as History opens.
        // Opening a row inside History never scrolls (it used to jump the row up under the status bar).
        val list = rememberLazyListState(0, 0)
        val topGap = with(density) { (WindowInsets.statusBars.getTop(this) + 12.dp.roundToPx()) }
        // Every opening starts at the top with an empty search, set while it's closed so it never jumps on screen.
        LaunchedEffect(visible) { if (!visible) { query = ""; list.scrollToItem(0) } }
        val target by rememberUpdatedState(expanded)
        LaunchedEffect(openCount) {
            val openedWith = target
            if (openCount == 0 || openedWith == 0L) return@LaunchedEffect
            var index = 1 // the title item
            var lastDay = ""
            for (e in shown) {
                val day = days[e.time] ?: ""
                if (day != lastDay) { lastDay = day; index++ }
                if (e.time == openedWith) break
                index++
            }
            // Before the opening starts (it waits two frames), so it's already in place as it grows.
            list.scrollToItem(index, -topGap)
        }
        LazyColumn(
            Modifier.fillMaxSize().then(
                if (LocalLandscape.current) Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(androidx.compose.foundation.layout.WindowInsetsSides.Start)) else Modifier,
            ).graphicsLayer { alpha = ((progress() - 0.15f) / 0.55f).coerceIn(0f, 1f) },
            state = list,
            contentPadding = androidx.compose.foundation.layout.PaddingValues(
                start = if (LocalLandscape.current) RailWidth + 12.dp else 20.dp, end = 20.dp,
                bottom = if (LocalLandscape.current) 24.dp else 120.dp,
            ),
        ) {
            item {
                Column(Modifier.statusBarsPadding().padding(top = 24.dp)) {
                    Txt("Your history", Modifier.semantics { heading() }, textStyle(40.sp, C.onHero, serif = true))
                    Txt("Tap one to see what you said next to what Sayd wrote.", Modifier.padding(top = 6.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 21.sp))
                    // Every recording that didn't go through, kept until it's tried again or deleted (3 Dec 2026).
                    state.failed.forEach { f -> FailedCard(f, state, { onRetry(f.id) }, { onDeleteFailed(f.id) }) }
                    if (state.history.size > 3) SearchField(query) { query = it }
                    if (query.isNotBlank() && shown.isEmpty()) {
                        Txt("Nothing matches \u201c$query\u201d.", Modifier.padding(top = 20.dp), textStyle(15.sp, C.onHeroMuted))
                    }
                    if (state.history.isEmpty()) {
                        Txt("Nothing yet. Tap the mic and talk, or use Sayd's tab in any app.", Modifier.padding(top = 28.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 21.sp))
                    }
                }
            }
            var lastDay = ""
            shown.forEach { e ->
                val day = days[e.time] ?: ""
                if (day != lastDay) {
                    lastDay = day
                    item(key = "d$day") { Label(day, Modifier.padding(top = 24.dp, bottom = 4.dp), C.heroAccent) }
                }
                item(key = e.time) { HistoryRow(state, e, expanded == e.time, onDelete = { onDelete(e.time) }) { onToggle(e.time) } }
            }
        }
        // Rows scroll under the status bar, not through its icons.
        Box(
            Modifier.fillMaxWidth().windowInsetsTopHeight(WindowInsets.statusBars)
                .graphicsLayer { alpha = ((progress() - 0.15f) / 0.55f).coerceIn(0f, 1f) }.background(C.hero),
        )
    }
}

@Composable
private fun FailedCard(f: com.yveskwameh.sayd.Recordings.Rec, state: SaydState, onRetry: () -> Unit, onDelete: () -> Unit) {
    val trying = f.id in state.retrying
    Column(
        Modifier.padding(top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color(0x14FFFFFF))
            .padding(start = 16.dp, end = 12.dp, top = 14.dp, bottom = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_alert, C.heroAccent, 20.dp)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Txt("Didn't go through", style = textStyle(15.sp, C.onHero, FontWeight.SemiBold))
                // "Chrome, just now" rather than "Chrome at Now" when it happened in the last minute.
                val whenText = time(f.id).let { if (it == "Now") "just now" else "${dayWord(f.id)}at $it" }
                val why = f.reason.ifBlank { null }?.let { " $it." } ?: ""
                Txt("${state.appName(f.app)}, $whenText. ${com.yveskwameh.sayd.Recordings.length(f.secs)} long.$why",
                    style = textStyle(13.sp, C.onHeroMuted, lineHeight = 18.sp))
            }
            PrimaryButton(if (trying) "Trying" else "Try again", fill = C.heroAccent, ink = C.onHeroAccent, onClick = { if (!trying) onRetry() })
        }
        RecordingBar(state, f, Modifier.padding(top = 12.dp))
        Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Txt("Kept on this phone until you try it again or delete it.", Modifier.weight(1f), textStyle(12.5.sp, C.onHeroMuted, lineHeight = 17.sp))
            TextLink("Delete", color = C.onHeroMuted, icon = R.drawable.hi_trash) {
                state.confirm = ConfirmRequest(
                    R.drawable.hi_trash, "Delete this recording?",
                    "It didn't go through, so this is the only copy of what you said. Download it first if you want to keep it. Once it's deleted, you can't try it again.",
                    "Delete", onConfirm = onDelete,
                )
            }
        }
    }
}

/** "Yesterday " or "Monday 1 December " before the time, for anything not from today. */
private fun dayWord(t: Long): String {
    val today = Stats.dayStart(System.currentTimeMillis())
    val d = Stats.dayStart(t)
    return when (d) {
        today -> ""
        Stats.addDays(today, -1) -> "yesterday "
        else -> longDayFormat.format(Date(t)) + " "
    }
}

/**
 * A kept recording: play and pause, where it's up to (tap the line to jump), its length, and Download, which saves a
 * copy to Downloads › Sayd. One plays at a time; it stops when the row closes.
 */
@Composable
fun RecordingBar(state: SaydState, rec: com.yveskwameh.sayd.Recordings.Rec, modifier: Modifier = Modifier) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val file = rec.file ?: return
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var playing by remember(rec.id) { mutableStateOf(false) }
    var pos by remember(rec.id) { androidx.compose.runtime.mutableIntStateOf(0) }
    var dur by remember(rec.id) { androidx.compose.runtime.mutableIntStateOf((rec.secs * 1000).toInt()) }
    var saving by remember(rec.id) { mutableStateOf(false) }
    val player = remember(rec.id) { arrayOfNulls<android.media.MediaPlayer>(1) }
    androidx.compose.runtime.DisposableEffect(rec.id) {
        onDispose {
            player[0]?.let { try { it.release() } catch (_: Exception) {} }
            player[0] = null
            if (RecordingBarPlaying.id == rec.id) RecordingBarPlaying.id = 0L
        }
    }
    // Another recording started: this one stops.
    LaunchedEffect(RecordingBarPlaying.id) {
        if (RecordingBarPlaying.id != rec.id && playing) { player[0]?.pause(); playing = false }
    }
    LaunchedEffect(playing) {
        while (playing) {
            player[0]?.let { try { pos = it.currentPosition } catch (_: Exception) {} }
            kotlinx.coroutines.delay(200)
        }
    }
    fun ready(): android.media.MediaPlayer? = player[0] ?: try {
        android.media.MediaPlayer().apply {
            setDataSource(file.path)
            prepare()
            setOnCompletionListener { playing = false; pos = 0; it.seekTo(0) }
        }.also { player[0] = it; if (it.duration > 0) dur = it.duration }
    } catch (e: Exception) {
        com.yveskwameh.sayd.SaydLog.add("recordings: couldn't play ${rec.id} (${e.javaClass.simpleName})")
        state.toast = "Couldn't play this recording"
        null
    }
    fun toggle() {
        val p = ready() ?: return
        if (playing) { p.pause(); playing = false } else { RecordingBarPlaying.id = rec.id; p.start(); playing = true }
    }
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0x14FFFFFF)).padding(start = 6.dp, end = 4.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(40.dp).clip(CircleShape).background(C.heroAccent)
                .semantics { contentDescription = if (playing) "Pause the recording" else "Play the recording" }
                .tap(label = if (playing) "Pause" else "Play") { toggle() },
            contentAlignment = Alignment.Center,
        ) { Hi(if (playing) R.drawable.hi_pause else R.drawable.hi_play, C.onHeroAccent, 18.dp) }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            val frac = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
            Box(
                Modifier.fillMaxWidth().height(20.dp)
                    .androidxPointerTap { x, width ->
                        val p = ready() ?: return@androidxPointerTap
                        val to = ((x / width).coerceIn(0f, 1f) * dur).toInt()
                        p.seekTo(to)
                        pos = to
                    },
                contentAlignment = Alignment.CenterStart,
            ) {
                Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(Color(0x33FFFFFF)))
                Box(Modifier.fillMaxWidth(frac).height(4.dp).clip(CircleShape).background(C.heroAccent))
            }
            Txt(
                "${com.yveskwameh.sayd.Recordings.length(pos / 1000.0)} / ${com.yveskwameh.sayd.Recordings.length(dur / 1000.0)}",
                style = textStyle(12.sp, C.onHeroMuted),
            )
        }
        Box(
            Modifier.size(44.dp).clip(CircleShape)
                .semantics { contentDescription = "Download the recording" }
                .tap(label = "Download") {
                    if (saving) return@tap
                    saving = true
                    scope.launch {
                        val name = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { com.yveskwameh.sayd.Recordings.download(ctx, rec.id) }
                        saving = false
                        state.toast = if (name != null) "Saved to Downloads, in the Sayd folder" else "Couldn't save it. Check your phone's storage"
                    }
                },
            contentAlignment = Alignment.Center,
        ) { Hi(R.drawable.hi_download, C.onHero, 20.dp) }
    }
}

/** Which recording is playing, so starting one stops the other. */
object RecordingBarPlaying {
    var id by mutableStateOf(0L)
}

/** Taps on the line jump to that point: `x` from the left, of `width`. */
private fun Modifier.androidxPointerTap(onTap: (Float, Float) -> Unit): Modifier =
    this.pointerInput(Unit) { detectTapGestures { o -> onTap(o.x, size.width.toFloat()) } }

@Composable
private fun HistoryRow(state: SaydState, e: Store.Entry, open: Boolean, onDelete: () -> Unit, onToggle: () -> Unit) {
    val chev by animateFloatAsState(if (open) 180f else 0f, springy(0.7f, 400f), label = "c")
    Column(Modifier.fillMaxWidth()) {
        // The row shows the start of what Sayd wrote (18 Nov 2026 review: blocks alone couldn't be told apart).
        // Its text is merged into one TalkBack item: "WhatsApp, 10:40, Structure, This is me testing…".
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 64.dp)
                .semantics(mergeDescendants = true) { stateDescription = if (open) "Open" else "Closed" }
                .tap(label = if (open) "Close" else "Show what you said", scale = 0.99f, onClick = onToggle)
                .padding(vertical = 14.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Box(Modifier.padding(top = 5.dp).size(10.dp).clip(CircleShape).background(C.heroAccent))
            Column(Modifier.weight(1f).padding(start = 12.dp, end = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Txt(state.appName(e.app), style = textStyle(15.sp, C.onHero, FontWeight.SemiBold), maxLines = 1)
                    Txt("  \u00b7  ${time(e.time)}  \u00b7  ${pillTitle(e.mode)}", style = textStyle(12.5.sp, C.onHeroMuted), maxLines = 1)
                }
                AnimatedVisibility(!open, enter = expandVertically(smooth(300)) + fadeIn(smooth(250)), exit = shrinkVertically(smooth(250)) + fadeOut(smooth(150))) {
                    Txt(e.text, Modifier.padding(top = 4.dp), textStyle(15.sp, C.onHero, lineHeight = 21.sp), maxLines = 2)
                }
            }
            Hi(R.drawable.hi_arrow_down, C.onHeroMuted, 20.dp, Modifier.graphicsLayer { rotationZ = chev })
        }
        AnimatedVisibility(open, enter = expandVertically(smooth(380)) + fadeIn(smooth(300)), exit = shrinkVertically(smooth(300)) + fadeOut(smooth(200))) {
            Column(Modifier.padding(bottom = 18.dp)) {
                // The recording comes first, so a long dictation never pushes it out of reach (4 Dec 2026). Long text
                // is folded to a few lines with Show all, and the buttons stay close.
                state.recordings[e.time]?.let { rec ->
                    Txt("Your recording", style = textStyle(12.sp, C.onHeroMuted, FontWeight.SemiBold))
                    RecordingBar(state, rec, Modifier.padding(top = 6.dp, bottom = 14.dp))
                }
                Txt("You said", style = textStyle(12.sp, C.onHeroMuted, FontWeight.SemiBold))
                FoldText(e.raw, 3, textStyle(15.sp, C.onHeroMuted, lineHeight = 22.sp), Modifier.padding(top = 4.dp))
                Txt("Sayd wrote, in ${pillTitle(e.mode)}", Modifier.padding(top = 14.dp), textStyle(12.sp, C.heroAccent, FontWeight.SemiBold))
                FoldText(e.text, 8, textStyle(15.sp, C.onHero, lineHeight = 22.sp), Modifier.padding(top = 4.dp))
                Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    PrimaryButton("Copy", icon = R.drawable.hi_copy, fill = C.heroAccent, ink = C.onHeroAccent) {
                        state.copy(e.text)
                        state.toast = "Copied"
                    }
                    Spacer(Modifier.width(12.dp))
                    // Asks first (18 Nov 2026), so one stray tap never loses a dictation.
                    TextLink("Delete", color = C.onHeroMuted, icon = R.drawable.hi_trash) {
                        state.confirm = ConfirmRequest(
                            R.drawable.hi_trash, "Delete this dictation?",
                            "It's removed from History on this phone. This can't be undone.",
                            "Delete", onConfirm = onDelete,
                        )
                    }
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x1FFFFFFF)))
    }
}

/** The search box at the top of History, on the deep green. */
@Composable
private fun SearchField(query: String, onChange: (String) -> Unit) {
    Row(
        Modifier.padding(top = 18.dp).fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp)).background(Color(0x1AFFFFFF)).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Hi(R.drawable.hi_search, C.onHeroMuted, 18.dp)
        Box(Modifier.weight(1f).padding(start = 10.dp)) {
            if (query.isEmpty()) Txt("Search what you said", style = textStyle(15.sp, C.onHeroMuted))
            androidx.compose.foundation.text.BasicTextField(
                query, onChange, singleLine = true,
                textStyle = textStyle(15.sp, C.onHero),
                cursorBrush = androidx.compose.ui.graphics.SolidColor(C.heroAccent),
                modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Search History" },
            )
        }
        if (query.isNotEmpty()) {
            Box(Modifier.size(40.dp).clip(CircleShape).semantics { contentDescription = "Clear the search" }.tap(label = "Clear the search") { onChange("") }, contentAlignment = Alignment.Center) {
                Hi(R.drawable.hi_close, C.onHeroMuted, 18.dp)
            }
        }
    }
}

private fun dayLabels(list: List<Store.Entry>): Map<Long, String> {
    val today = Stats.dayStart(System.currentTimeMillis())
    val yesterday = Stats.addDays(today, -1)
    val out = HashMap<Long, String>(list.size * 2)
    for (e in list) {
        val d = Stats.dayStart(e.time)
        out[e.time] = when (d) {
            today -> "Today"
            yesterday -> "Yesterday"
            else -> longDayFormat.format(Date(e.time))
        }
    }
    return out
}



/**
 * Long text folded to `lines` lines, with "Show all" (and its word count) to open it and "Show less" to fold it again.
 * Short text shows in full with no link. Used in History so a long dictation doesn't bury the recording and buttons.
 */
@Composable
private fun FoldText(text: String, lines: Int, style: androidx.compose.ui.text.TextStyle, modifier: Modifier = Modifier) {
    var open by remember(text) { mutableStateOf(false) }
    var overflows by remember(text) { mutableStateOf(false) }
    Column(modifier.animateContentSize(smooth(300))) {
        androidx.compose.foundation.text.BasicText(
            text, style = style,
            maxLines = if (open) Int.MAX_VALUE else lines,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            onTextLayout = { if (!open) overflows = it.hasVisualOverflow },
        )
        if (overflows || open) {
            val words = text.split(Regex("""\s+""")).count { it.isNotEmpty() }
            TextLink(if (open) "Show less" else "Show all, %,d words".format(words), color = C.heroAccent) { open = !open }
        }
    }
}
