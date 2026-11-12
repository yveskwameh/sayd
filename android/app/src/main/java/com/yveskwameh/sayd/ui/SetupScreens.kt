package com.yveskwameh.sayd.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.Api
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.SaydLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Sign-in before setup: the same Evergreen screen and white card as the setup deck, email and a 6-digit code. */
@Composable
fun SignInScreen(onSignedIn: (token: String, email: String) -> Unit) {
    var email by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    // The card on its own, so it can sit under the words (upright) or beside them (on its side).
    val card: @Composable () -> Unit = {
        Column(Modifier.fillMaxWidth().surfaceCard(32.dp).padding(24.dp)) {
            Field(email, "Email", KeyboardType.Email) { email = it.trim() }
            AnimatedVisibility(sent, enter = fadeIn() + scaleIn(initialScale = 0.96f, transformOrigin = TransformOrigin(0.5f, 0f))) {
                Column {
                    Spacer(Modifier.height(12.dp))
                    Field(code, "6-digit code", KeyboardType.Number) { code = it.filter(Char::isDigit).take(6) }
                    Txt("We sent it to $email.", Modifier.padding(top = 8.dp), textStyle(13.sp, C.muted))
                }
            }
            if (message != null) {
                Txt(message!!, Modifier.padding(top = 12.dp).semantics { liveRegion = LiveRegionMode.Polite }, textStyle(14.sp, C.accentText))
            }
            Spacer(Modifier.height(20.dp))
            PrimaryButton(
                if (busy) "One moment" else if (sent) "Sign in" else "Send code",
                Modifier.fillMaxWidth(),
            ) {
                if (busy || email.isBlank()) return@PrimaryButton
                busy = true
                message = null
                scope.launch {
                    val result = withContext(Dispatchers.IO) {
                        try {
                            if (!sent) {
                                Api.startEmail(email); null
                            } else {
                                Api.verifyEmail(email, code)
                            }
                        } catch (e: Exception) {
                            Exception(e.message ?: "That didn't work. Try again.")
                        }
                    }
                    busy = false
                    when (result) {
                        is Exception -> message = result.message
                        is String -> {
                            SaydLog.add("setup: signed in")
                            onSignedIn(result, email)
                        }
                        else -> sent = true
                    }
                }
            }
        }
    }
    // Scrolls, so with the keyboard up, or the phone on its side, Send code is always reachable.
    val land = LocalLandscape.current
    androidx.compose.foundation.layout.Row(
        Modifier.fillMaxSize().background(C.hero).brandPattern(R.drawable.pattern_rings, 470.dp, 0.9f).systemBarsPadding().imePadding().padding(horizontal = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Column(Modifier.weight(if (land) 0.8f else 1f).fillMaxHeight().verticalScroll(rememberScrollState())) {
        Spacer(Modifier.height(20.dp))
        Wordmark(C.onHero, 22.dp, accent = C.heroAccent)
        Spacer(Modifier.height(24.dp))
        Txt(
            "First, your Sayd account",
            Modifier.semantics { heading() },
            textStyle(30.sp, C.onHero, serif = true, lineHeight = 38.sp),
        )
        Txt(
            "Use the same email as on your computer and your plan comes with you.",
            Modifier.padding(top = 10.dp),
            textStyle(15.sp, C.onHeroMuted, lineHeight = 22.sp),
        )
            if (!land) {
                Spacer(Modifier.height(28.dp))
                card()
            }
            Spacer(Modifier.height(24.dp))
        }
        if (land) {
            Column(Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()).padding(vertical = 20.dp)) { card() }
        }
    }
}

@Composable
private fun Field(value: String, hint: String, type: KeyboardType, onChange: (String) -> Unit) {
    BasicTextField(
        value = value,
        onValueChange = onChange,
        singleLine = true,
        textStyle = textStyle(17.sp, C.ink),
        cursorBrush = SolidColor(C.accent),
        keyboardOptions = KeyboardOptions(keyboardType = type),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .border(1.5.dp, C.line, RoundedCornerShape(16.dp))
            .semantics { contentDescription = hint },
        decorationBox = { inner ->
            Box(Modifier.padding(horizontal = 16.dp, vertical = 15.dp)) {
                if (value.isEmpty()) Txt(hint, style = textStyle(17.sp, C.muted))
                inner()
            }
        },
    )
}

