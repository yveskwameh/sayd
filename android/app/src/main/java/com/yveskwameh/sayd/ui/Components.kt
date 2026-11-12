package com.yveskwameh.sayd.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.R

/**
 * The Sayd logo as in Branding/sayd-logo-*.svg: "say" in ink and the "d" with its dot in green.
 * Two layers on the same viewport, so each takes its colour from the theme (light, dark, or the deep green screens).
 */
@Composable
fun Wordmark(color: Color, height: Dp = 22.dp, modifier: Modifier = Modifier, accent: Color = C.accent) =
    Box(modifier.semantics { contentDescription = "Sayd" }) {
        Image(painterResource(R.drawable.sayd_logo_ink), null, Modifier.height(height), colorFilter = ColorFilter.tint(color))
        Image(painterResource(R.drawable.sayd_logo_accent), null, Modifier.height(height), colorFilter = ColorFilter.tint(accent))
    }

/** The one big button on a card or screen. */
@Composable
fun PrimaryButton(
    text: String,
    modifier: Modifier = Modifier,
    icon: Int? = null,
    fill: Color = C.accent,
    ink: Color = C.onAccent,
    onClick: () -> Unit,
) {
    Row(
        modifier
            .heightIn(min = 52.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(fill)
            .tap(onClick = onClick)
            .padding(horizontal = 22.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Hi(icon, ink, 18.dp)
            Spacer(Modifier.width(8.dp))
        }
        Txt(text, style = textStyle(15.sp, ink, FontWeight.SemiBold))
    }
}

@Composable
fun TextLink(text: String, modifier: Modifier = Modifier, color: Color = C.accentText, icon: Int? = null, onClick: () -> Unit) {
    Row(modifier.heightIn(min = 44.dp).tap(onClick = onClick).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) {
            Hi(icon, color, 18.dp)
            Spacer(Modifier.width(6.dp))
        }
        Txt(text, style = textStyle(14.sp, color, FontWeight.SemiBold))
    }
}

/**
 * Polish, Instant, Structure, Pidgin. Like the desktop's segmented control: a sunken tray with the pick raised in
 * the surface colour, sliding on a spring (transform only). Dark version inside the talk screen.
 */
@Composable
fun StylePill(mode: String, dark: Boolean = false, modifier: Modifier = Modifier, onPick: (String) -> Unit) =
    Segmented(pillModes.map { pillTitle(it) }, pillModes.indexOf(mode).coerceAtLeast(0), dark, modifier, labelPrefix = "Write in ") { onPick(pillModes[it]) }

@Composable
fun Segmented(
    options: List<String>,
    selectedIndex: Int,
    dark: Boolean = false,
    modifier: Modifier = Modifier,
    labelPrefix: String = "",
    onPick: (Int) -> Unit,
) {
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (dark) Color(0x1AFFFFFF) else C.sunken)
            .padding(4.dp),
    ) {
        val w = maxWidth / options.size
        val x by animateDpAsState(w * selectedIndex, springy(0.7f, 420f), label = "seg")
        Box(
            Modifier
                .graphicsLayer { translationX = x.toPx() }
                .width(w)
                .height(44.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(if (dark) C.heroAccent else C.surface),
        )
        Row(Modifier.fillMaxWidth()) {
            options.forEachIndexed { i, label ->
                val on = i == selectedIndex
                Box(
                    Modifier
                        .width(w)
                        .height(44.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .semantics { selected = on }
                        .tap(label = labelPrefix + label, role = Role.RadioButton) { onPick(i) },
                    contentAlignment = Alignment.Center,
                ) {
                    val ink = when {
                        on && dark -> C.onHeroAccent
                        on -> C.ink
                        dark -> C.onHeroMuted
                        else -> C.muted
                    }
                    Txt(label, style = textStyle(13.5.sp, ink, if (on) FontWeight.SemiBold else FontWeight.Medium), maxLines = 1)
                }
            }
        }
    }
}

fun pillTitle(m: String) = when (m) {
    "polish" -> "Polish"; "structure" -> "Structure"; "pidgin" -> "Pidgin"; else -> "Instant"
}

/** A row of word blocks (Sayd's pattern). */
@Composable
fun WordRow(blocks: List<Pair<Float, Boolean>>, base: Color = C.heroFaint, lit: Color = C.heroAccent, height: Dp = 9.dp, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        blocks.forEach { (w, on) ->
            Box(Modifier.width(w.dp).height(height).clip(RoundedCornerShape(3.dp)).background(if (on) lit else base))
        }
    }
}

