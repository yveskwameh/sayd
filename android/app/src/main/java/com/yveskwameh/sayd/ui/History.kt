package com.yveskwameh.sayd.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.statusBars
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.Store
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
    onToggle: (Long) -> Unit,
    onRetry: () -> Unit,
    onDeleteFailed: () -> Unit,
) {
    val density = LocalDensity.current
    val corner = with(density) { 28.dp.toPx() }
    Box(
        Modifier
            .fillMaxSize()
            .drawWithContent {
                val p = progress()
                val from = if (state.tapeBounds == Rect.Zero) Rect(0f, size.height * 0.3f, size.width, size.height * 0.45f) else state.tapeBounds
                val r = lerp(from, Rect(0f, 0f, size.width, size.height), p)
                val path = Path().apply { addRoundRect(RoundRect(r, CornerRadius(corner * (1f - p)))) }
                clipPath(path) { this@drawWithContent.drawContent() }
            }
            .background(C.hero),
    ) {
        // The window's own blocks, fading out as it opens, so the change is seamless.
        Box(
            Modifier
                .offset { IntOffset(state.tapeBounds.left.roundToInt(), state.tapeBounds.top.roundToInt()) }
                .width(with(density) { state.tapeBounds.width.toDp() })
                .graphicsLayer { alpha = (1f - progress() * 2f).coerceIn(0f, 1f) }
                .padding(horizontal = 20.dp, vertical = 18.dp),
        ) { TapePeek(state) }

        // Opens at the top. Only a Recent card (which opens one dictation) scrolls, to that row, once as History opens.
        // Opening a row inside History never scrolls (it used to jump the row up under the status bar).
        val list = rememberLazyListState(0, 0)
        val openedWith = remember { expanded }
        val topGap = with(density) { (WindowInsets.statusBars.getTop(this) + 12.dp.roundToPx()) }
        LaunchedEffect(Unit) {
            if (openedWith == 0L) return@LaunchedEffect
            var index = 1 // the title item
            var lastDay = ""
            for (e in state.history) {
                val day = dayLabel(e.time)
                if (day != lastDay) { lastDay = day; index++ }
                if (e.time == openedWith) break
                index++
            }
            list.animateScrollToItem(index, -topGap)
        }
        LazyColumn(
            Modifier.fillMaxSize().graphicsLayer { alpha = ((progress() - 0.15f) / 0.55f).coerceIn(0f, 1f) },
            state = list,
            contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, end = 20.dp, bottom = 120.dp),
        ) {
            item {
                Column(Modifier.statusBarsPadding().padding(top = 24.dp)) {
                    Txt("Your history", Modifier.semantics { heading() }, textStyle(40.sp, C.onHero, serif = true))
                    Txt("Tap one to see what you said next to what Sayd wrote.", Modifier.padding(top = 6.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 21.sp))
                    state.failed?.let { FailedCard(it, state, onRetry, onDeleteFailed) }
                    if (state.history.isEmpty()) {
                        Txt("Nothing yet. Tap the mic and talk, or use the strip in any app.", Modifier.padding(top = 28.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 21.sp))
                    }
                }
            }
            var lastDay = ""
            state.history.forEach { e ->
                val day = dayLabel(e.time)
                if (day != lastDay) {
                    lastDay = day
                    item(key = "d$day") { Label(day, Modifier.padding(top = 24.dp, bottom = 4.dp), C.heroAccent) }
                }
                item(key = e.time) { HistoryRow(state, e, expanded == e.time) { onToggle(e.time) } }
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
private fun FailedCard(f: Store.Failed, state: SaydState, onRetry: () -> Unit, onDelete: () -> Unit) {
    Row(
        Modifier.padding(top = 20.dp).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color(0x14FFFFFF)).padding(start = 16.dp, end = 10.dp, top = 12.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Hi(R.drawable.hi_alert, C.heroAccent, 20.dp)
        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
            Txt("One didn't go through", style = textStyle(15.sp, C.onHero, FontWeight.SemiBold))
            Txt("${state.appName(f.app)} at ${time(f.time)}. Kept on this phone for 24 hours.", style = textStyle(13.sp, C.onHeroMuted, lineHeight = 18.sp))
            TextLink("Delete", color = C.onHeroMuted, onClick = onDelete)
        }
        PrimaryButton("Try again", fill = C.heroAccent, ink = C.onHeroAccent, onClick = onRetry)
    }
}

@Composable
private fun HistoryRow(state: SaydState, e: Store.Entry, open: Boolean, onToggle: () -> Unit) {
    val blocksAlpha by animateFloatAsState(if (open) 0f else 1f, smooth(250), label = "b")
    val chev by animateFloatAsState(if (open) 180f else 0f, springy(0.7f, 400f), label = "c")
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 64.dp)
                .semantics { stateDescription = if (open) "Open" else "Closed" }
                .tap(label = if (open) "Close" else "Show what you said", scale = 0.99f, onClick = onToggle)
                .padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(10.dp).clip(CircleShape).background(C.heroAccent))
            Column(Modifier.padding(start = 12.dp).width(92.dp)) {
                Txt(state.appName(e.app), style = textStyle(15.sp, C.onHero, FontWeight.SemiBold), maxLines = 1)
                Txt(time(e.time), style = textStyle(12.5.sp, C.onHeroMuted))
            }
            WordRow(blocksFor(e.text, 7), modifier = Modifier.weight(1f).graphicsLayer { alpha = blocksAlpha; scaleX = 0.4f + 0.6f * blocksAlpha; transformOrigin = androidx.compose.ui.graphics.TransformOrigin(1f, 0.5f) })
            Hi(R.drawable.hi_arrow_down, C.onHeroMuted, 20.dp, Modifier.graphicsLayer { rotationZ = chev })
        }
        AnimatedVisibility(open, enter = expandVertically(smooth(380)) + fadeIn(smooth(300)), exit = shrinkVertically(smooth(300)) + fadeOut(smooth(200))) {
            Column(Modifier.padding(bottom = 18.dp)) {
                Txt("You said", style = textStyle(12.sp, C.onHeroMuted, FontWeight.SemiBold))
                Txt(e.raw, Modifier.padding(top = 4.dp), textStyle(15.sp, C.onHeroMuted, lineHeight = 22.sp))
                Txt("Sayd wrote, in ${pillTitle(e.mode)}", Modifier.padding(top = 14.dp), textStyle(12.sp, C.heroAccent, FontWeight.SemiBold))
                Txt(e.text, Modifier.padding(top = 4.dp), textStyle(15.sp, C.onHero, lineHeight = 22.sp))
                PrimaryButton("Copy", Modifier.padding(top = 14.dp), R.drawable.hi_copy, C.heroAccent, C.onHeroAccent) {
                    state.copy(e.text)
                    state.toast = "Copied"
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x1FFFFFFF)))
    }
}

private fun dayLabel(ms: Long): String {
    val c = Calendar.getInstance()
    val today = c.get(Calendar.DAY_OF_YEAR) to c.get(Calendar.YEAR)
    c.timeInMillis = ms
    val d = c.get(Calendar.DAY_OF_YEAR) to c.get(Calendar.YEAR)
    if (d == today) return "Today"
    c.add(Calendar.DAY_OF_YEAR, 1)
    if ((c.get(Calendar.DAY_OF_YEAR) to c.get(Calendar.YEAR)) == today) return "Yesterday"
    return SimpleDateFormat("EEEE d MMMM", Locale.getDefault()).format(Date(ms))
}