/**
 * Setup (design D): A's sentence on top shows progress only, B's deck of cards holds the actions.
 * When a card's permission is on, the card flies out, its phrase fills mint and the next card steps forward.
 * After the third card: "You're set" with C's pulsing mic, which opens the first dictation.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SetupScreen(
    state: SaydState,
    onMic: () -> Unit,
    onTyping: () -> Unit,
    onBattery: () -> Unit,
    onSkip: () -> Unit,
    onNext: () -> Unit,
    onFirstTalk: () -> Unit,
    onLater: () -> Unit,
) {
    val step = state.setupStep
    val land = LocalLandscape.current
    Box(Modifier.fillMaxSize().background(C.hero).brandPattern(R.drawable.pattern_rings, 470.dp, 0.9f)) {
        // On its side: the sentence on the left, the cards (and "You're set") on the right.
        Column(Modifier.fillMaxHeight().fillMaxWidth(if (land) 0.44f else 1f).systemBarsPadding().padding(horizontal = 24.dp)) {
            Spacer(Modifier.height(20.dp))
            Wordmark(C.onHero, 22.dp, accent = C.heroAccent)
            Spacer(Modifier.height(22.dp))
            // The sentence: words, then three phrases that light up as steps finish. Not buttons.
            FlowRow(
                Modifier.fillMaxWidth().semantics(mergeDescendants = true) {
                    liveRegion = LiveRegionMode.Polite
                    stateDescription = if (step < 3) "Step ${step + 1} of 3" else "Setup done"
                },
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                // Punctuation and spaces ride with the phrase before them, so no line starts with a space.
                Word("Let Sayd ")
                Phrase("hear you", ", ", step, 0, state.micOn)
                Phrase("type for you", " ", step, 1, state.bubbleOn)
                Word("and ")
                Phrase("stay ready", ".", step, 2, state.batteryOn)
            }
        }

        // The deck.
        Box(
            Modifier.fillMaxSize().systemBarsPadding().then(
                if (land) Modifier.padding(start = 24.dp, end = 24.dp, top = 16.dp, bottom = 16.dp).padding(start = LocalConfiguration.current.screenWidthDp.dp * 0.44f)
                else Modifier.padding(start = 24.dp, end = 24.dp, top = 220.dp, bottom = 96.dp),
            ),
        ) {
            SetupCard(2, step, C.sunken, R.drawable.hi_battery, "Keep Sayd ready",
                "Some phones stop apps to save battery. This keeps the strip there when you need it.") {
                if (state.batteryOn) AlreadyOn(onNext) else {
                    PrimaryButton("Keep Sayd running", Modifier.fillMaxWidth(), R.drawable.hi_battery, onClick = onBattery)
                    TextLink("Not now", Modifier.align(Alignment.CenterHorizontally), onClick = onSkip)
                }
            }
            SetupCard(1, step, C.accentSoft, R.drawable.hi_input_text, "Turn on typing",
                "Sayd uses Accessibility to see which text box you're in and type at the cursor. It doesn't read the rest of your screen and never keeps what you type.") {
                if (state.bubbleOn) AlreadyOn(onNext) else {
                    PrimaryButton("Agree and turn on", Modifier.fillMaxWidth(), onClick = onTyping)
                    TextLink("Not now", Modifier.align(Alignment.CenterHorizontally), onClick = onSkip)
                }
            }
            SetupCard(0, step, C.surface, R.drawable.hi_mic, "Allow the microphone",
                "Sayd listens only while you're talking to it. Nothing is recorded in the background.") {
                if (state.micOn) AlreadyOn(onNext)
                else PrimaryButton("Allow the microphone", Modifier.fillMaxWidth(), R.drawable.hi_mic, onClick = onMic)
            }
        }

        AnimatedVisibility(
            step >= 3,
            if (land) Modifier.align(Alignment.CenterEnd).fillMaxWidth(0.56f) else Modifier.align(Alignment.Center),
            enter = fadeIn(smooth(400)) + scaleIn(smooth(500), initialScale = 0.92f),
        ) {
            Column(Modifier.padding(horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(if (land) 0.dp else 120.dp))
                Txt("You're set", Modifier.semantics { heading() }, textStyle(36.sp, C.onHero, serif = true))
                Txt(
                    "The strip is on your keyboard in every app. Now try your first one here.",
                    Modifier.padding(top = 8.dp),
                    textStyle(15.sp, C.onHeroMuted, lineHeight = 22.sp, align = TextAlign.Center),
                )
                Spacer(Modifier.height(if (land) 20.dp else 64.dp))
                PulsingMic(Modifier.onGloballyPositioned { state.bigMicCenter = it.boundsInRoot().center }, onFirstTalk)
                Txt("Tap the mic and say anything", Modifier.padding(top = if (land) 14.dp else 26.dp), textStyle(14.sp, C.onHeroMuted))
                TextLink("Skip for now", Modifier.padding(top = 8.dp), C.onHeroMuted, onClick = onLater)
            }
        }
    }
}

/** A card whose permission is already on (a returning person): say so, and one tap moves on. */
@Composable
private fun AlreadyOn(onNext: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Hi(R.drawable.hi_tick, C.accentText, 18.dp)
        Txt("Already on for this phone", Modifier.padding(start = 6.dp), textStyle(14.sp, C.accentText, FontWeight.SemiBold))
    }
    PrimaryButton("Next", Modifier.fillMaxWidth(), R.drawable.hi_arrow_right, onClick = onNext)
}

