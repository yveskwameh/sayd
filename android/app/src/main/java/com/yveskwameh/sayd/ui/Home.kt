package com.yveskwameh.sayd.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.Store
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Home (design D, tightened with Yves on 12 Nov 2026): this week's words with saved time, dictations and apps under them,
 * the history card, the style pill, Recent, the streak card (with level), and Dictionary as one row.
 * On its side the phone gets two columns, so nothing important sits below the fold.
 */
@Composable
fun HomeScreen(state: SaydState, onOpenHistory: () -> Unit, onOpenEntry: (Long) -> Unit, onPlan: () -> Unit, onDetail: (Detail) -> Unit, modifier: Modifier = Modifier) {
    val land = LocalLandscape.current
    Column(
        modifier.fillMaxSize().background(C.bg).statusBarsPadding().verticalScroll(rememberScrollState())
            .contentStart().padding(end = 16.dp),
    ) {
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Wordmark(C.ink, 24.dp)
            Spacer(Modifier.weight(1f))
            Box(
                Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(50)).background(C.accentSoft).tap(label = "See your plan", onClick = onPlan).padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) { Txt(if (state.isPro) state.planTitle else "Free plan", style = textStyle(13.sp, C.accentText, FontWeight.SemiBold)) }
        }
        UpdateCard(state)
        PlayUpdateBar(state)
        HealthCard(state)
        if (land) {
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1f)) {
                    WeekBlock(state) { onDetail(Detail.Progress) }
                    // The style comes before the history card on its side, so it's on the first screen.
                    Spacer(Modifier.height(16.dp))
                    Label("Sayd writes in", Modifier.padding(start = 4.dp, bottom = 8.dp))
                    StylePill(state.mode) { state.pickMode(it) }
                    Spacer(Modifier.height(18.dp))
                    TapeCard(state, Modifier.onGloballyPositioned { state.tapeBounds = it.boundsInRoot() }, onOpenHistory)
                }
                Column(Modifier.weight(1f)) {
                    RecentStack(state, onOpenEntry)
                    Spacer(Modifier.height(20.dp))
                    StreakCard(state.stats) { onDetail(Detail.Progress) }
                    Spacer(Modifier.height(12.dp))
                    DictionaryRow(state) { onDetail(Detail.Dictionary) }
                }
            }
            Spacer(Modifier.height(24.dp))
        } else {
            Spacer(Modifier.height(16.dp))
            WeekBlock(state) { onDetail(Detail.Progress) }
            Spacer(Modifier.height(18.dp))
            TapeCard(state, Modifier.onGloballyPositioned { state.tapeBounds = it.boundsInRoot() }, onOpenHistory)
            Spacer(Modifier.height(20.dp))
            Label("Sayd writes in", Modifier.padding(start = 4.dp, bottom = 8.dp))
            StylePill(state.mode) { state.pickMode(it) }
            Spacer(Modifier.height(22.dp))
            RecentStack(state, onOpenEntry)
            Spacer(Modifier.height(28.dp))
            StreakCard(state.stats) { onDetail(Detail.Progress) }
            Spacer(Modifier.height(12.dp))
            DictionaryRow(state) { onDetail(Detail.Dictionary) }
            Spacer(Modifier.height(120.dp))
        }
    }
}

/** This week: the big number, then time saved, dictations (or words a minute) and apps, with Progress. */
@Composable
private fun WeekBlock(state: SaydState, onProgress: () -> Unit) {
    val w = state.stats.summary()
    Column(Modifier.padding(start = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Label("This week", Modifier.weight(1f))
            Row(
                Modifier.heightIn(min = 48.dp).tap(label = "Open Progress", onClick = onProgress).padding(start = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Txt("Progress", style = textStyle(13.5.sp, C.accentText, FontWeight.SemiBold))
                Hi(R.drawable.hi_arrow, C.accentText, 16.dp, Modifier.padding(start = 4.dp))
            }
        }
        Row(verticalAlignment = Alignment.Bottom) {
            Txt("%,d".format(state.weekWords()), style = textStyle(52.sp, C.ink, serif = true, lineHeight = 56.sp))
            Txt("words said", Modifier.padding(start = 10.dp, bottom = 10.dp), textStyle(14.sp, C.muted))
        }
        if (!state.isPro) Txt("%,d cloud words left this week on Free".format(state.cloudLeft), style = textStyle(13.sp, C.muted))
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MiniStat(Stats.duration(w.savedMinutes), "saved")
            // Words a minute only once real speaking times exist. Before that it would only be the estimate.
            if (w.measured) MiniStat("${w.pace}", "words/min")
            else MiniStat("${w.count}", if (w.count == 1) "dictation" else "dictations")
            MiniStat("${w.apps}", if (w.apps == 1) "app" else "apps")
        }
    }
}

