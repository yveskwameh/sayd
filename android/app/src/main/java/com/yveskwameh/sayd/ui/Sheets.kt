package com.yveskwameh.sayd.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.Feedback
import com.yveskwameh.sayd.R
import kotlinx.coroutines.delay
import kotlin.math.atan2

/**
 * The feedback sheets (build 22, designs approved by Yves on 20 Nov 2026):
 *   Week:  W3, one big face that reacts to the three answers, Great chosen when it opens, then Continue.
 *   Tell:  F1's layout and description box with F2's tick chips, the app details switch, Send.
 *   Thanks: F3, a calm thank-you that closes by itself after 3 seconds.
 * Shown over everything but the confirm dialog, from SaydApp.
 */
sealed class Sheet {
    /** `start` is the answer chosen when it opens: Great, or what was picked before going on and coming back. */
    data class Week(val moment: String, val start: String = "great") : Sheet()
    data class Tell(
        val source: Feedback.Source,
        val answer: String? = null,
        val style: String? = null,
        val app: String? = null,
        /** The week question this came from, so Back returns to it with the same answer chosen. */
        val from: Week? = null,
    ) : Sheet()
    data object Thanks : Sheet()
}

@Composable
fun SheetHost(state: SaydState, host: Host) {
    val sheet = state.sheet
    // The last sheet stays drawn while it slides away.
    var last by remember { mutableStateOf<Sheet?>(null) }
    if (sheet != null) last = sheet
    // Back from the feedback sheet returns to the week question it came from, with the same answer chosen.
    BackHandler(enabled = sheet != null) {
        val from = (sheet as? Sheet.Tell)?.from
        state.sheet = if (sheet is Sheet.Tell && from != null) from.copy(start = sheet.answer ?: from.start) else null
    }

    Box(Modifier.fillMaxSize()) {
        AnimatedVisibility(sheet != null, enter = fadeIn(smooth(260)), exit = fadeOut(smooth(220))) {
            Box(
                Modifier.fillMaxSize().background(if (C.isDark) Color(0x99000000) else Color(0x7308130C))
                    .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = "Close") { state.sheet = null },
            )
        }
        AnimatedVisibility(
            sheet != null,
            modifier = Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(smooth(420)) { it },
            exit = slideOutVertically(smooth(300)) { it },
        ) {
            // smooth() reads the phone's animation setting, so it's taken here, outside the transition lambda.
            val fadeInSpec = smooth<Float>(260)
            val fadeOutSpec = smooth<Float>(160)
            SheetSurface {
                AnimatedContent(
                    last,
                    transitionSpec = { fadeIn(fadeInSpec) togetherWith fadeOut(fadeOutSpec) },
                    contentKey = { it?.javaClass },
                    label = "sheet",
                ) { s ->
                    when (s) {
                        is Sheet.Week -> WeekSheet(state, host, s)
                        is Sheet.Tell -> TellSheet(state, s)
                        Sheet.Thanks -> ThanksSheet(state)
                        null -> Spacer(Modifier.height(1.dp))
                    }
                }
            }
        }
    }
}

/**
 * One sheet for the whole app (Yves, 21 Nov 2026): sign-in and the feedback sheets share the same surface, corners,
 * grab line, padding and left-aligned title, so every sheet looks and reads the same.
 */
@Composable
fun SheetSurface(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Column(
        modifier.fillMaxWidth().widthIn(max = 560.dp)
            .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
            .background(C.surface)
            .tap(label = null, scale = 1f) {} // keeps taps inside the sheet from closing it
            .navigationBarsPadding()
            .imePadding()
            .padding(horizontal = 24.dp)
            .padding(top = 12.dp, bottom = 20.dp),
    ) {
        Box(Modifier.align(Alignment.CenterHorizontally).size(width = 36.dp, height = 4.dp).clip(RoundedCornerShape(50)).background(C.line))
        Spacer(Modifier.height(16.dp))
        content()
    }
}