@Composable
private fun Word(text: String) = Txt(text, style = textStyle(30.sp, C.onHero, serif = true, lineHeight = 40.sp))

@Composable
private fun Phrase(text: String, after: String, step: Int, index: Int, granted: Boolean) {
    val done = step > index && granted
    val now = step == index
    val bg by animateColorAsState(if (done) C.heroAccent else Color.Transparent, smooth(400), label = "phrase")
    val ink by animateColorAsState(
        when {
            done -> C.onHeroAccent
            now -> C.onHero
            else -> C.heroWaiting
        },
        smooth(400), label = "ink",
    )
    val tick by animateFloatAsState(if (done) 1f else 0f, springy(0.5f, 500f), label = "tick")
    Row(Modifier.padding(start = 6.dp * tick.coerceIn(0f, 1f)), verticalAlignment = Alignment.CenterVertically) {
        // The fill is drawn 5dp past the words on each side instead of padding them, so the spacing stays the sentence's own.
        Row(
            Modifier.drawBehind {
                val pad = 5.dp.toPx()
                drawRoundRect(bg, Offset(-pad, 0f), Size(size.width + pad * 2, size.height), CornerRadius(12.dp.toPx()))
            },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (tick > 0.01f) {
                Hi(R.drawable.hi_tick, C.onHeroAccent, 20.dp, Modifier.graphicsLayer { scaleX = tick; scaleY = tick })
                Spacer(Modifier.width(2.dp))
            }
            Txt(text, style = textStyle(30.sp, ink, serif = true, lineHeight = 40.sp))
        }
        // Right after the words. Once the phrase fills, the punctuation steps clear of the fill (the tick already moves the line then).
        if (after.isNotEmpty()) Txt(after, Modifier.padding(start = 6.dp * tick.coerceIn(0f, 1f)), textStyle(30.sp, C.onHero, serif = true, lineHeight = 40.sp))
    }
}

