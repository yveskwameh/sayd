package com.yveskwameh.sayd.ui

import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.withFrameNanos
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.Account
import com.yveskwameh.sayd.Api
import com.yveskwameh.sayd.ApiError
import com.yveskwameh.sayd.Dictation
import com.yveskwameh.sayd.Recorder
import com.yveskwameh.sayd.Recordings
import com.yveskwameh.sayd.SaydLog
import com.yveskwameh.sayd.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What only the activity can do: Android permission prompts, system settings, the browser, bar colours. */
interface Host {
    fun requestMic(done: (Boolean) -> Unit)
    fun openAccessibility()
    fun requestBattery()
    fun openUrl(url: String)
    /** Opens Google Play's purchase sheet for Pro (Play build only, Billing.kt). */
    fun buyPro(plan: com.yveskwameh.sayd.Billing.Plan)
    fun lightBars(light: Boolean)
    /** Google Play's review card. `done(true)` when Google's flow ran, false when it couldn't start. */
    fun askReview(done: (Boolean) -> Unit)
    /** Settings › Rate Sayd: Google's card, or Sayd's Play page when the card can't show. */
    fun rateSayd()
    /** Restarts into a Google Play update that has downloaded (PlayUpdates.kt). */
    fun finishPlayUpdate()
}

@Composable
fun SaydApp(state: SaydState, host: Host) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val reduce = remember { Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    var recorder by remember { mutableStateOf<Recorder?>(null) }
    var engine by remember { mutableStateOf("Sayd cloud") }
    // How long the person spoke in the talk screen, saved with the dictation for words a minute.
    var spokeSecs by remember { mutableStateOf(0.0) }
    // The talk screen's dictation in History: saved as soon as the words are back, so closing the screen never loses it.
    var talkEntry by remember { mutableStateOf(0L) }

    fun startTalk(first: Boolean) {
        // Older than the minimum version: dictation waits for the update (a broken build, or a server change).
        if (com.yveskwameh.sayd.Updates.required) {
            state.toast = "Update Sayd to keep dictating"
            runUpdate(ctx, state)
            return
        }
        if (!state.micOn) {
            host.requestMic { granted ->
                state.refresh()
                if (granted) startTalk(first)
                else state.toast = "Sayd needs the microphone to hear you"
            }
            return
        }
        // Straight into a file on the phone (Recordings), so nothing said is lost if anything goes wrong later.
        val sink = try {
            Recordings.begin(ctx, ctx.packageName, Store.styleFor(ctx, ctx.packageName))
        } catch (e: Exception) {
            state.talk = Talk.Problem("Sayd couldn't save a recording. Your phone may be out of space.")
            return
        }
        val r = Recorder(sink)
        state.firstTalk = first
        if (!r.start()) {
            sink.close()
            Recordings.discard(ctx, sink.id)
            state.talk = Talk.Problem("Android didn't let Sayd use the microphone. Check its permission in Settings.")
            return
        }
        recorder = r
        state.talk = Talk.Listening
        SaydLog.add("talk: listening" + if (first) " (first one)" else "")
    }

    // If this screen is ever torn down while listening, the microphone stops with it. Before 12 Nov 2026 a rotation
    // left a recording running in the background with nothing on screen.
    androidx.compose.runtime.DisposableEffect(Unit) {
        onDispose {
            recorder?.let { r ->
                recorder = null
                try { r.stop() } catch (_: Exception) {}
                // What was said so far stays in History to try again.
                if (r.seconds() >= 1f && r.heardSound) Recordings.fail(ctx, r.sink.id, "The screen closed while Sayd was listening")
                else Recordings.discard(ctx, r.sink.id)
                SaydLog.add("talk: screen closed while listening, microphone stopped")
            }
        }
    }

    fun stopRecorder(): Recorder? {
        val r = recorder ?: return null
        recorder = null
        return r
    }

    fun cancelTalk() {
        stopRecorder()?.let { r ->
            r.stop()
            Recordings.discard(ctx, r.sink.id)
        }
        talkEntry = 0L
        state.talk = Talk.Closed
    }

    fun finishTalk() {
        val r = stopRecorder() ?: return
        r.stop()
        val rec = r.sink.id
        val audio = r.sink.file
        spokeSecs = r.seconds().toDouble()
        talkEntry = 0L
        if (!r.heardSound || r.seconds() < 0.4) {
            Recordings.discard(ctx, rec)
            state.talk = Talk.Problem("Sayd didn't hear anything. Try again a little closer to the mic.")
            return
        }
        Recordings.working(ctx, rec, spokeSecs)
        val token = Store.token(ctx)
        if (token == null) {
            Recordings.fail(ctx, rec, "Signed out")
            state.refresh()
            return
        }
        val mode = Store.styleFor(ctx, ctx.packageName)
        state.talk = Talk.Writing(mode)
        scope.launch {
            val result: Any = withContext(Dispatchers.IO) {
                try { Dictation.run(ctx, token, audio, ctx.packageName) } catch (e: Exception) { e }
            }
            when (result) {
                is Dictation.Result -> {
                    engine = result.engine
                    // In History straight away, with its recording; Copy and close only updates it.
                    val now = System.currentTimeMillis()
                    Store.add(ctx, Store.Entry(now, ctx.packageName, result.mode, result.raw, result.text, "in Sayd", engine, spokeSecs))
                    Recordings.done(ctx, rec, now)
                    talkEntry = now
                    state.refresh()
                    state.talk = Talk.Result(result.raw, result.text, result.mode, result.note)
                    // The first one: Home is put in place under the flood, so closing lands on it.
                    if (state.firstTalk) { state.screen = Screen.Main; state.tab = Tab.Home }
                }
                is Dictation.NothingHeard -> {
                    if (spokeSecs < 30) Recordings.discard(ctx, rec) else Recordings.fail(ctx, rec, "No words came back")
                    state.refresh()
                    state.talk = Talk.Problem("Sayd didn't catch any words. Try again.")
                }
                is Throwable -> {
                    // Say whose side it's on (21 Nov 2026): no internet, or something on Sayd's side. Whatever it is,
                    // the recording stays on the phone (3 Dec 2026: "too long" used to throw it away).
                    val p = com.yveskwameh.sayd.Problems.describe(ctx, result)
                    if (result is ApiError && result.code == "signed_out") Store.setToken(ctx, null, null)
                    Recordings.fail(ctx, rec, when (p.kind) {
                        com.yveskwameh.sayd.Problems.Kind.Offline -> "No internet"
                        com.yveskwameh.sayd.Problems.Kind.Ours -> "Sayd's side"
                        com.yveskwameh.sayd.Problems.Kind.Refused -> p.short.take(80)
                    })
                    state.refresh()
                    if (p.kind == com.yveskwameh.sayd.Problems.Kind.Ours) com.yveskwameh.sayd.Problems.report(ctx, result, "app")
                    val kept = "Your recording is kept in History until you try it again or delete it."
                    val note = if (p.kind == com.yveskwameh.sayd.Problems.Kind.Ours && Store.shareCrashReports(ctx)) "$kept We've been told about this." else kept
                    state.talk = Talk.Problem(p.message, ours = p.kind == com.yveskwameh.sayd.Problems.Kind.Ours, note = note)
                }
                else -> state.talk = Talk.Problem("Something went wrong on our side, not yours. Try again in a moment.", ours = true)
            }
        }
    }

    fun restyle(m: String) {
        val res = state.talk as? Talk.Result ?: return
        val token = Store.token(ctx) ?: return
        state.pickMode(m)
        state.talk = Talk.Writing(m)
        scope.launch {
            val r: Any = withContext(Dispatchers.IO) { try { Dictation.restyle(ctx, token, res.raw, m) } catch (e: Exception) { e } }
            state.talk = if (r is Dictation.Result) {
                engine = r.engine
                Talk.Result(r.raw, r.text, r.mode, r.note)
            } else res.copy(note = "That style didn't go through. Here's the last version.")
        }
    }

    fun copyAndClose() {
        val res = state.talk as? Talk.Result ?: return
        val now = System.currentTimeMillis()
        state.copy(res.text)
        // Already in History since the words came back: it takes the style picked last, and says it was copied.
        if (talkEntry != 0L) Store.updateEntry(ctx, talkEntry, res.mode, res.text, "copied in Sayd", engine)
        else Store.add(ctx, Store.Entry(now, ctx.packageName, res.mode, res.raw, res.text, "copied in Sayd", engine, spokeSecs))
        if (state.firstTalk) Store.setSetupDone(ctx, true)
        state.refresh()
        state.justAdded = if (talkEntry != 0L) talkEntry else now
        talkEntry = 0L
        state.tab = Tab.Home
        state.talk = Talk.Closed
        state.toast = "Copied. Paste it anywhere"
    }

    /** Try again on a recording that didn't go through (History). Copies the words when they come back. */
    fun retryFailed(id: Long) {
        val token = Store.token(ctx) ?: run { state.toast = "Sign in first, then try again"; return }
        val rec = Recordings.get(ctx, id) ?: return
        val audio = rec.file ?: return
        state.retrying = state.retrying + id
        state.toast = if (rec.secs > 240) "Trying again. A long one takes a little while" else "Trying again"
        scope.launch {
            val r: Any = withContext(Dispatchers.IO) { try { Dictation.run(ctx, token, audio, rec.app) } catch (e: Exception) { e } }
            state.retrying = state.retrying - id
            if (r is Dictation.Result) {
                state.copy(r.text)
                val now = System.currentTimeMillis()
                Store.add(ctx, Store.Entry(now, rec.app, r.mode, r.raw, r.text, "copied after trying again", r.engine, rec.secs))
                Recordings.done(ctx, id, now)
                state.toast = "Copied. Paste it where you need it"
            } else if (r is Dictation.NothingHeard) {
                // It went through but no words came back. Kept, since it's still their recording: they can listen to
                // it or delete it.
                Recordings.fail(ctx, id, "No words came back")
                state.toast = "Sayd didn't catch any words in that one"
            } else if (r is ApiError) {
                Recordings.fail(ctx, id, (r.message ?: "Sayd's server didn't take it").take(80))
                state.toast = r.message ?: "Sayd's server didn't take it. Try again later"
            } else {
                Recordings.fail(ctx, id, if (com.yveskwameh.sayd.Problems.online(ctx)) "Sayd's side" else "No internet")
                state.toast = "It still didn't go through. Try again in a moment"
            }
            state.refresh()
        }
    }

    BackHandler(enabled = state.talk != Talk.Closed || state.detail != Detail.None || (state.screen == Screen.Main && state.tab != Tab.Home)) {
        when {
            state.talk != Talk.Closed -> cancelTalk()
            state.detail != Detail.None -> state.backDetail()
            else -> state.tab = Tab.Home
        }
    }

    val dark = when (state.appearance) {
        "light" -> false
        "dark" -> true
        else -> isSystemInDarkTheme()
    }
    val lightScreen = !dark && state.screen == Screen.Main && state.tab != Tab.History && state.talk == Talk.Closed
    SideEffect { host.lightBars(lightScreen) }

    val conf = androidx.compose.ui.platform.LocalConfiguration.current
    val landscape = conf.screenWidthDp > conf.screenHeightDp && conf.screenHeightDp < 520
    CompositionLocalProvider(LocalReduceMotion provides reduce, LocalSaydColors provides if (dark) DarkColors else LightColors, LocalLandscape provides landscape) {
        Box(Modifier.fillMaxSize().background(C.bg)) {
          // While the talk screen or a dialog is up, TalkBack only finds that, not the screen under it (18 Nov 2026 review).
          Box(Modifier.fillMaxSize().then(if (state.talk != Talk.Closed || state.confirm != null) Modifier.clearAndSetSemantics { } else Modifier)) {
            when (state.screen) {
                Screen.SignIn -> SignInScreen(onOpenUrl = { host.openUrl(it) }) { token, email ->
                    state.previewSignIn = false
                    Store.setToken(ctx, token, email)
                    // Every sign-in goes through setup, which shows only what's still off (startSetup).
                    Store.setSetupDone(ctx, false)
                    state.refresh(initial = true)
                }
                Screen.Setup -> SetupScreen(
                    state,
                    onMic = { host.requestMic { state.refresh(); state.advanceIfGranted() } },
                    onTyping = {
                        SaydLog.add("setup: agreed to the accessibility disclosure")
                        state.awaiting = 1
                        host.openAccessibility()
                    },
                    onBattery = {
                        state.awaiting = 2
                        host.requestBattery()
                    },
                    onSkip = { state.moveOn() },
                    onNext = { state.moveOn() },
                    onFirstTalk = { startTalk(first = true) },
                    onLater = {
                        Store.setSetupDone(ctx, true)
                        state.screen = Screen.Main
                        state.tab = Tab.Home
                    },
                )
                Screen.Main -> MainScreens(state, host, onTalk = { startTalk(first = false) }, onRetry = { retryFailed(it) })
            }
          }

            Flood(
                state,
                wave = { n -> recorder?.waveLevels(n) ?: FloatArray(n) },
                onCancel = { cancelTalk() },
                onDone = { finishTalk() },
                onRestyle = { restyle(it) },
                onCopyClose = { copyAndClose() },
                onAgain = { state.talk = Talk.Closed; startTalk(state.firstTalk) },
                onTellUs = {
                    state.talk = Talk.Closed
                    state.sheet = Sheet.Tell(com.yveskwameh.sayd.Feedback.Source.Failed, app = ctx.packageName)
                },
            )

            // The week question, at a success moment, only on Home with nothing else open (Feedback.kt).
            LaunchedEffect(state.screen, state.tab, state.talk, state.detail, state.history.size) {
                if (state.screen != Screen.Main || state.tab != Tab.Home || state.talk != Talk.Closed || state.detail != Detail.None) return@LaunchedEffect
                if (state.sheet != null || state.confirm != null || state.previewSignIn) return@LaunchedEffect
                // Let Home settle (and a dictation land) first.
                delay(1500)
                if (state.sheet != null || state.talk != Talk.Closed || state.tab != Tab.Home) return@LaunchedEffect
                val moment = withContext(Dispatchers.IO) { com.yveskwameh.sayd.Feedback.momentNow(ctx, state.stats.streak, state.isPro) }
                if (moment != null && state.sheet == null && state.talk == Talk.Closed) state.sheet = Sheet.Week(moment)
            }
            // Thumbs down in another app (BubbleService) opens Sayd on this sheet.
            LaunchedEffect(state.pendingSheet) {
                state.pendingSheet?.let { state.sheet = it; state.pendingSheet = null }
            }

            SheetHost(state, host)

            val toast = state.toast
            if (toast != null) {
                LaunchedEffect(toast) { delay(1800); state.toast = null }
                Box(
                    Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 24.dp, end = 24.dp, bottom = 104.dp)
                        .clip(RoundedCornerShape(50)).background(C.ink).padding(horizontal = 18.dp, vertical = 12.dp)
                        .semantics { liveRegion = LiveRegionMode.Polite },
                ) { Txt(toast, style = textStyle(14.sp, C.bg, FontWeight.Medium)) }
            }

            state.confirm?.let { req -> ConfirmDialog(req) { if (state.confirm == req) state.confirm = null } }
        }
    }
}

