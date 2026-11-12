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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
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

@Composable
fun Wordmark(color: Color, height: Dp = 22.dp, modifier: Modifier = Modifier) =
    Image(
        painterResource(R.drawable.sayd_wordmark), contentDescription = "Sayd",
        modifier = modifier.height(height), colorFilter = ColorFilter.tint(color),
    )

/** The one big button on a card or screen. */
@Composable
fun PrimaryButton(
    text: String,
    modifier: Modifier = Modifier,
    icon: Int? = null,
    fill: Color = C.Evergreen,
    ink: Color = C.White,
    onClick: () -> Unit,
) {
    Row(
        modifier
            .heightIn(min = 52.dp)
            .clip(RoundedCornerShape(50))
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
fun TextLink(text: String, modifier: Modifier = Modifier, color: Color = C.AccentText, icon: Int? = null, onClick: () -> Unit) {
    Row(modifier.heightIn(min = 44.dp).tap(onClick = onClick).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) {
            Hi(icon, color, 18.dp)
            Spacer(Modifier.width(6.dp))
        }
        Txt(text, style = textStyle(14.sp, color, FontWeight.SemiBold))
    }
}

/**
 * Polish, Instant, Structure, Pidgin with a pill that slides to the pick (spring, transform only).
 * Light on white screens, dark inside the talk screen.
 */
@Composable
fun StylePill(mode: String, dark: Boolean = false, modifier: Modifier = Modifier, onPick: (String) -> Unit) {
    val index = pillModes.indexOf(mode).coerceAtLeast(0)
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(50))
            .background(if (dark) Color(0x1AFFFFFF) else C.Sunken)
            .padding(4.dp),
    ) {
        val w = maxWidth / pillModes.size
        val x by animateDpAsState(w * index, springy(0.7f, 420f), label = "pill")
        Box(
            Modifier
                .offset(x = x)
                .width(w)
                .height(44.dp)
                .clip(RoundedCornerShape(50))
                .background(if (dark) C.Mint else C.Evergreen),
        )
        Row(Modifier.fillMaxWidth()) {
            pillModes.forEach { m ->
                val on = m == mode
                Box(
                    Modifier
                        .width(w)
                        .height(44.dp)
                        .clip(RoundedCornerShape(50))
                        .semantics { selected = on }
                        .tap(label = "Write in ${pillTitle(m)}", role = Role.RadioButton) { onPick(m) },
                    contentAlignment = Alignment.Center,
                ) {
                    val ink = when {
                        on && dark -> C.Evergreen
                        on -> C.White
                        dark -> Color(0xFFC9D8CF)
                        else -> C.InkSoft
                    }
                    Txt(pillTitle(m), style = textStyle(13.5.sp, ink, if (on) FontWeight.SemiBold else FontWeight.Medium))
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
fun WordRow(blocks: List<Pair<Float, Boolean>>, base: Color = C.Faint, lit: Color = C.Mint, height: Dp = 9.dp, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        blocks.forEach { (w, on) ->
            Box(Modifier.width(w.dp).height(height).clip(RoundedCornerShape(3.dp)).background(if (on) lit else base))
        }
    }
}

/** Home, History and Settings in one pill with a sliding highlight. The mic sits apart on the right. */
@Composable
fun Dock(tab: Tab, modifier: Modifier = Modifier, onTab: (Tab) -> Unit) {
    val items = listOf(Triple(Tab.Home, R.drawable.hi_home, "Home"), Triple(Tab.History, R.drawable.hi_clock, "History"), Triple(Tab.Settings, R.drawable.hi_settings, "Settings"))
    BoxWithConstraints(
        modifier
            .height(64.dp)
            .clip(RoundedCornerShape(32.dp))
            .background(C.White)
            .border(1.dp, C.Line, RoundedCornerShape(32.dp))
            .padding(6.dp),
    ) {
        val w = maxWidth / 3
        val x by animateDpAsState(w * items.indexOfFirst { it.first == tab }, springy(0.7f, 420f), label = "dock")
        Box(Modifier.offset(x = x).width(w).height(52.dp).clip(RoundedCornerShape(26.dp)).background(C.AccentSoft))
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
                    Hi(icon, if (on) C.AccentText else C.Muted, 20.dp)
                    Txt(label, style = textStyle(11.5.sp, if (on) C.AccentText else C.Muted, if (on) FontWeight.SemiBold else FontWeight.Medium))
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
            .background(if (onDark) C.Mint else C.Evergreen)
            .semantics { contentDescription = "Talk to Sayd" }
            .tap(scale = 0.9f, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Hi(R.drawable.hi_mic, if (onDark) C.Evergreen else C.White, 26.dp)
    }
}

/** A light card with a soft fill, used for tiles and the Recent stack. */
fun Modifier.card(fill: Color, radius: Dp = 22.dp) = this.clip(RoundedCornerShape(radius)).background(fill)