/** One card of the deck: on top, behind (fanned) or flown out to the right. Transforms only. */
@Composable
private fun SetupCard(
    index: Int,
    step: Int,
    fill: Color,
    icon: Int,
    title: String,
    body: String,
    actions: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    val pos = index - step // <0 gone, 0 top, 1 and 2 behind
    val tx by animateFloatAsState(if (pos < 0) 1.2f else 0f, springy(0.8f, 260f), label = "tx")
    val ty by animateFloatAsState(when (pos) { 1 -> -22f; 2 -> -42f; else -> 0f }, springy(0.75f, 320f), label = "ty")
    val sc by animateFloatAsState(when (pos) { 1 -> 0.94f; 2 -> 0.88f; else -> 1f }, springy(0.75f, 320f), label = "sc")
    val rot by animateFloatAsState(when { pos < 0 -> 14f; pos == 1 -> -4f; pos == 2 -> 4f; else -> 0f }, springy(0.8f, 260f), label = "rot")
    val alpha by animateFloatAsState(if (pos < 0) 0f else 1f, smooth(350), label = "alpha")
    // A card flying out keeps everything on it (its button too) and fades as a whole.
    val content by animateFloatAsState(if (pos <= 0) 1f else 0f, smooth(250), label = "content")
    if (pos < 0 && alpha < 0.01f) return
    Column(
        Modifier
            .fillMaxSize()
            .graphicsLayer {
                translationX = tx * size.width
                translationY = ty * density
                scaleX = sc; scaleY = sc
                rotationZ = rot
                this.alpha = alpha
                transformOrigin = TransformOrigin(0.5f, 1f)
            }
            .card(fill, 32.dp)
            .padding(horizontal = 24.dp, vertical = 26.dp)
            .then(if (pos != 0) Modifier.clearAndSetSemantics { } else Modifier)
            // A card on its way out takes no taps, so a quick double tap can't skip the next card.
            .then(
                if (pos < 0) Modifier.pointerInput(Unit) {
                    awaitPointerEventScope { while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() } }
                } else Modifier,
            ),
    ) {
        if (content > 0.01f) {
            Column(Modifier.graphicsLayer { this.alpha = content }.fillMaxSize()) {
                // A little tighter on its side, so a card with a button and Not now still fits the short screen.
                val land = LocalLandscape.current
                Box(Modifier.size(if (land) 44.dp else 56.dp).clip(CircleShape).background(if (fill == C.surface) C.accentSoft else C.surface), contentAlignment = Alignment.Center) {
                    Hi(icon, C.accentText, if (land) 22.dp else 26.dp)
                }
                Txt(title, Modifier.padding(top = if (land) 12.dp else 20.dp).semantics { heading() }, textStyle(if (land) 24.sp else 28.sp, C.ink, serif = true, lineHeight = if (land) 30.sp else 34.sp))
                Txt(body, Modifier.padding(top = 10.dp), textStyle(15.sp, if (fill == C.accentSoft) C.ink else C.muted, lineHeight = 22.sp))
                Spacer(Modifier.weight(1f))
                if (pos <= 0) actions()
            }
        }
    }
}

@Composable
private fun PulsingMic(modifier: Modifier, onClick: () -> Unit) {
    val reduce = LocalReduceMotion.current
    val t = rememberInfiniteTransition(label = "pulse")
    val pulse by t.animateFloat(1f, if (reduce) 1f else 1.07f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "p")
    val ring by t.animateFloat(0f, if (reduce) 0f else 1f, infiniteRepeatable(tween(1800)), label = "r")
    Box(modifier.size(96.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier.size(96.dp)
                .graphicsLayer { scaleX = 1f + ring * 0.8f; scaleY = 1f + ring * 0.8f; alpha = (1f - ring) * 0.5f }
                .border(2.dp, C.heroAccent, CircleShape),
        )
        Box(
            Modifier.size(96.dp)
                .graphicsLayer { scaleX = pulse; scaleY = pulse }
                .clip(CircleShape)
                .background(C.heroAccent)
                .semantics { contentDescription = "Say your first sentence" }
                .tap(scale = 0.9f, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) { Hi(R.drawable.hi_mic, C.onHeroAccent, 36.dp) }
    }
}