/** Dictionary as one row: what it is, how many words, and it opens the page. */
@Composable
private fun DictionaryRow(state: SaydState, onOpen: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 64.dp).surfaceCard(20.dp).tap(label = "Open Dictionary", scale = 0.98f, onClick = onOpen).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(C.accentSoft), contentAlignment = Alignment.Center) {
            Hi(R.drawable.hi_dictionary, C.accentText, 19.dp)
        }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Txt("Dictionary", style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
            val n = state.dictionary.size
            Txt(if (n == 0) "Add names Sayd should spell your way" else "%,d %s Sayd spells your way".format(n, if (n == 1) "word" else "words"), style = textStyle(13.sp, C.muted))
        }
        Hi(R.drawable.hi_arrow, C.muted, 18.dp)
    }
}

/** The history window (A's tape). Its exact bounds are what History grows out of. */
@Composable
fun TapeCard(state: SaydState, modifier: Modifier = Modifier, onOpen: () -> Unit) {
    Box(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(28.dp))
            .background(C.hero)
            .semantics(mergeDescendants = true) { contentDescription = "Your history, ${state.history.size} dictations. Opens History" }
            .tap(scale = 0.98f, onClick = onOpen)
            .padding(horizontal = 20.dp, vertical = 18.dp),
    ) { TapePeek(state) }
}

/**
 * What the history window shows: what it is, your latest dictation, a row of word blocks per recent one and a count.
 * Also drawn inside History while it grows, so the opening is seamless.
 */
@Composable
fun TapePeek(state: SaydState) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_history, C.heroAccent, 18.dp)
            Label("Your history", Modifier.padding(start = 8.dp), color = C.heroAccent)
            Spacer(Modifier.weight(1f))
            Txt("See all", style = textStyle(13.sp, C.onHeroMuted, FontWeight.SemiBold))
            Hi(R.drawable.hi_arrow, C.onHeroMuted, 16.dp, Modifier.padding(start = 4.dp))
        }
        val latest = state.history.firstOrNull()
        if (latest == null) {
            Txt(
                "Everything you say lands here, next to what Sayd wrote.",
                Modifier.padding(top = 12.dp), textStyle(15.sp, C.onHero, lineHeight = 21.sp),
            )
        } else {
            val today = Stats.dayStart(System.currentTimeMillis())
            val todays = state.history.filter { Stats.dayStart(it.time) == today }
            val apps = todays.map { state.appName(it.app) }.distinct()
            Txt(
                when (todays.size) { 0 -> "Nothing yet today"; 1 -> "1 dictation today"; else -> "${todays.size} dictations today" },
                Modifier.padding(top = 12.dp), textStyle(16.sp, C.onHero, lineHeight = 22.sp), maxLines = 1,
            )
            // At most two app names, then a count, so the line never runs out of room.
            val where = when {
                apps.isEmpty() -> "Last one ${time(latest.time)} in ${state.appName(latest.app)}"
                apps.size <= 2 -> "In ${andList(apps)}. Last at ${time(latest.time)}"
                else -> "In ${apps[0]}, ${apps[1]} and ${apps.size - 2} more. Last at ${time(latest.time)}"
            }
            Txt(where, Modifier.padding(top = 2.dp), textStyle(12.5.sp, C.onHeroMuted), maxLines = 1)
        }
        Spacer(Modifier.height(14.dp))
        val rows = state.history.take(3).map { blocksFor(it.text) }
        val shown = if (rows.isEmpty()) listOf(
            listOf(22f to false, 34f to true, 12f to false, 40f to false, 18f to false),
            listOf(30f to false, 16f to false, 44f to true, 20f to false),
        ) else rows
        Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
            shown.forEachIndexed { i, b ->
                val isNew = i == 0 && state.justAdded != 0L && state.history.firstOrNull()?.time == state.justAdded
                val reduce = LocalReduceMotion.current
                val grow = remember(state.justAdded, i) { Animatable(if (isNew) 0f else 1f) }
                LaunchedEffect(state.justAdded, i) { if (isNew) { kotlinx.coroutines.delay(450); grow.animateTo(1f, if (reduce) androidx.compose.animation.core.snap<Float>() else androidx.compose.animation.core.tween<Float>(600)) } }
                WordRow(b, modifier = Modifier.graphicsLayer { scaleX = grow.value; alpha = grow.value; transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0f, 0.5f) })
            }
        }
        if (state.history.isNotEmpty()) {
            val n = state.history.size
            Txt(
                "%,d %s · %,d words in all".format(n, if (n == 1) "dictation" else "dictations", state.stats.totalWords),
                Modifier.padding(top = 14.dp), textStyle(12.5.sp, C.onHeroMuted),
            )
        }
    }
}

