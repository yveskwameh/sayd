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
    level: () -> Float,
    onCancel: () -> Unit,
    onDone: () -> Unit,
    onRestyle: (String) -> Unit,
    onCopyClose: () -> Unit,
    onAgain: () -> Unit,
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
                    Talk.Listening -> Listening(state, level, onCancel, onDone)
                    is Talk.Writing -> Writing(t.mode)
                    is Talk.Result -> Result(state, t, onRestyle, onCopyClose, onAgain)
                    is Talk.Problem -> Problem(t.message, onCancel, onAgain)
                }
            }
        }
    }
}

@Composable
private fun Listening(state: SaydState, level: () -> Float, onCancel: () -> Unit, onDone: () -> Unit) {
    var seconds by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { while (true) { delay(1000); seconds++ } }
    // The mic level, smoothed every frame and read only while drawing.
    var smoothLevel by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(Unit) {
        while (true) withFrameNanos { smoothLevel += (level().coerceIn(0f, 1f) * 3f - smoothLevel) * 0.25f }
    }
    Column(Modifier.fillMaxSize()) {
        Label(if (state.firstTalk) "Listening · your first one" else "Listening", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, C.heroAccent)
        Txt("Talk like you would to a friend. Tap the tick when you're done.", Modifier.padding(top = 16.dp), textStyle(30.sp, C.onHero, serif = true, lineHeight = 38.sp))
        Spacer(Modifier.weight(1f))
        // Word blocks that grow with your voice.
        val widths = listOf(18, 34, 12, 28, 20, 40, 14, 24, 30, 16)
        Row(Modifier.fillMaxWidth().height(40.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            widths.forEachIndexed { i, w ->
                Box(
                    Modifier
                        .width(w.dp)
                        .height(12.dp)
                        .graphicsLayer {
                            val wave = 0.45f + 0.55f * kotlin.math.abs(kotlin.math.sin(i * 1.7f + seconds))
                            val v = (smoothLevel * wave).coerceIn(0.15f, 1f)
                            scaleY = 0.6f + v * 1.6f
                            alpha = 0.35f + v * 0.65f
                        }
                        .clip(RoundedCornerShape(3.dp))
                        .background(C.heroAccent),
                )
            }
        }
        Txt("0:%02d".format(seconds), Modifier.padding(top = 10.dp), textStyle(13.sp, C.onHeroMuted))
        Spacer(Modifier.height(24.dp))
        Label("Write it in", Modifier.padding(start = 4.dp, bottom = 8.dp), C.onHeroMuted)
        StylePill(state.mode, dark = true) { state.pickMode(it) }
        Row(Modifier.fillMaxWidth().padding(top = 22.dp), verticalAlignment = Alignment.CenterVertically) {
            RoundButton(R.drawable.hi_cancel, "Cancel", Color(0x1FFFFFFF), C.onHero, onCancel)
            Spacer(Modifier.weight(1f))
            RoundButton(R.drawable.hi_tick, "Done", C.heroAccent, C.onHeroAccent, onDone)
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
    Column(Modifier.fillMaxSize()) {
        Label("${pillTitle(r.mode)} · $wordCount words", color = C.heroAccent)
        Box(Modifier.weight(1f).fillMaxWidth().padding(top = 16.dp).verticalScroll(rememberScrollState())) {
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
        if (r.note != null) Txt(r.note, Modifier.padding(bottom = 12.dp), textStyle(13.sp, C.onHeroMuted, lineHeight = 19.sp))
        Label("Try another style", Modifier.padding(start = 4.dp, bottom = 8.dp), C.onHeroMuted)
        StylePill(r.mode, dark = true) { if (it != r.mode) onRestyle(it) }
        Row(Modifier.fillMaxWidth().padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PrimaryButton("Copy and close", Modifier.weight(1f), R.drawable.hi_copy, C.heroAccent, C.onHeroAccent, onCopyClose)
            PrimaryButton("Again", icon = R.drawable.hi_undo, fill = Color(0x1FFFFFFF), onClick = onAgain)
        }
    }
}

@Composable
private fun Problem(message: String, onClose: () -> Unit, onAgain: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Hi(R.drawable.hi_alert, C.heroAccent, 28.dp)
        Txt(message, Modifier.padding(top = 14.dp).semantics { liveRegion = LiveRegionMode.Polite }, textStyle(26.sp, C.onHero, serif = true, lineHeight = 34.sp))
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