/** The sheet title, left-aligned, with an optional line under it and an optional Back above it (like Settings pages). */
@Composable
fun SheetHeading(title: String, sub: String? = null, onBack: (() -> Unit)? = null) {
    if (onBack != null) Row(
        Modifier.padding(bottom = 6.dp).heightIn(min = 44.dp).tap(label = "Back", onClick = onBack).padding(end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Hi(R.drawable.hi_arrow_left, C.ink, 22.dp)
        Txt("Back", Modifier.padding(start = 6.dp), textStyle(15.sp, C.ink, FontWeight.Medium))
    }
    Txt(title, Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite }, textStyle(26.sp, C.ink, serif = true, lineHeight = 32.sp))
    if (sub != null) Txt(sub, Modifier.padding(top = 6.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
}

// MARK: W3, the week question

private val WEEK_GAP = 24.dp
private val answers = listOf("bad" to "Not good", "okay" to "Okay", "great" to "Great")

@Composable
private fun WeekSheet(state: SaydState, host: Host, sheet: Sheet.Week) {
    val ctx = LocalContext.current
    var picked by remember(sheet) { mutableIntStateOf(answers.indexOfFirst { it.first == sheet.start }.coerceAtLeast(0)) }
    LaunchedEffect(sheet.moment) { Feedback.asked(ctx, sheet.moment) }
    Column(Modifier.fillMaxWidth()) {
        SheetHeading("How was this week with Sayd?", "Your answer goes straight to the person who makes Sayd and decides what gets fixed next.")
        // One even gap above and below the face and before Continue (Yves, 21 Nov 2026: the face looked cramped).
        // Text reads from the left, the face is the centrepiece (Yves, 21 Nov 2026), 222dp (148 + 50%).
        WeekFace(answers[picked].first, Modifier.align(Alignment.CenterHorizontally).padding(top = WEEK_GAP, bottom = WEEK_GAP).size(222.dp))
        Segmented(answers.map { it.second }, picked, labelPrefix = "This week was ") { picked = it }
        PrimaryButton("Continue", Modifier.padding(top = WEEK_GAP).fillMaxWidth()) {
            val answer = answers[picked].first
            if (answer == "great") {
                Feedback.saidGreat(ctx)
                state.sheet = null
                // Google decides whether its card shows. Whether it did is sent with the answer.
                host.askReview { shown -> Feedback.send(ctx, Feedback.Source.Week, "great", reviewed = shown) }
            } else {
                state.sheet = Sheet.Tell(Feedback.Source.Week, answer, from = sheet)
            }
        }
        // The secondary action sits centred under the full-width Continue.
        TextLink("Not now", Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp), C.muted) { state.sheet = null }
    }
}

/**
 * The approved face: the app icon's dark green tile, two tall word blocks for eyes, and three word blocks for a mouth
 * that bends into a smile, a flat line or a frown. Okay's middle block is dashed like an um Sayd removes, and Not
 * good's whole mouth is dashed. The bend, the colour and each block's dashes move between the answers.
 */
@Composable
fun WeekFace(answer: String, modifier: Modifier = Modifier) {
    val bend by animateFloatAsState(when (answer) { "great" -> 1f; "okay" -> 0f; else -> -1f }, springy(0.62f, 260f), label = "bend")
    val color by animateColorAsState(
        when (answer) { "great" -> Color(0xFF4ADE80); "okay" -> Color(0xFFE7B04A); else -> Color(0xFFF08A8A) },
        smooth(320), label = "faceColor",
    )
    val solid = when (answer) { "great" -> listOf(1f, 1f, 1f); "okay" -> listOf(1f, 0f, 1f); else -> listOf(0f, 0f, 0f) }
    val s0 by animateFloatAsState(solid[0], smooth(260), label = "m0")
    val s1 by animateFloatAsState(solid[1], smooth(260), label = "m1")
    val s2 by animateFloatAsState(solid[2], smooth(260), label = "m2")
    val solids = listOf(s0, s1, s2)
    val plate = C.hero
    val label = when (answer) { "great" -> "A smiling face"; "okay" -> "A face with a flat mouth"; else -> "A frowning face" }
    Canvas(modifier.semantics { contentDescription = label }) {
        val k = size.minDimension / 160f
        fun p(v: Float) = v * k
        drawRoundRect(plate, Offset(p(6f), p(6f)), Size(p(148f), p(148f)), CornerRadius(p(48f)))
        // Eyes
        for (x in listOf(47f, 93f)) drawRoundRect(color, Offset(p(x), p(44f)), Size(p(20f), p(30f)), CornerRadius(p(10f)))
        // Mouth: the first and last blocks shorter (Yves, 22:12)
        val widths = listOf(18f, 26f, 18f)
        val gap = 4f
        val total = widths.sum() + gap * (widths.size - 1)
        var x = 80f - total / 2f
        val d = 16f
        widths.forEachIndexed { i, w ->
            val cx = x + w / 2f
            val t = (cx - 80f) / (total / 2f)
            val y = 106f + bend * d * (1f - t * t) - bend * d * 0.5f
            val angle = Math.toDegrees(atan2((-bend * d * 2f * t / (total / 2f)).toDouble(), 1.0)).toFloat() * 0.7f
            rotate(angle, Offset(p(cx), p(y))) {
                val a = solids[i]
                if (a > 0.01f) drawRoundRect(color.copy(alpha = color.alpha * a), Offset(p(cx - w / 2f), p(y - 6.5f)), Size(p(w), p(13f)), CornerRadius(p(6.5f)))
                if (a < 0.99f) drawRoundRect(
                    color.copy(alpha = color.alpha * (1f - a)), Offset(p(cx - w / 2f + 1f), p(y - 5.5f)), Size(p(w - 2f), p(11f)), CornerRadius(p(5.5f)),
                    style = Stroke(width = p(2f), pathEffect = PathEffect.dashPathEffect(floatArrayOf(p(3.5f), p(2.5f)))),
                )
            }
            x += w + gap
        }
    }
}

// MARK: F1 with F2's chips, the feedback sheet

@Composable
private fun TellSheet(state: SaydState, sheet: Sheet.Tell) {
    val ctx = LocalContext.current
    var ticked by remember { mutableStateOf(setOf<String>()) }
    var text by remember { mutableStateOf("") }
    var details by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val sent = remember { booleanArrayOf(false) }
    // Okay or Not good closed without sending: the answer still counts, with nothing else.
    DisposableEffect(sheet) {
        onDispose {
            // Back to the week question doesn't count as an answer yet.
            if (!sent[0] && sheet.answer != null && state.sheet !is Sheet.Week) Feedback.send(ctx, sheet.source, sheet.answer, style = sheet.style, app = sheet.app, details = false)
        }
    }
    val (title, sub) = when {
        sheet.source == Feedback.Source.Failed -> "What went wrong?" to "Tick any that apply, then add a line if you want."
        sheet.answer != null -> "What could be better?" to "Tick any that apply, then add a line if you want."
        else -> "Tell us more" to "What should we fix or add?"
    }
    Column(Modifier.fillMaxWidth().heightIn(max = 620.dp).verticalScroll(rememberScrollState())) {
        SheetHeading(title, sub, sheet.from?.let { w -> { state.sheet = w.copy(start = sheet.answer ?: w.start) } })
        FlowRow(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Feedback.reasons.forEach { (key, label) ->
                val on = key in ticked
                Row(
                    Modifier.heightIn(min = 40.dp).clip(RoundedCornerShape(50))
                        .background(if (on) C.accentSoft else C.sunken)
                        .then(if (on) Modifier.border(1.5.dp, C.accent, RoundedCornerShape(50)) else Modifier)
                        .semantics { toggleableState = ToggleableState(on) }
                        .tap(label = label, role = Role.Checkbox) { ticked = if (on) ticked - key else ticked + key }
                        .padding(horizontal = 13.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (on) { Hi(R.drawable.hi_tick, C.accentText, 16.dp); Spacer(Modifier.width(6.dp)) }
                    Txt(label, style = textStyle(13.5.sp, if (on) C.accentText else C.ink, FontWeight.Medium))
                }
            }
        }
        Box(Modifier.padding(top = 14.dp).fillMaxWidth().heightIn(min = 96.dp).clip(RoundedCornerShape(14.dp)).background(C.sunken).padding(12.dp)) {
            if (text.isEmpty()) Txt(
                if (sheet.answer != null || sheet.source == Feedback.Source.Failed) "Anything else? (optional)" else "Write a line or two",
                style = textStyle(14.sp, C.muted),
            )
            BasicTextField(
                text, { if (it.length <= 2000) text = it },
                Modifier.fillMaxWidth().semantics { contentDescription = "Your message" },
                textStyle = textStyle(14.sp, C.ink, lineHeight = 20.sp),
                cursorBrush = SolidColor(C.accent),
            )
        }
        Row(
            Modifier.padding(top = 12.dp).fillMaxWidth().heightIn(min = 52.dp)
                .semantics { toggleableState = ToggleableState(details) }
                .tap(label = "Include app details", role = Role.Switch, scale = 0.985f) { details = !details },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Txt("Include app details", style = textStyle(14.sp, C.ink, FontWeight.Medium))
                Txt("Version, phone model and the last error. Never your words.", style = textStyle(12.5.sp, C.muted, lineHeight = 17.sp))
            }
            Toggle(details)
        }
        error?.let { Txt(it, Modifier.padding(top = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }, textStyle(13.sp, C.record)) }
        val ready = !busy && (ticked.isNotEmpty() || text.isNotBlank() || sheet.answer != null)
        PrimaryButton(
            if (busy) "Sending…" else "Send",
            Modifier.padding(top = 14.dp).fillMaxWidth(),
            fill = if (ready) C.accent else C.line, ink = if (ready) C.onAccent else C.muted,
        ) {
            if (!ready) return@PrimaryButton
            busy = true
            error = null
            Feedback.send(
                ctx, sheet.source, sheet.answer, Feedback.reasons.map { it.first }.filter { it in ticked }, text,
                sheet.style, sheet.app, details,
            ) { err ->
                busy = false
                if (err == null) { sent[0] = true; state.sheet = Sheet.Thanks } else error = err
            }
        }
    }
}

// MARK: F3, thank you

@Composable
private fun ThanksSheet(state: SaydState) {
    LaunchedEffect(Unit) { delay(3000); if (state.sheet == Sheet.Thanks) state.sheet = null }
    Column(Modifier.fillMaxWidth()) {
        Box(Modifier.padding(bottom = 14.dp).size(56.dp).clip(CircleShape).background(C.accentSoft), contentAlignment = Alignment.Center) {
            Hi(R.drawable.hi_tick, C.accentText, 26.dp)
        }
        SheetHeading("Thank you", "Yves reads every message. If you asked something, the reply comes to your email.")
        PrimaryButton("Done", Modifier.padding(top = 16.dp).fillMaxWidth(), fill = C.sunken, ink = C.ink) { state.sheet = null }
    }
}
