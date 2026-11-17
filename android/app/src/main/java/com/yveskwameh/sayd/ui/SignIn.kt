package com.yveskwameh.sayd.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.displayCutoutPadding
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.Image
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import com.yveskwameh.sayd.Api
import com.yveskwameh.sayd.GoogleSignIn
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.SaydLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Welcome and sign-in (option B, picked by Yves on 12 Nov 2026, with option C's welcome picture as the first card).
 * Three welcome cards in the same deck as setup, on the spoken rings pattern, then sign-in rises as a sheet:
 * email, then the 6-digit code. Returning people tap Sign in at the top (on a dark pill, so it reads over the
 * pattern) and skip the cards. Setup's three permission cards follow, in the same deck.
 */
@Composable
fun SignInScreen(onOpenUrl: (String) -> Unit = {}, onSignedIn: (token: String, email: String) -> Unit) {
    var page by remember { mutableIntStateOf(0) } // 0..2 the welcome cards
    var sheet by remember { mutableStateOf(false) }
    val reduce = LocalReduceMotion.current
    val land = LocalLandscape.current
    // Back closes the sheet, then steps back through the cards.
    androidx.activity.compose.BackHandler(enabled = sheet || page > 0) { if (sheet) sheet = false else page-- }

    Box(Modifier.fillMaxSize().background(C.hero).brandPattern(R.drawable.pattern_rings, 470.dp, 0.9f)) {
        val header: @Composable () -> Unit = {
            Row(Modifier.fillMaxWidth().padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Wordmark(C.onHero, 22.dp, accent = C.heroAccent)
                Spacer(Modifier.weight(1f))
                if (!sheet) {
                    // A solid pill, so the words never sit on the pattern (Yves).
                    Box(
                        Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(50)).background(Color(0xFF08130C).copy(alpha = 0.72f))
                            .border(1.dp, Color(0x33FFFFFF), RoundedCornerShape(50))
                            .tap(label = "Sign in") { sheet = true }.padding(horizontal = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) { Txt("Sign in", style = textStyle(14.sp, C.onHero, FontWeight.SemiBold)) }
                }
            }
        }
        // The deck. Swipe or tap Next. Cards fly out to the left, like setup's.
        val deck: @Composable (Modifier) -> Unit = { m ->
            Box(
                m.pointerInput(Unit) {
                    var dx = 0f
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            if (dx < -60 && page < 2) page++ else if (dx > 60 && page > 0) page--
                            dx = 0f
                        },
                    ) { _, d -> dx += d }
                },
                contentAlignment = Alignment.Center,
            ) {
                for (i in 2 downTo 0) WelcomeCard(i, page, reduce, land)
            }
        }
        val dots: @Composable () -> Unit = {
            Row(Modifier.fillMaxWidth().semantics { contentDescription = "Card ${page + 1} of 3" }, horizontalArrangement = Arrangement.Center) {
                repeat(3) { i ->
                    val w by animateFloatAsState(if (i == page) 20f else 7f, springy(0.8f, 500f), label = "dot")
                    Box(Modifier.padding(horizontal = 3.dp).height(7.dp).width(w.dp).clip(RoundedCornerShape(50))
                        .background(if (i == page) C.heroAccent else Color(0x4DFFFFFF)))
                }
            }
        }
        val next: @Composable () -> Unit = {
            PrimaryButton(
                if (page < 2) "Next" else "Get started", Modifier.fillMaxWidth(),
                icon = if (page < 2) R.drawable.hi_arrow_right else null,
                fill = C.heroAccent, ink = C.onHeroAccent,
            ) { if (page < 2) page++ else sheet = true }
        }
        if (land) {
            // Sideways: the deck on the left at full height, the logo, Sign in, dots and Next on the right.
            Row(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().displayCutoutPadding().padding(horizontal = 24.dp)) {
                deck(Modifier.weight(1f).fillMaxHeight().padding(top = 44.dp, bottom = 16.dp))
                Spacer(Modifier.width(24.dp))
                Column(Modifier.width(280.dp).fillMaxHeight()) {
                    header()
                    Spacer(Modifier.weight(1f))
                    dots()
                    Spacer(Modifier.height(16.dp))
                    next()
                    Spacer(Modifier.height(16.dp))
                }
            }
        } else {
            Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 24.dp)) {
                header()
                Spacer(Modifier.height(24.dp))
                deck(Modifier.weight(1f).fillMaxWidth().widthIn(max = 520.dp).align(Alignment.CenterHorizontally))
                Spacer(Modifier.height(18.dp))
                dots()
                Spacer(Modifier.height(16.dp))
                next()
                Spacer(Modifier.height(20.dp))
            }
        }

        // The sign-in sheet, over a dimmed welcome. Tapping the dim area closes it.
        AnimatedVisibility(sheet, enter = fadeIn(smooth(250)), exit = fadeOut(smooth(200))) {
            Box(Modifier.fillMaxSize().background(Color(0x99000000)).tap(label = "Close sign in", scale = 1f) { sheet = false })
        }
        AnimatedVisibility(
            sheet, Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(smooth(420)) { it } + fadeIn(smooth(200)),
            exit = slideOutVertically(smooth(320)) { it } + fadeOut(smooth(200)),
        ) {
            SignInSheet(onOpenUrl, onSignedIn, onClose = { sheet = false })
        }
    }
}

