package com.yveskwameh.sayd.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
fun HomeScreen(state: SaydState, onOpenHistory: () -> Unit, onOpenEntry: (Long) -> Unit, onPlan: () -> Unit) {
    Column(
        Modifier.fillMaxSize().background(C.bg).verticalScroll(rememberScrollState()).statusBarsPadding().padding(horizontal = 16.dp),
    ) {
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Wordmark(C.ink, 20.dp)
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
        Spacer(Modifier.height(120.dp))
    }
}

/** The tape window. Its exact bounds are what History grows out of. */
@Composable
fun TapeCard(state: SaydState, modifier: Modifier = Modifier, onOpen: () -> Unit) {
    Box(
        modifier
            .fillMaxWidth()
            .height(132.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(C.hero)
            .semantics { contentDescription = "Your tape. Open History, ${state.history.size} dictations" }
            .tap(scale = 0.98f, onClick = onOpen)
            .padding(horizontal = 20.dp, vertical = 18.dp),
    ) { TapePeek(state) }
}

/** What the tape window shows: a row of word blocks per recent dictation. Also drawn inside History while it grows. */
@Composable
fun TapePeek(state: SaydState) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Label("Your tape", color = C.heroAccent)
            Spacer(Modifier.weight(1f))
            Hi(R.drawable.hi_arrow_up_right, C.onHeroMuted, 18.dp)
        }
        Spacer(Modifier.height(14.dp))
        val rows = state.history.take(4).map { blocksFor(it.text) }
        val shown = if (rows.isEmpty()) listOf(
            listOf(22f to false, 34f to true, 12f to false, 40f to false, 18f to false),
            listOf(30f to false, 16f to false, 44f to true, 20f to false),
            listOf(18f to true, 36f to false, 24f to false, 30f to false),
        ) else rows
        Column(verticalArrangement = Arrangement.spacedBy(11.dp)) {
            shown.forEachIndexed { i, b ->
                val isNew = i == 0 && state.justAdded != 0L && state.history.firstOrNull()?.time == state.justAdded
                val reduce = LocalReduceMotion.current
                val grow = remember(state.justAdded, i) { Animatable(if (isNew) 0f else 1f) }
                LaunchedEffect(state.justAdded, i) { if (isNew) { kotlinx.coroutines.delay(450); grow.animateTo(1f, if (reduce) androidx.compose.animation.core.snap<Float>() else androidx.compose.animation.core.tween<Float>(600)) } }
                WordRow(b, modifier = Modifier.graphicsLayer { scaleX = grow.value; alpha = grow.value; transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0f, 0.5f) })
            }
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

fun time(ms: Long): String {
    val now = System.currentTimeMillis()
    return when {
        now - ms < 60_000 -> "Now"
        now - ms < 20 * 3600_000L -> SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(ms))
        else -> SimpleDateFormat("d MMM", Locale.getDefault()).format(Date(ms))
    }
}