/** B's Recent: three cards that stack or spread out. A dictation that just landed drops onto the top. */
@Composable
private fun RecentStack(state: SaydState, onOpen: (Long) -> Unit) {
    // Stacked by default; the person spreads it out when they want (Yves, 12 Nov 2026).
    var spread by remember { mutableStateOf(false) }
    val items = state.history.take(3)
    val landed = state.justAdded != 0L && items.firstOrNull()?.time == state.justAdded
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Label(if (landed && state.history.size == 1) "Your first one is on top" else "Recent")
        Spacer(Modifier.weight(1f))
        if (items.size > 1) TextLink(if (spread) "Stack" else "Spread out") { spread = !spread }
    }
    if (items.isEmpty()) {
        Box(Modifier.fillMaxWidth().padding(top = 8.dp).card(C.sunken).padding(18.dp)) {
            Txt("What you say lands here. Tap the mic and talk, or use Sayd's tab in any app.", style = textStyle(14.sp, C.muted, lineHeight = 20.sp))
        }
        return
    }
    val h by animateDpAsState(if (spread) (items.size * 82).dp else 100.dp, springy(0.85f, 300f), label = "fan")
    val fills = listOf(C.surface, C.accentSoft, C.sunken)
    val dropSpec = springy<Float>(0.6f, 260f)
    Box(Modifier.fillMaxWidth().height(h).padding(top = 8.dp)) {
        items.forEachIndexed { i, e ->
            val y by animateFloatAsState(if (spread) i * 82f else i * 12f, springy(0.75f, 300f), label = "y$i")
            val s by animateFloatAsState(if (spread) 1f else 1f - i * 0.05f, springy(0.75f, 300f), label = "s$i")
            val drop = remember(state.justAdded) { Animatable(if (i == 0 && landed) 0f else 1f) }
            LaunchedEffect(state.justAdded) { if (i == 0 && landed) { kotlinx.coroutines.delay(350); drop.animateTo(1f, dropSpec) } }
            Column(
                Modifier
                    .zIndex((3 - i).toFloat())
                    .fillMaxWidth()
                    .height(74.dp)
                    .graphicsLayer {
                        translationY = (y - (1f - drop.value) * 36f) * density
                        scaleX = s; scaleY = s
                        alpha = drop.value
                    }
                    .card(fills[i])
                    .tap(label = "Open in History", scale = 0.98f) { onOpen(e.time) }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                Txt("${state.appName(e.app)} · ${time(e.time)} · ${pillTitle(e.mode)}", style = textStyle(12.5.sp, C.muted))
                Txt(e.text.lineSequence().first(), Modifier.padding(top = 3.dp), textStyle(15.sp, C.ink), maxLines = 1)
            }
        }
    }
}

// One of each, made once. Building a date formatter is slow, and History used to build several per row per frame.
private val clockFormat = SimpleDateFormat("HH:mm", Locale.getDefault())
private val shortDayFormat = SimpleDateFormat("d MMM", Locale.getDefault())
internal val longDayFormat = SimpleDateFormat("EEEE d MMMM", Locale.getDefault())

/** Only called on the main thread, so the shared formatters are safe. */
fun time(ms: Long): String {
    val now = System.currentTimeMillis()
    return when {
        now - ms < 60_000 -> "Now"
        now - ms < 20 * 3600_000L -> clockFormat.format(Date(ms))
        else -> shortDayFormat.format(Date(ms))
    }
}