/** One welcome card. On top, behind (fanned), or flown out to the left. Transforms only. */
@Composable
private fun WelcomeCard(index: Int, page: Int, reduce: Boolean, land: Boolean = false) {
    val pos = index - page
    val tx by animateFloatAsState(if (pos < 0) -1.25f else 0f, springy(0.85f, 260f), label = "tx")
    val ty by animateFloatAsState(when (pos) { 1 -> -16f; 2 -> -30f; else -> 0f }, springy(0.8f, 320f), label = "ty")
    val sc by animateFloatAsState(when (pos) { 1 -> 0.94f; 2 -> 0.88f; else -> 1f }, springy(0.8f, 320f), label = "sc")
    val rot by animateFloatAsState(when { pos < 0 -> -10f; pos == 1 -> 3f; pos == 2 -> -3f; else -> 0f }, springy(0.85f, 260f), label = "rot")
    val alpha by animateFloatAsState(if (pos < 0) 0f else 1f, smooth(320), label = "a")
    val content by animateFloatAsState(if (pos <= 0) 1f else 0f, smooth(220), label = "c")
    if (pos < 0 && alpha < 0.01f) return
    val fill = when (pos) { 0 -> C.surface; 1 -> C.accentSoft; else -> C.sunken }
    // As tall as the tallest card needs (the same for all three, so the deck lines up), never taller than the room.
    Column(
        (if (land) Modifier.fillMaxSize() else Modifier.fillMaxWidth().heightIn(min = 440.dp))
            .graphicsLayer {
                translationX = tx * size.width; translationY = ty * density
                scaleX = sc; scaleY = sc; rotationZ = rot; this.alpha = alpha
                transformOrigin = TransformOrigin(0.5f, 1f)
            }
            .clip(RoundedCornerShape(32.dp)).background(fill)
            .then(if (pos != 0) Modifier.clearAndSetSemantics { } else Modifier)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 24.dp),
    ) {
        if (content < 0.01f) return@Column
        Column(Modifier.graphicsLayer { this.alpha = content }) {
            when (index) {
                0 -> {
                    Label("You said", color = C.muted)
                    Txt(
                        "ok so um tell them the meeting is like moved to three and uh bring the slides",
                        Modifier.padding(top = 6.dp),
                        TextStyle(fontFamily = Geist, fontSize = 15.sp, color = C.muted, lineHeight = 21.sp, textDecoration = TextDecoration.LineThrough),
                    )
                    Spacer(Modifier.height(16.dp))
                    Label("Sayd wrote", color = C.accentText)
                    Txt("The meeting moved to 3pm. Please bring the slides.", Modifier.padding(top = 6.dp), textStyle(24.sp, C.ink, serif = true, lineHeight = 30.sp))
                    Spacer(Modifier.height(24.dp))
                    Txt("You talk. Sayd writes.", Modifier.semantics { heading() }, textStyle(30.sp, C.ink, serif = true, lineHeight = 36.sp))
                    Txt("Say it the way it comes out. Sayd takes out the ums, fixes the punctuation and keeps your meaning.",
                        Modifier.padding(top = 8.dp), textStyle(15.sp, C.muted, lineHeight = 22.sp))
                }
                1 -> {
                    CardIcon(R.drawable.hi_mic)
                    Txt("Talk in any app", Modifier.padding(top = 18.dp).semantics { heading() }, textStyle(30.sp, C.ink, serif = true, lineHeight = 36.sp))
                    Txt("A small tab waits at the edge of your screen in WhatsApp, Gmail and everywhere else you type. Tap it, talk, and Sayd types where your cursor is.",
                        Modifier.padding(top = 8.dp), textStyle(15.sp, C.muted, lineHeight = 22.sp))
                    Spacer(Modifier.height(20.dp))
                    // A message box with Sayd's tab on the screen's edge beside it, the way it looks in other apps.
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.sunken).padding(start = 10.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).height(40.dp).clip(RoundedCornerShape(50)).background(C.surface).padding(horizontal = 14.dp), contentAlignment = Alignment.CenterStart) {
                            Txt("Message", style = textStyle(14.sp, C.muted))
                        }
                        Box(
                            Modifier.padding(start = 10.dp).size(width = 34.dp, height = 46.dp)
                                .clip(RoundedCornerShape(topStart = 14.dp, bottomStart = 14.dp)).background(C.hero),
                            contentAlignment = Alignment.Center,
                        ) { Hi(R.drawable.hi_mic, C.onHero, 18.dp) }
                    }
                }
                else -> {
                    CardIcon(R.drawable.hi_styles)
                    Txt("Written your way", Modifier.padding(top = 18.dp).semantics { heading() }, textStyle(30.sp, C.ink, serif = true, lineHeight = 36.sp))
                    Txt("Polish, Instant, Structure or Pidgin. Each app can keep its own. Your History stays on your phone.",
                        Modifier.padding(top = 8.dp), textStyle(15.sp, C.muted, lineHeight = 22.sp))
                    Spacer(Modifier.height(20.dp))
                    listOf("Polish" to "Can we move it to Friday?", "Structure" to "Agenda\n• Budget\n• Launch date").forEach { (s, t) ->
                        Column(Modifier.padding(bottom = 8.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(C.sunken).padding(12.dp)) {
                            Label(s, color = C.accentText)
                            Txt(t, Modifier.padding(top = 4.dp), textStyle(15.sp, C.ink, lineHeight = 21.sp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CardIcon(icon: Int) =
    Box(Modifier.size(52.dp).clip(CircleShape).background(C.accentSoft), contentAlignment = Alignment.Center) { Hi(icon, C.accentText, 24.dp) }

/** Email, then the 6-digit code. The code fills itself from the keyboard's suggestion and signs in at the sixth digit. */
@Composable
private fun SignInSheet(onOpenUrl: (String) -> Unit, onSignedIn: (String, String) -> Unit, onClose: () -> Unit) {
    var email by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var wait by remember { mutableIntStateOf(0) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var googleBusy by remember { mutableStateOf(false) }

    fun google() {
        if (busy) return
        busy = true; googleBusy = true; message = null
        scope.launch {
            try { when (val picked = GoogleSignIn.pick(context)) {
                is GoogleSignIn.Result.Cancelled -> busy = false
                is GoogleSignIn.Result.Failed -> { busy = false; message = picked.message }
                is GoogleSignIn.Result.Picked -> {
                    val r: Any = withContext(Dispatchers.IO) { try { Api.signInWithGoogle(picked.idToken) } catch (e: Exception) { e } }
                    busy = false
                    if (r is String) { SaydLog.add("setup: signed in with Google"); onSignedIn(r, picked.email) }
                    else message = (r as? Exception)?.message ?: "Google sign-in didn't work. Try again, or use your email."
                }
            } } finally { busy = false; googleBusy = false }
        }
    }

    fun send() {
        if (busy) return
        if (!email.contains('@') || !email.contains('.')) { message = "Type your email address."; return }
        busy = true; message = null
        scope.launch {
            val r = withContext(Dispatchers.IO) { try { Api.startEmail(email); null } catch (e: Exception) { e.message ?: "That didn't go through. Try again." } }
            busy = false
            if (r == null) { sent = true; code = ""; wait = 30 } else message = r
        }
    }
    fun verify() {
        if (busy || code.length < 6) return
        busy = true; message = null
        scope.launch {
            val r: Any = withContext(Dispatchers.IO) { try { Api.verifyEmail(email, code) } catch (e: Exception) { e } }
            busy = false
            if (r is String) { SaydLog.add("setup: signed in"); onSignedIn(r, email) }
            else { message = (r as? Exception)?.message ?: "That code didn't work. Check it and try again."; code = "" }
        }
    }
    LaunchedEffect(wait) { if (wait > 0) { delay(1000); wait-- } }

    Column(
        Modifier.fillMaxWidth().widthIn(max = 560.dp).clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(C.surface)
            .tap(label = null, scale = 1f) {} // keeps taps inside the sheet from closing it
            .navigationBarsPadding().imePadding().padding(horizontal = 24.dp).padding(top = 12.dp, bottom = 20.dp),
    ) {
        Box(Modifier.align(Alignment.CenterHorizontally).size(width = 36.dp, height = 4.dp).clip(RoundedCornerShape(50)).background(C.line))
        Spacer(Modifier.height(16.dp))
        val inS = smooth<Float>(250); val outS = smooth<Float>(150)
        AnimatedContent(sent, transitionSpec = { fadeIn(inS) togetherWith fadeOut(outS) }, label = "sheet") { codeStep ->
            Column {
                if (!codeStep) {
                    Txt("Sign in or create your account", Modifier.semantics { heading() }, textStyle(26.sp, C.ink, serif = true, lineHeight = 32.sp))
                    Txt("Use the same email as on your computer and your plan comes with you.", Modifier.padding(top = 6.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    Spacer(Modifier.height(16.dp))
                    if (GoogleSignIn.available) {
                        GoogleButton(googleBusy) { google() }
                        Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.weight(1f).height(1.dp).background(C.line))
                            Txt("or use your email", Modifier.padding(horizontal = 12.dp), textStyle(13.sp, C.muted))
                            Box(Modifier.weight(1f).height(1.dp).background(C.line))
                        }
                    }
                    val focus = remember { FocusRequester() }
                    LaunchedEffect(Unit) { delay(350); try { focus.requestFocus() } catch (_: Exception) {} }
                    BasicTextField(
                        email, { email = it.trim() }, singleLine = true,
                        textStyle = textStyle(17.sp, C.ink),
                        cursorBrush = SolidColor(C.accent),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Send),
                        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSend = { send() }),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = "Email" },
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxWidth().heightIn(min = 54.dp).clip(RoundedCornerShape(14.dp)).background(C.sunken).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                                if (email.isEmpty()) Txt("you@example.com", style = textStyle(17.sp, C.muted))
                                inner()
                            }
                        },
                    )
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton(if (busy) "Sending" else "Send me a code", Modifier.fillMaxWidth(), onClick = { send() })
                } else {
                    Txt("Enter the code", Modifier.semantics { heading() }, textStyle(26.sp, C.ink, serif = true, lineHeight = 32.sp))
                    Txt("We sent 6 digits to $email.", Modifier.padding(top = 6.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    Spacer(Modifier.height(16.dp))
                    CodeBoxes(code) { code = it; if (it.length == 6) verify() }
                    Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        TextLink("Change email", color = C.accentText) { sent = false; message = null }
                        Spacer(Modifier.weight(1f))
                        if (wait > 0) Txt("Resend in 0:%02d".format(wait), style = textStyle(13.sp, C.muted))
                        else TextLink("Send it again", color = C.accentText) { send() }
                    }
                    if (busy) Txt("Signing in", Modifier.padding(top = 4.dp), textStyle(13.sp, C.muted))
                }
            }
        }
        message?.let { Txt(it, Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }, textStyle(14.sp, C.accentText, FontWeight.Medium)) }
        Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Txt("By continuing you agree to Sayd's ", style = textStyle(12.sp, C.muted))
            Txt("Terms", Modifier.heightIn(min = 32.dp).tap(label = "Open the Terms") { onOpenUrl("https://getsayd.xyz/terms") }.padding(vertical = 8.dp),
                TextStyle(fontFamily = Geist, fontSize = 12.sp, color = C.accentText, textDecoration = TextDecoration.Underline))
            Txt(" and ", style = textStyle(12.sp, C.muted))
            Txt("Privacy Policy", Modifier.heightIn(min = 32.dp).tap(label = "Open the Privacy Policy") { onOpenUrl("https://getsayd.xyz/privacy") }.padding(vertical = 8.dp),
                TextStyle(fontFamily = Geist, fontSize = 12.sp, color = C.accentText, textDecoration = TextDecoration.Underline))
            Txt(".", style = textStyle(12.sp, C.muted))
        }
    }
}

/** The desktop's white sign-in button: Google's own "G" in its real colours, a hairline border, Sayd's type. */
@Composable
private fun GoogleButton(busy: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(14.dp)).background(C.surface)
            .border(1.dp, C.line, RoundedCornerShape(14.dp))
            .tap(label = "Continue with Google", onClick = onClick).padding(horizontal = 22.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(painterResource(R.drawable.logo_google), contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Txt(if (busy) "Signing in" else "Continue with Google", style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
    }
}

/** Six boxes over one hidden field, so the keyboard's code suggestion and paste fill all six at once. */
@Composable
private fun CodeBoxes(code: String, onChange: (String) -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(300); try { focus.requestFocus() } catch (_: Exception) {} }
    BasicTextField(
        code, { onChange(it.filter(Char::isDigit).take(6)) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        cursorBrush = SolidColor(Color.Transparent),
        textStyle = textStyle(1.sp, Color.Transparent),
        // A one-time code, not a password: keyboards and autofill offer the code from the email or a text.
        modifier = Modifier.fillMaxWidth().focusRequester(focus).semantics {
            contentDescription = "6-digit code, ${code.length} typed"
            contentType = androidx.compose.ui.autofill.ContentType.SmsOtpCode
        },
        decorationBox = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(6) { i ->
                    val on = i == code.length
                    Box(
                        Modifier.weight(1f).aspectRatio(0.82f).clip(RoundedCornerShape(12.dp)).background(C.sunken)
                            .border(2.dp, if (on) C.accent else Color.Transparent, RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center,
                    ) { Txt(code.getOrNull(i)?.toString() ?: "", style = textStyle(24.sp, C.ink, FontWeight.SemiBold)) }
                }
            }
        },
    )
}
