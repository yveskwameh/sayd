package com.yveskwameh.sayd.ui

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.R

/**
 * The Evergreen colour system, the same values as the Mac app's Palette (Theme.swift) and Windows,
 * with a light and a dark set. `hero` is the deep green panel (setup, the talk screen, the tape, History).
 */
@Immutable
class SaydColors(
    val bg: Color,
    val surface: Color,
    val sunken: Color,
    val line: Color,
    val ink: Color,
    val muted: Color,
    val accent: Color,
    val accentSoft: Color,
    val accentText: Color,
    val onAccent: Color,
    val hero: Color,
    val onHero: Color,
    val onHeroMuted: Color,
    val heroAccent: Color,
    val onHeroAccent: Color,
    val heroWaiting: Color,
    val heroFaint: Color,
    /** The streak flame, the desktop's Palette.fire. Icons only. */
    val fire: Color,
    /** Destructive buttons and their icon (Sign out, Delete). Deeper than the desktop's in light, so white text on it is readable. */
    val record: Color,
    /** Text and icons on a record button: white on the light red, dark on the dark-mode coral (both above 4.5:1). */
    val onRecord: Color,
    val isDark: Boolean,
)

val LightColors = SaydColors(
    bg = Color(0xFFF7FAF7), surface = Color(0xFFFFFFFF), sunken = Color(0xFFEDF3EE), line = Color(0xFFDFE8E1),
    ink = Color(0xFF0F1A14), muted = Color(0xFF4F5F56),
    accent = Color(0xFF14804A), accentSoft = Color(0xFFDDF3E5), accentText = Color(0xFF126B3E), onAccent = Color(0xFFFFFFFF),
    hero = Color(0xFF0F3D25), onHero = Color(0xFFFFFFFF), onHeroMuted = Color(0xFFA7BDB0),
    heroAccent = Color(0xFF4ADE80), onHeroAccent = Color(0xFF08130C), heroWaiting = Color(0xFF7F9A8B), heroFaint = Color(0x47FFFFFF),
    fire = Color(0xFFEA580C),
    record = Color(0xFFCD2B31), onRecord = Color(0xFFFFFFFF),
    isDark = false,
)

val DarkColors = SaydColors(
    bg = Color(0xFF09100C), surface = Color(0xFF101913), sunken = Color(0xFF16231A), line = Color(0xFF223127),
    ink = Color(0xFFEEF6F0), muted = Color(0xFF9DB1A4),
    accent = Color(0xFF4ADE80), accentSoft = Color(0xFF13301F), accentText = Color(0xFF6EE7A0), onAccent = Color(0xFF08130C),
    hero = Color(0xFF12301F), onHero = Color(0xFFEEF6F0), onHeroMuted = Color(0xFFB9CDC0),
    heroAccent = Color(0xFF4ADE80), onHeroAccent = Color(0xFF08130C), heroWaiting = Color(0xFF8FAA9B), heroFaint = Color(0x47FFFFFF),
    fire = Color(0xFFFB923C),
    record = Color(0xFFFF6369), onRecord = Color(0xFF08130C),
    isDark = true,
)

val LocalSaydColors = staticCompositionLocalOf { LightColors }

/** The current colours: C.ink, C.accent, C.hero and so on. */
val C: SaydColors
    @Composable @ReadOnlyComposable get() = LocalSaydColors.current

val Geist = FontFamily(
    Font(R.font.geist_regular, FontWeight.Normal),
    Font(R.font.geist_medium, FontWeight.Medium),
    Font(R.font.geist_semibold, FontWeight.SemiBold),
)
val GeistSerif = FontFamily(Font(R.font.geist_serif_regular, FontWeight.Normal))

/**
 * True when the phone is on its side (wider than tall and short). Landscape gets its own layout:
 * the tabs and the mic move to a rail on the left, where thumbs are, and Home and the talk screen use two columns.
 */
val LocalLandscape = staticCompositionLocalOf { false }

/** The left rail's width in landscape, not counting the camera hole or bar on that edge. */
val RailWidth = 92.dp

/**
 * Start padding for a screen's content: in landscape it clears the camera hole on the left edge and the rail,
 * on a phone held upright it's the usual 16dp.
 */
@Composable
fun Modifier.contentStart(extra: Dp = 8.dp): Modifier =
    if (LocalLandscape.current) this
        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Start))
        .padding(start = RailWidth + extra)
    else this.padding(start = 16.dp)

/** True when the phone's "Remove animations" (animator scale 0) is on: every animation snaps. */
val LocalReduceMotion = staticCompositionLocalOf { false }

private val outEase = CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)

/** Springs for things that move into place (cards, pills, indicators). Only transforms and alpha use these. */
@Composable
fun <T> springy(bounce: Float = 0.72f, stiffness: Float = 380f): FiniteAnimationSpec<T> =
    if (LocalReduceMotion.current) snap() else spring(dampingRatio = bounce, stiffness = stiffness)

/** Eased tweens for reveals (the flood, the tape opening). */
@Composable
fun <T> smooth(ms: Int = 450): FiniteAnimationSpec<T> = if (LocalReduceMotion.current) snap() else tween(ms, easing = outEase)

@Composable
@ReadOnlyComposable
fun textStyle(
    size: TextUnit = 15.sp,
    color: Color = C.ink,
    weight: FontWeight = FontWeight.Normal,
    serif: Boolean = false,
    lineHeight: TextUnit = TextUnit.Unspecified,
    align: TextAlign = TextAlign.Start,
    letterSpacing: TextUnit = TextUnit.Unspecified,
) = TextStyle(
    fontFamily = if (serif) GeistSerif else Geist,
    fontSize = size,
    color = color,
    fontWeight = weight,
    lineHeight = lineHeight,
    textAlign = align,
    letterSpacing = letterSpacing,
)

@Composable
fun Txt(text: String, modifier: Modifier = Modifier, style: TextStyle = textStyle(), maxLines: Int = Int.MAX_VALUE) =
    BasicText(text, modifier, style = style, maxLines = maxLines, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)

/** Small uppercase label above a group, like "THIS WEEK". */
@Composable
fun Label(text: String, modifier: Modifier = Modifier, color: Color = C.muted) =
    Txt(text.uppercase(), modifier, textStyle(12.sp, color, FontWeight.SemiBold, letterSpacing = 0.04.em))

/** A Hugeicons drawable, tinted. Always paired with a word nearby, never on its own unless it has a label. */
@Composable
fun Hi(id: Int, tint: Color, size: Dp = 20.dp, modifier: Modifier = Modifier) =
    Image(painterResource(id), contentDescription = null, modifier = modifier.size(size), colorFilter = ColorFilter.tint(tint))

/** A press that shrinks the element a little (transform only, so it never costs a layout). */
@Composable
fun Modifier.tap(label: String? = null, role: Role = Role.Button, scale: Float = 0.96f, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val s by animateFloatAsState(if (pressed) scale else 1f, springy(0.6f, 600f), label = "press")
    return this
        .graphicsLayer { scaleX = s; scaleY = s }
        .clickable(interactionSource = source, indication = null, role = role, onClickLabel = label, onClick = onClick)
}