/** The desktop's streak card: days in a row, this week's days, and today's goal. */
@Composable
private fun StreakCard(stats: Stats, onProgress: () -> Unit) {
    val streak = stats.streak
    val today = Stats.dayStart(System.currentTimeMillis())
    val pct = (stats.goalProgress * 100).toInt()
    Column(
        Modifier.fillMaxWidth().surfaceCard(22.dp).padding(16.dp).semantics(mergeDescendants = true) {
            contentDescription = (if (streak > 0) "$streak-day streak. " else "No streak yet. ") +
                "Best ${stats.bestStreak} days. ${stats.wordsToday} of ${stats.goal} words today."
        },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_fire, C.fire, 20.dp)
            Txt(if (streak > 0) "$streak-day streak" else "Start your streak", Modifier.padding(start = 8.dp).weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
            if (stats.bestStreak > 0) Txt("Best ${stats.bestStreak} ${if (stats.bestStreak == 1) "day" else "days"}", style = textStyle(13.sp, C.muted))
        }
        Row(Modifier.padding(top = 14.dp)) {
            stats.week().forEachIndexed { i, day ->
                val words = stats.wordsOn(day)
                val isToday = day == today
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(if (words > 0) C.accent else C.sunken),
                        contentAlignment = Alignment.Center,
                    ) {
                        when {
                            words > 0 -> Hi(R.drawable.hi_check, C.onAccent, 17.dp)
                            isToday -> Hi(R.drawable.hi_fire, C.fire, 17.dp)
                            day > today -> Hi(R.drawable.hi_lock, C.muted, 15.dp)
                        }
                    }
                    Txt(
                        listOf("M", "T", "W", "T", "F", "S", "S")[i], Modifier.padding(top = 5.dp),
                        textStyle(11.5.sp, if (isToday) C.ink else C.muted, if (isToday) FontWeight.SemiBold else FontWeight.Normal),
                    )
                }
            }
        }
        Box(Modifier.padding(vertical = 14.dp).fillMaxWidth().height(1.dp).background(C.line))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(11.dp)).background(C.accentSoft), contentAlignment = Alignment.Center) {
                Hi(R.drawable.hi_trophy, C.accentText, 20.dp)
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Txt("Hit your daily goal", style = textStyle(13.5.sp, C.ink, FontWeight.SemiBold))
                Bar(stats.goalProgress, C.sunken, C.accent, Modifier.padding(top = 7.dp))
            }
            Txt("$pct%", style = textStyle(13.sp, C.muted))
        }
        Box(Modifier.padding(vertical = 12.dp).fillMaxWidth().height(1.dp).background(C.line))
        // Level, folded in from the old Progress card. The whole row opens Progress.
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                .semantics(mergeDescendants = true) { contentDescription = "Level ${stats.level}, ${stats.levelTitle}. ${stats.xpToNext} XP to the next level. Opens Progress" }
                .tap(scale = 0.98f, onClick = onProgress),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(11.dp)).background(C.accentSoft), contentAlignment = Alignment.Center) {
                Hi(R.drawable.hi_crown, C.accentText, 20.dp)
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Txt("Level ${stats.level} · ${stats.levelTitle}", style = textStyle(13.5.sp, C.ink, FontWeight.SemiBold))
                Bar(stats.levelProgress, C.sunken, C.accent, Modifier.padding(top = 7.dp))
            }
            Txt("%,d XP to go".format(stats.xpToNext), style = textStyle(13.sp, C.muted))
            Hi(R.drawable.hi_arrow, C.muted, 16.dp, Modifier.padding(start = 4.dp))
        }
    }
}

@Composable
private fun RowScope.MiniStat(value: String, label: String) {
    Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(C.sunken).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Txt(value, style = textStyle(18.sp, C.ink, FontWeight.SemiBold), maxLines = 1)
        Txt(label, style = textStyle(12.sp, C.muted), maxLines = 1)
    }
}

/** A thin rounded progress bar. */
@Composable
fun Bar(progress: Float, track: Color, fill: Color, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)).background(track)) {
        if (progress > 0f) Box(Modifier.fillMaxWidth(progress.coerceIn(0.02f, 1f)).height(6.dp).clip(RoundedCornerShape(50)).background(fill))
    }
}

/** "WhatsApp", "WhatsApp and Chrome", "WhatsApp, Chrome and Gmail". */
private fun andList(items: List<String>) = when (items.size) {
    0 -> ""
    1 -> items[0]
    else -> items.dropLast(1).joinToString(", ") + " and " + items.last()
}

/**
 * "Sayd 0.0.5 is ready" with Update, like the Mac's update card. Only when an update has downloaded and checked out.
 * An important or required update says so.
 */
