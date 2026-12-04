package com.yveskwameh.sayd.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.R
import kotlinx.coroutines.delay
import kotlin.math.hypot

/**
 * The talk screen (C's flood): Evergreen grows out of the mic as a circle and fills the screen.
 * Closing shrinks it back into the Home mic. Only a clip changes while it moves, so nothing re-lays out.
 */
@Composable
fun Flood(
    state: SaydState,
    wave: (Int) -> FloatArray,
    onCancel: () -> Unit,
    onDone: () -> Unit,
    onRestyle: (String) -> Unit,
    onCopyClose: () -> Unit,
    onAgain: () -> Unit,
    onTellUs: () -> Unit = {},
) {
    val open = state.talk != Talk.Closed
    val radius = remember { Animatable(0f) }
    val origin = remember { Animatable(Offset.Zero, Offset.VectorConverter) }
    var visible by remember { mutableStateOf(false) }
    val openSpec = smooth<Float>(600)
    val closeSpec = smooth<Float>(520)
    val inSpec = smooth<Float>(260)
    val outSpec = smooth<Float>(160)

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val maxR = with(LocalDensity.current) { hypot(maxWidth.toPx(), maxHeight.toPx()) } * 1.05f
        LaunchedEffect(open) {
            if (open) {
                origin.snapTo(if (state.firstTalk) state.bigMicCenter else state.micCenter)
                visible = true
                radius.animateTo(maxR, openSpec)
            } else if (visible) {
                // Closing always goes into the Home mic, even after the first dictation started in the middle.
                origin.snapTo(state.micCenter)
                radius.animateTo(0f, closeSpec)
                visible = false
            }
        }
        if (!visible) return@BoxWithConstraints
        Box(
            Modifier
                .fillMaxSize()
                .drawWithContent {
                    val p = Path().apply { addOval(Rect(origin.value, radius.value)) }
                    clipPath(p) { this@drawWithContent.drawContent() }
                }
                .background(C.hero)
                .brandPattern(R.drawable.pattern_rings, 470.dp, 0.9f)
                // Swallow touches so nothing underneath reacts while the flood is up.
                .pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent() } },
        ) {
            val talk = state.talk
            AnimatedContent(
                targetState = talk,
                contentKey = { it::class },
                transitionSpec = { fadeIn(inSpec) togetherWith fadeOut(outSpec) },
                label = "talk",
                modifier = Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 24.dp, vertical = 20.dp),
            ) { t ->
                when (t) {
                    Talk.Closed -> Box(Modifier.fillMaxSize())
                    Talk.Listening -> Listening(state, wave, onCancel, onDone)
                    is Talk.Writing -> Writing(t.mode)
                    is Talk.Result -> Result(state, t, onRestyle, onCopyClose, onAgain)
                    is Talk.Problem -> Problem(t.message, t.ours, t.note, onCancel, onAgain, onTellUs)
                }
            }
        }
    }
}

@Composable
private fun Listening(state: SaydState, wave: (Int) -> FloatArray, onCancel: () -> Unit, onDone: () -> Unit) {
    var seconds by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { while (true) { delay(1000); seconds++ } }

    // The words at the top scroll if the screen is short (a phone on its side), so the wave, the styles and
    // Cancel and Done always stay on screen.
    BoxWithConstraints(Modifier.fillMaxSize()) {
    val short = maxHeight < 520.dp
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Label(if (state.firstTalk) "Listening · your first one" else "Listening", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, C.heroAccent)
            Txt(
                "Talk like you would to a friend. Tap the tick when you're done.", Modifier.padding(top = if (short) 8.dp else 16.dp),
                textStyle(if (short) 22.sp else 30.sp, C.onHero, serif = true, lineHeight = if (short) 28.sp else 38.sp),
            )
        }
        VoiceWave(wave, C.heroAccent, Modifier.fillMaxWidth().height(if (short) 48.dp else 96.dp))
        Txt(com.yveskwameh.sayd.Recordings.length(seconds.toDouble()), Modifier.padding(top = if (short) 4.dp else 10.dp), textStyle(13.sp, C.onHeroMuted))
        Spacer(Modifier.height(if (short) 8.dp else 24.dp))
        if (!short) Label("Write it in", Modifier.padding(start = 4.dp, bottom = 8.dp), C.onHeroMuted)
        StylePill(state.mode, dark = true) { state.pickMode(it) }
        Row(Modifier.fillMaxWidth().padding(top = if (short) 10.dp else 22.dp), verticalAlignment = Alignment.CenterVertically) {
            // A brighter ring so Cancel is easy to find on the pattern (18 Nov 2026 review).
            RoundButton(R.drawable.hi_cancel, "Cancel", Color(0x40FFFFFF), C.onHero, onCancel)
            Spacer(Modifier.weight(1f))
            RoundButton(R.drawable.hi_tick, "Done", C.heroAccent, C.onHeroAccent, onDone)
        }
    }
    }
}

