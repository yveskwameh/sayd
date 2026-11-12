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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.Store
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Home (design D): this week's words, A's tape window, the style pill and B's Recent stack. */
@Composable
fun HomeScreen(state: SaydState, onOpenHistory: () -> Unit, onOpenEntry: (Long) -> Unit, onPlan: () -> Unit, onDetail: (Detail) -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxSize().background(C.bg).statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
    ) {
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Wordmark(C.ink, 24.dp)
            Spacer(Modifier.weight(1f))
            Box(
                Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(50)).background(C.accentSoft).tap(label = "See your plan", onClick = onPlan).padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) { Txt(if (state.isPro) state.planTitle else "Free plan", style = textStyle(13.sp, C.accentText, FontWeight.SemiBold)) }
        }

        Column(Modifier.padding(start = 4.dp, top = 16.dp)) {
            Label("This week")
            Row(verticalAlignment = Alignment.Bottom) {
                Txt("%,d".format(state.weekWords()), style = textStyle(52.sp, C.ink, serif = true, lineHeight = 56.sp))
                Txt("words said", Modifier.padding(start = 10.dp, bottom = 10.dp), textStyle(14.sp, C.muted))
            }
            if (!state.isPro) Txt("%,d cloud words left this week on Free".format(state.cloudLeft), style = textStyle(13.sp, C.muted))
        }

        Spacer(Modifier.height(18.dp))
        TapeCard(state, Modifier.onGloballyPositioned { state.tapeBounds = it.boundsInRoot() }, onOpenHistory)

        Spacer(Modifier.height(20.dp))
        Label("Sayd writes in", Modifier.padding(start = 4.dp, bottom = 8.dp))
        StylePill(state.mode) { state.pickMode(it) }

        Spacer(Modifier.height(22.dp))
        RecentStack(state, onOpenEntry)

        // The desktop's right column, stacked: streak, this week, progress, then Dictionary and History.
        Spacer(Modifier.height(28.dp))
        StreakCard(state.stats)
        Spacer(Modifier.height(12.dp))
        WeekCard(state.stats) { onDetail(Detail.Progress) }
        Spacer(Modifier.height(12.dp))
        ProgressCard(state.stats) { onDetail(Detail.Progress) }
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            NavTile(R.drawable.hi_dictionary, "Dictionary", "%,d words".format(state.dictionary.size)) { onDetail(Detail.Dictionary) }
            NavTile(R.drawable.hi_history, "History", "%,d dictations".format(state.history.size), onOpenHistory)
        }
        Spacer(Modifier.height(120.dp))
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
            Txt(latest.text.replace('\n', ' '), Modifier.padding(top = 12.dp), textStyle(16.sp, C.onHero, lineHeight = 22.sp), maxLines = 1)
            Txt(
                "${state.appName(latest.app)} · ${time(latest.time)} · ${pillTitle(latest.mode)}",
                Modifier.padding(top = 2.dp), textStyle(12.5.sp, C.onHeroMuted), maxLines = 1,
            )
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
            Txt("What you say lands here. Tap the mic and talk, or use the strip in any app.", style = textStyle(14.sp, C.muted, lineHeight = 20.sp))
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
private fun StreakCard(stats: Stats) {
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
            if (stats.bestStreak > 0) Txt("Best ${stats.bestStreak}", style = textStyle(13.sp, C.muted))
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
    }
}

/** The desktop's This week card: time saved, pace and apps. Progress opens the Progress page. */
@Composable
private fun WeekCard(stats: Stats, onProgress: () -> Unit) {
    val w = stats.summary()
    Column(Modifier.fillMaxWidth().surfaceCard(22.dp).padding(start = 16.dp, end = 8.dp, top = 6.dp, bottom = 16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_chart, C.ink, 20.dp)
            Txt("This week", Modifier.padding(start = 8.dp).weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
            Row(
                Modifier.heightIn(min = 48.dp).tap(label = "Open Progress", onClick = onProgress).padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Txt("Progress", style = textStyle(13.5.sp, C.accentText, FontWeight.SemiBold))
                Hi(R.drawable.hi_arrow, C.accentText, 16.dp, Modifier.padding(start = 4.dp))
            }
        }
        Row(Modifier.padding(end = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MiniStat(Stats.duration(w.savedMinutes), "saved")
            // Words a minute only once real speaking times exist. Before that it would only be the estimate.
            if (w.measured) MiniStat("${w.pace}", "words a minute")
            else MiniStat("${w.count}", if (w.count == 1) "dictation" else "dictations")
            MiniStat("${w.apps}", if (w.apps == 1) "app" else "apps")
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

/** Level and XP, on the deep green like the plan card. Opens Progress. */
@Composable
private fun ProgressCard(stats: Stats, onOpen: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().card(C.hero, 22.dp)
            .semantics(mergeDescendants = true) { contentDescription = "Level ${stats.level}, ${stats.levelTitle}. ${stats.xpToNext} XP to the next level. Opens Progress" }
            .tap(scale = 0.98f, onClick = onOpen).padding(16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_crown, C.heroAccent, 20.dp)
            Txt("Progress", Modifier.padding(start = 8.dp).weight(1f), textStyle(15.sp, C.onHero, FontWeight.SemiBold))
            Hi(R.drawable.hi_arrow, C.onHeroMuted, 18.dp)
        }
        Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.Bottom) {
            Txt("Level ${stats.level}", style = textStyle(30.sp, C.onHero, serif = true, lineHeight = 34.sp))
            Txt(stats.levelTitle, Modifier.padding(start = 10.dp, bottom = 4.dp), textStyle(14.sp, C.onHeroMuted))
        }
        Bar(stats.levelProgress, C.heroFaint, C.heroAccent, Modifier.padding(top = 12.dp))
        Txt("%,d XP to level %d".format(stats.xpToNext, stats.level + 1), Modifier.padding(top = 8.dp), textStyle(12.5.sp, C.onHeroMuted))
    }
}

/** A thin rounded progress bar. */
@Composable
fun Bar(progress: Float, track: Color, fill: Color, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)).background(track)) {
        if (progress > 0f) Box(Modifier.fillMaxWidth(progress.coerceIn(0.02f, 1f)).height(6.dp).clip(RoundedCornerShape(50)).background(fill))
    }
}