@Composable
private fun UpdateCard(state: SaydState) {
    state.updates // redraws when the updater changes
    val u = com.yveskwameh.sayd.Updates
    if (u.state != com.yveskwameh.sayd.Updates.State.Ready && u.state != com.yveskwameh.sayd.Updates.State.Installing) return
    val ctx = androidx.compose.ui.platform.LocalContext.current
    Row(
        Modifier.padding(top = 14.dp).fillMaxWidth().card(C.hero, 22.dp).padding(start = 16.dp, end = 10.dp, top = 12.dp, bottom = 12.dp)
            .semantics(mergeDescendants = true) { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Txt(
                if (u.required) "Update Sayd to keep dictating" else "Sayd ${u.newVersion} is ready",
                style = textStyle(15.sp, C.onHero, FontWeight.SemiBold),
            )
            Txt(
                if (u.state == com.yveskwameh.sayd.Updates.State.Installing) "Updating. Sayd opens again in a moment."
                else u.notes.ifBlank { if (u.important) "An important update." else "Takes a few seconds." },
                Modifier.padding(top = 2.dp), textStyle(13.sp, C.onHeroMuted, lineHeight = 18.sp), maxLines = 2,
            )
        }
        if (u.state == com.yveskwameh.sayd.Updates.State.Ready) {
            PrimaryButton("Update", fill = C.heroAccent, ink = C.onHeroAccent) { runUpdate(ctx, state) }
        }
    }
}

/**
 * U2 (Yves, 20 Nov 2026): one slim line when Google Play has downloaded an update. Restart installs it and Google
 * opens Sayd again. Play build only (PlayUpdates.kt).
 */
@Composable
private fun PlayUpdateBar(state: SaydState) {
    state.updates // redraws when the updater changes
    if (com.yveskwameh.sayd.PlayUpdates.state != com.yveskwameh.sayd.PlayUpdates.State.Ready) return
    Row(
        Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(50)).background(C.accentSoft)
            .padding(start = 16.dp, end = 6.dp, top = 6.dp, bottom = 6.dp)
            .semantics(mergeDescendants = true) { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Txt("A new version of Sayd is ready", Modifier.weight(1f), textStyle(13.5.sp, C.accentText, FontWeight.SemiBold), maxLines = 1)
        Box(
            Modifier.heightIn(min = 40.dp).clip(RoundedCornerShape(50)).background(C.accent)
                .tap(label = "Restart to update Sayd") { com.yveskwameh.sayd.PlayUpdates.restart() }
                .padding(horizontal = 16.dp),
            contentAlignment = Alignment.Center,
        ) { Txt("Restart", style = textStyle(13.5.sp, C.onAccent, FontWeight.SemiBold)) }
    }
}

/** Checks, or installs when an update is ready. The first install asks Android for "Install unknown apps". */
fun runUpdate(ctx: android.content.Context, state: SaydState) {
    val u = com.yveskwameh.sayd.Updates
    if (u.state == com.yveskwameh.sayd.Updates.State.Ready) {
        u.install(ctx) { ask ->
            state.toast = "Allow Sayd to install its updates, then tap Update again"
            ctx.startActivity(ask.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    } else u.check(ctx)
}

/**
 * When something Sayd needs turns off (Android sometimes switches off accessibility apps after an update), one card
 * says what and fixes it. Turn on opens setup with only the missing cards, so the Accessibility disclosure is
 * always shown before Android's settings.
 */
@Composable
private fun HealthCard(state: SaydState) {
    val missing = state.missing
    if (missing.isEmpty()) return
    val (title, sub) = when (missing.first()) {
        0 -> "The microphone is off" to "Sayd can't hear you until it's allowed."
        1 -> "Typing is off" to "Sayd's tab in other apps is gone until it's back on."
        else -> "Sayd may be stopped in the background" to "Android can close it to save battery."
    }
    Row(
        Modifier.padding(top = 14.dp).fillMaxWidth().surfaceCard(22.dp).padding(start = 16.dp, end = 10.dp, top = 12.dp, bottom = 12.dp)
            .semantics(mergeDescendants = true) { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(C.accentSoft), contentAlignment = Alignment.Center) {
            Hi(R.drawable.hi_alert, C.accentText, 19.dp)
        }
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Txt(if (missing.size > 1) "$title, and ${missing.size - 1} more" else title, style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
            Txt(sub, Modifier.padding(top = 2.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp))
        }
        PrimaryButton("Turn on") { state.startSetup() }
    }
}