@Composable
private fun Writing(mode: String) {
    val t = rememberInfiniteTransition(label = "dots")
    Row(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
        Txt("Writing in ${pillTitle(mode)}", style = textStyle(16.sp, C.onHero, FontWeight.Medium))
        Spacer(Modifier.width(10.dp))
        repeat(3) { i ->
            val a by t.animateFloat(0.3f, 1f, infiniteRepeatable(tween(500, delayMillis = i * 150), RepeatMode.Reverse), label = "d$i")
            Box(Modifier.padding(end = 4.dp).size(6.dp).graphicsLayer { alpha = a }.clip(CircleShape).background(C.heroAccent))
        }
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun Result(state: SaydState, r: Talk.Result, onRestyle: (String) -> Unit, onCopyClose: () -> Unit, onAgain: () -> Unit) {
    val words = remember(r.text) { r.text.split(' ') }
    // Words appear one after another (alpha only, the text is laid out once).
    val shown = remember(r.text) { Animatable(0f) }
    val reduce = LocalReduceMotion.current
    LaunchedEffect(r.text) { if (reduce) shown.snapTo(words.size.toFloat()) else shown.animateTo(words.size.toFloat(), tween<Float>((words.size * 45).coerceAtMost(1100))) }
    val wordCount = words.count { it.any(Char::isLetterOrDigit) }
    val label = "${pillTitle(r.mode)} · $wordCount ${if (wordCount == 1) "word" else "words"}"
    val text: @Composable (Modifier) -> Unit = { m ->
        Box(m.verticalScroll(rememberScrollState())) {
            androidx.compose.foundation.layout.FlowRow(Modifier.semantics(mergeDescendants = true) { contentDescription = r.text }) {
                words.forEachIndexed { i, w ->
                    val lines = w.split('\n')
                    lines.forEachIndexed { li, part ->
                        if (li > 0) Spacer(Modifier.fillMaxWidth())
                        Txt(
                            "$part ",
                            Modifier.graphicsLayer { alpha = (shown.value - i).coerceIn(0f, 1f); translationY = (1f - (shown.value - i).coerceIn(0f, 1f)) * 8.dp.toPx() },
                            textStyle(32.sp, C.onHero, serif = true, lineHeight = 40.sp),
                        )
                    }
                }
            }
        }
    }
    val controls: @Composable () -> Unit = {
        if (r.note != null) Txt(r.note, Modifier.padding(bottom = 12.dp), textStyle(13.sp, C.onHeroMuted, lineHeight = 19.sp))
        Label("Try another style", Modifier.padding(start = 4.dp, bottom = 8.dp), C.onHeroMuted)
        StylePill(r.mode, dark = true) { if (it != r.mode) onRestyle(it) }
        Row(Modifier.fillMaxWidth().padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PrimaryButton("Copy and close", Modifier.weight(1f), R.drawable.hi_copy, C.heroAccent, C.onHeroAccent, onCopyClose)
            PrimaryButton("Again", icon = R.drawable.hi_undo, fill = Color(0x1FFFFFFF), onClick = onAgain)
        }
    }
    if (LocalLandscape.current) {
        // On its side: the words on the left, and the styles and buttons on the right, under the right thumb.
        Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
            Column(Modifier.weight(1.15f).fillMaxHeight()) {
                Label(label, color = C.heroAccent)
                text(Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp))
            }
            Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.Bottom) { controls() }
        }
    } else {
        Column(Modifier.fillMaxSize()) {
            Label(label, color = C.heroAccent)
            text(Modifier.weight(1f).fillMaxWidth().padding(top = 16.dp))
            controls()
        }
    }
}

@Composable
private fun Problem(message: String, ours: Boolean, note: String?, onClose: () -> Unit, onAgain: () -> Unit, onTellUs: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Hi(R.drawable.hi_alert, C.heroAccent, 28.dp)
        Txt(message, Modifier.padding(top = 14.dp).semantics { liveRegion = LiveRegionMode.Polite }, textStyle(26.sp, C.onHero, serif = true, lineHeight = 34.sp))
        note?.let { Txt(it, Modifier.padding(top = 8.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 21.sp)) }
        // Build 22: when it's on Sayd's side, one tap to send a report with the details. No internet needs no report.
        if (ours) TextLink("Send a report", Modifier.padding(top = 10.dp), C.heroAccent, R.drawable.hi_message, onTellUs)
        else TextLink("Tell us what went wrong", Modifier.padding(top = 10.dp), C.heroAccent, R.drawable.hi_message, onTellUs)
        Spacer(Modifier.weight(1f))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PrimaryButton("Try again", Modifier.weight(1f), R.drawable.hi_mic, C.heroAccent, C.onHeroAccent, onAgain)
            PrimaryButton("Close", fill = Color(0x1FFFFFFF), onClick = onClose)
        }
    }
}

@Composable
private fun RoundButton(icon: Int, label: String, fill: Color, ink: Color, onClick: () -> Unit) {
    Box(
        Modifier.size(64.dp).clip(CircleShape).background(fill).semantics { contentDescription = label }.tap(scale = 0.9f, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Hi(icon, ink, 26.dp) }
}

/**
 * The voice wave, like the Mac's pill: the newest loudness enters on the right and the bars scroll left,
 * 25 readings a second. Drawn on a Canvas from a small array, so a frame costs one draw call, no layout.
 */
@Composable
fun VoiceWave(wave: (Int) -> FloatArray, color: Color, modifier: Modifier = Modifier, bars: Int = 36) {
    val shown = remember { FloatArray(bars) }
    var frame by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) {
        while (true) withFrameNanos {
            val target = wave(bars)
            for (i in 0 until bars) shown[i] += (target[i] - shown[i]) * 0.35f
            frame++
        }
    }
    androidx.compose.foundation.Canvas(modifier.semantics { contentDescription = "Your voice" }) {
        frame // redraw every frame
        val gap = 4.dp.toPx()
        val w = ((size.width - gap * (bars - 1)) / bars).coerceAtMost(6.dp.toPx())
        val total = w * bars + gap * (bars - 1)
        var x = (size.width - total) / 2f
        val minH = 6.dp.toPx()
        for (i in 0 until bars) {
            val h = minH + (size.height - minH) * shown[i]
            drawRoundRect(
                color = color.copy(alpha = 0.45f + 0.55f * (i + 1f) / bars),
                topLeft = androidx.compose.ui.geometry.Offset(x, (size.height - h) / 2f),
                size = androidx.compose.ui.geometry.Size(w, h),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(w / 2f),
            )
            x += w + gap
        }
    }
}