/** The top detail page and what its back button says, so a page keeps its label while it slides away. */
private data class DetailKey(val detail: Detail, val depth: Int, val backTo: String)

@Composable
private fun MainScreens(state: SaydState, host: Host, onTalk: () -> Unit, onRetry: (Long) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val histP = remember { Animatable(if (state.tab == Tab.History) 1f else 0f) }
    var historyShown by remember { mutableStateOf(state.tab == Tab.History) }
    var expanded by remember { mutableLongStateOf(0L) }
    val openSpec = smooth<Float>(560)
    val closeSpec = smooth<Float>(480)

    // Where History grows from, decided in the same frame as the tab change (never a frame late):
    // the history card when it opens from Home, the History button in the dock from any other tab.
    val histFromHome = remember { booleanArrayOf(state.tab == Tab.History) }
    val histOpens = remember { intArrayOf(0) }
    val seenTab = remember { arrayOf(state.tab) }
    if (state.tab != seenTab[0]) {
        if (state.tab == Tab.History) { histFromHome[0] = seenTab[0] == Tab.Home; histOpens[0]++ }
        seenTab[0] = state.tab
    }
    // History's rows are slow to build (about 95 ms on the S10e). Build them once, shortly after the app opens,
    // and keep them, instead of on every tap (Yves: the opening was choppy and cut off at the start).
    var historyBuilt by remember { mutableStateOf(state.tab == Tab.History) }
    LaunchedEffect(Unit) { delay(700); historyBuilt = true }
    var leavingToSettings by remember { mutableStateOf(false) }
    LaunchedEffect(state.tab) {
        if (state.tab == Tab.History) {
            historyShown = true
            leavingToSettings = false
            // The list (and Home under it) is built in the first frame, which is slow. Start the clock after it,
            // so the opening never skips its first frames (Yves: it "cuts off at the beginning").
            withFrameNanos { }
            withFrameNanos { }
            histP.animateTo(1f, openSpec)
        } else if (historyShown) {
            if (state.tab == Tab.Home) histP.animateTo(0f, closeSpec)
            else {
                // To Settings: History stays under Settings while it rises, then goes.
                leavingToSettings = true
                delay(450)
                histP.snapTo(0f)
            }
            historyShown = false
            leavingToSettings = false
            expanded = 0L
        }
    }

    // Back to Home from Settings: Settings slides down and away while Home settles down into place from just above
    // (Yves, 12 Nov 2026: returning Home should slide too). History already shrinks back into the history window.
    val homeIn = remember { Animatable(1f) }
    val prevTab = remember { arrayOf(state.tab) }
    val homeSpec = smooth<Float>(480)
    LaunchedEffect(state.tab) {
        val from = prevTab[0]
        prevTab[0] = state.tab
        if (state.tab == Tab.Home && from == Tab.Settings) {
            homeIn.snapTo(0f)
            homeIn.animateTo(1f, homeSpec)
        }
    }

    val actions = SettingsActions(
        strip = { host.openAccessibility() },
        duck = { Store.setDuck(ctx, !state.duck); state.duck = !state.duck },
        mic = { host.requestMic { state.refresh() } },
        battery = { host.requestBattery() },
        appearance = { Store.setAppearance(ctx, it); state.appearance = it },
        checkSetup = { state.closeDetails(); state.skipDone = false; state.setupStep = 0; state.screen = Screen.Setup },
        goPro = { host.openUrl("https://getsayd.xyz/pricing") },
        buyPro = { host.buyPro(it) },
        managePlay = { host.openUrl(com.yveskwameh.sayd.Billing.manageUrl()) },
        signOut = {
            val t = Store.token(ctx)
            Store.setToken(ctx, null, null)
            Account.forget()
            state.closeDetails()
            if (t != null) scope.launch(Dispatchers.IO) { Api.signOut(t) }
            state.refresh()
        },
        deleteAccount = { reason, note, done ->
            val t = Store.token(ctx)
            scope.launch(Dispatchers.IO) {
                val err = if (t == null) "You're not signed in, so there's no account to delete here." else try {
                    Api.deleteAccount(t, reason, note)
                    null
                } catch (e: ApiError) {
                    if (e.status == 401) null else e.message
                } catch (_: Exception) {
                    "Couldn't reach Sayd. Check your connection and try again."
                }
                launch(Dispatchers.Main) {
                    if (err != null) { done(err); return@launch }
                    // The server has already ended every session. History, Dictionary and settings stay on the phone.
                    Store.setToken(ctx, null, null)
                    Account.forget()
                    state.closeDetails()
                    state.refresh()
                    state.toast = "Your account is deleted"
                    done(null)
                }
            }
        },
        clearHistory = { Store.clearHistory(ctx); state.refresh(); state.toast = "History cleared" },
        keepRecordings = { days ->
            Recordings.setKeepDays(ctx, days)
            state.keepRecordings = days
            scope.launch { delay(600); state.refresh() }
        },
        deleteRecordings = {
            scope.launch {
                withContext(Dispatchers.IO) { Recordings.deleteDone(ctx) }
                state.refresh()
                state.toast = "Recordings deleted"
            }
        },
        saveDictionary = { Store.setDictionary(ctx, it); state.refresh(); state.toast = "Saved" },
        appStyle = { pkg, m -> Store.setAppStyle(ctx, pkg, m); state.refresh() },
        unhide = { Store.setTucked(ctx, it, false); state.refresh() },
        goal = { Store.setGoal(ctx, it); state.refresh() },
        micStyle = {
            // Corner and Beside are Pro. Free has the edge tab and the strip (debug builds have them all, for testing).
            if (!Store.freeMic(it) && !Store.proMic(ctx)) state.toast = "Corner and Beside come with Pro"
            else { Store.setMicStyle(ctx, it); state.micStyle = it; SaydLog.add("strip: mic style set to $it") }
        },
        shareCrashReports = {
            Store.setShareCrashReports(ctx, !state.shareCrashReports)
            state.shareCrashReports = !state.shareCrashReports
            com.yveskwameh.sayd.CrashReports.update(ctx)
        },
        shareUsage = {
            Store.setShareUsage(ctx, !state.shareUsage)
            state.shareUsage = !state.shareUsage
            com.yveskwameh.sayd.Analytics.update(ctx)
        },
        feedback = { source -> state.sheet = Sheet.Tell(source) },
        rate = { host.rateSayd() },
        update = { runUpdate(ctx, state) },
        sendTestReport = { com.yveskwameh.sayd.CrashReports.sendTest(ctx); state.toast = "Test report sent" },
    )

    // Decided in the same frame as the tab change, so Home and the history window never vanish for a frame.
    val historyOn = state.tab == Tab.History || historyShown
    // A page slid over the tabs hides them from TalkBack, so swiping never lands on a screen you can't see (18 Nov 2026 review).
    val under = if (state.detail != Detail.None) Modifier.clearAndSetSemantics { } else Modifier
    Box(Modifier.fillMaxSize()) {
        if (state.tab == Tab.Home || historyOn) {
            val density = androidx.compose.ui.platform.LocalDensity.current
            HomeScreen(
                state,
                onOpenHistory = { expanded = 0L; state.tab = Tab.History },
                onOpenEntry = { expanded = it; state.tab = Tab.History },
                onPlan = { state.openDetail(Detail.Account) },
                onDetail = { state.openDetail(it) },
                modifier = Modifier.graphicsLayer {
                    val p = homeIn.value
                    translationY = (1f - p) * with(density) { -32.dp.toPx() }
                    alpha = 0.4f + 0.6f * p
                }.then(under),
            )
        }
        if (historyOn || historyBuilt) {
            HistoryLayer(
                state, progress = { histP.value }, expanded = expanded,
                fromHome = histFromHome[0],
                visible = historyOn,
                openCount = histOpens[0],
                // Above Settings while it opens or shows, under Settings while Settings rises over it.
                modifier = Modifier.zIndex(if (leavingToSettings || state.tab == Tab.Settings) 0.5f else 2f).then(under),
                onToggle = { expanded = if (expanded == it) 0L else it },
                onRetry = onRetry,
                onDeleteFailed = { id -> Recordings.delete(ctx, id); state.refresh(); state.toast = "Recording deleted" },
                onDelete = { time -> Store.removeEntry(ctx, time); expanded = 0L; state.refresh(); state.toast = "Deleted" },
            )
        }
        // To History, Settings stays put under History as it grows, then goes. To Home it slides down and away.
        val settingsExit = if (state.tab == Tab.History) fadeOut(androidx.compose.animation.core.tween(1, delayMillis = 600))
            else slideOutVertically(smooth(480)) { it }
        AnimatedVisibility(
            state.tab == Tab.Settings,
            modifier = Modifier.zIndex(1f).then(under),
            enter = fadeIn(smooth(300)) + slideInVertically(smooth(420)) { it / 14 },
            exit = settingsExit,
        ) {
            SettingsScreen(state, actions, onDetail = { state.openDetail(it) })
        }

        val pickTab: (Tab) -> Unit = {
            state.closeDetails()
            if (it == Tab.History) expanded = 0L
            state.tab = it
        }
        if (LocalLandscape.current) {
            // On its side: the tabs and the mic stand in a rail on the left, under the thumb, with the mic last
            // and biggest so it's the easiest thing to reach. The screen's full height stays for content.
            androidx.compose.foundation.layout.Column(
                // The camera hole's safe area comes first, then the rail's own width, so the rail is never squeezed.
                Modifier.zIndex(3f).align(Alignment.CenterStart).fillMaxHeight().then(under)
                    .windowInsetsPadding(androidx.compose.foundation.layout.WindowInsets.safeDrawing.only(
                        androidx.compose.foundation.layout.WindowInsetsSides.Start + androidx.compose.foundation.layout.WindowInsetsSides.Vertical))
                    .width(RailWidth)
                    .padding(start = 12.dp, top = 8.dp, bottom = 8.dp),
                verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Rail(state.tab, Modifier.onGloballyPositioned { state.dockBounds = it.boundsInRoot() }, pickTab)
                Spacer(Modifier.height(12.dp))
                MicButton(
                    onDark = state.tab == Tab.History,
                    modifier = Modifier.onGloballyPositioned { state.micCenter = it.boundsInRoot().center },
                    onClick = onTalk,
                )
            }
        } else {
            Row(
                Modifier.zIndex(3f).align(Alignment.BottomCenter).fillMaxWidth().then(under).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Dock(state.tab, Modifier.weight(1f).onGloballyPositioned { state.dockBounds = it.boundsInRoot() }, pickTab)
                Spacer(Modifier.width(12.dp))
                MicButton(
                    onDark = state.tab == Tab.History,
                    modifier = Modifier.onGloballyPositioned { state.micCenter = it.boundsInRoot().center },
                    onClick = onTalk,
                )
            }
        }

        val depth = state.details.size
        val backTo = if (depth > 1) detailTitle(state.details[depth - 2]) else when (state.tab) {
            Tab.Home -> "Home"; Tab.History -> "History"; Tab.Settings -> "Settings"
        }
        var last by remember { mutableStateOf(DetailKey(Detail.None, 0, "")) }
        if (state.detail != Detail.None) last = DetailKey(state.detail, depth, backTo)
        val inSpec = smooth<androidx.compose.ui.unit.IntOffset>(420)
        val outSpec = smooth<androidx.compose.ui.unit.IntOffset>(320)
        AnimatedVisibility(
            state.detail != Detail.None,
            modifier = Modifier.zIndex(4f),
            enter = slideInHorizontally(inSpec) { it } + fadeIn(smooth(200)),
            exit = slideOutHorizontally(outSpec) { it },
        ) {
            // One page to the next (General to Hidden in) slides sideways too, and back the other way.
            androidx.compose.animation.AnimatedContent(
                last,
                transitionSpec = {
                    if (targetState.depth >= initialState.depth) {
                        slideInHorizontally(inSpec) { it } togetherWith slideOutHorizontally(outSpec) { -it / 4 }
                    } else {
                        // The page leaving stays on top as it slides away, so the one under it is never see-through.
                        (slideInHorizontally(inSpec) { -it / 4 } togetherWith slideOutHorizontally(outSpec) { it }).apply { targetContentZIndex = -1f }
                    }
                },
                contentKey = { it.detail to it.depth },
                label = "detail",
            ) { key ->
                DetailScreen(state, key.detail, key.backTo, actions, onBack = { state.backDetail() }, onOpen = { state.openDetail(it) })
            }
        }
    }
}