/** Home, History and Settings in one pill with a sliding highlight. The mic sits apart on the right. */
@Composable
fun Dock(tab: Tab, modifier: Modifier = Modifier, onTab: (Tab) -> Unit) {
    val items = listOf(Triple(Tab.Home, R.drawable.hi_home, "Home"), Triple(Tab.History, R.drawable.hi_history, "History"), Triple(Tab.Settings, R.drawable.hi_settings, "Settings"))
    BoxWithConstraints(
        modifier
            .height(64.dp)
            .clip(RoundedCornerShape(32.dp))
            .background(C.surface)
            .border(1.dp, C.line, RoundedCornerShape(32.dp))
            .padding(6.dp),
    ) {
        val w = maxWidth / 3
        val x by animateDpAsState(w * items.indexOfFirst { it.first == tab }, springy(0.7f, 420f), label = "dock")
        Box(Modifier.graphicsLayer { translationX = x.toPx() }.width(w).height(52.dp).clip(RoundedCornerShape(26.dp)).background(C.accentSoft))
        Row {
            items.forEach { (t, icon, label) ->
                val on = t == tab
                Column(
                    Modifier
                        .width(w)
                        .height(52.dp)
                        .clip(RoundedCornerShape(26.dp))
                        .semantics { selected = on }
                        .tap(label = "Open $label", role = Role.Tab) { onTab(t) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Hi(icon, if (on) C.accentText else C.muted, 20.dp)
                    Txt(label, style = textStyle(11.5.sp, if (on) C.accentText else C.muted, if (on) FontWeight.SemiBold else FontWeight.Medium))
                }
            }
        }
    }
}

/** The dock stood on its end for landscape: the same three tabs and sliding highlight, top to bottom. */
@Composable
fun Rail(tab: Tab, modifier: Modifier = Modifier, onTab: (Tab) -> Unit) {
    val items = listOf(Triple(Tab.Home, R.drawable.hi_home, "Home"), Triple(Tab.History, R.drawable.hi_history, "History"), Triple(Tab.Settings, R.drawable.hi_settings, "Settings"))
    val itemH = 60.dp
    Box(
        modifier
            .width(68.dp)
            .clip(RoundedCornerShape(34.dp))
            .background(C.surface)
            .border(1.dp, C.line, RoundedCornerShape(34.dp))
            .padding(4.dp),
    ) {
        val y by animateDpAsState(itemH * items.indexOfFirst { it.first == tab }, springy(0.7f, 420f), label = "rail")
        Box(Modifier.graphicsLayer { translationY = y.toPx() }.width(60.dp).height(itemH).clip(RoundedCornerShape(30.dp)).background(C.accentSoft))
        Column {
            items.forEach { (t, icon, label) ->
                val on = t == tab
                Column(
                    Modifier
                        .width(60.dp)
                        .height(itemH)
                        .clip(RoundedCornerShape(30.dp))
                        .semantics { selected = on }
                        .tap(label = "Open $label", role = Role.Tab) { onTab(t) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Hi(icon, if (on) C.accentText else C.muted, 20.dp)
                    Txt(label, style = textStyle(10.5.sp, if (on) C.accentText else C.muted, if (on) FontWeight.SemiBold else FontWeight.Medium), maxLines = 1)
                }
            }
        }
    }
}

@Composable
fun MicButton(onDark: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier
            .size(64.dp)
            .clip(CircleShape)
            .background(if (onDark) C.heroAccent else C.accent)
            .semantics { contentDescription = "Talk to Sayd" }
            .tap(scale = 0.9f, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Hi(R.drawable.hi_mic, if (onDark) C.onHeroAccent else C.onAccent, 26.dp)
    }
}

/**
 * A brand pattern from Branding/patterns, tiled faintly behind a deep green screen's content (Yves, 12 Nov 2026):
 * "said" (word blocks) on setup and sign-in, "spoken rings" on the talk screen. Drawn over the screen's own green,
 * so light and dark keep their colours, and cached by the vector painter, so the screen's animations don't redraw it.
 */
@Composable
fun Modifier.brandPattern(res: Int, tileWidth: Dp, alpha: Float): Modifier {
    val painter = androidx.compose.ui.res.painterResource(res)
    return this.drawBehind {
        val tw = tileWidth.toPx()
        val ratio = painter.intrinsicSize.height / painter.intrinsicSize.width
        val th = tw * ratio
        val tile = androidx.compose.ui.geometry.Size(tw, th)
        var y = 0f
        while (y < size.height) {
            var x = 0f
            while (x < size.width) {
                translate(x, y) { with(painter) { draw(tile, alpha) } }
                x += tw
            }
            y += th
        }
    }
}

/** A card with a fill, used for tiles and the Recent stack. */
fun Modifier.card(fill: Color, radius: Dp = 22.dp) = this.clip(RoundedCornerShape(radius)).background(fill)

/** The desktop's card: surface colour with a hairline border. */
@Composable
fun Modifier.surfaceCard(radius: Dp = 20.dp): Modifier {
    val shape = RoundedCornerShape(radius)
    return this.clip(shape).background(C.surface).border(1.dp, C.line, shape)
}
