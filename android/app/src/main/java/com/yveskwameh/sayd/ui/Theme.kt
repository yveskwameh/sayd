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
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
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

/** Sayd's Evergreen palette, the same values as the Mac, Windows and the design canvas. */
object C {
    val Evergreen = Color(0xFF13301F)
    val Green = Color(0xFF1F9D57) // graphics only, too light for small text on white
    val Mint = Color(0xFF6EE7A0)
    val AccentSoft = Color(0xFFDDF3E5)
    val AccentText = Color(0xFF126B3E)
    val Ink = Color(0xFF0E1A14)
    val InkSoft = Color(0xFF3E4C45)
    val Muted = Color(0xFF5B6B62) // 5.6:1 on white
    val MutedOnDark = Color(0xFFA7BDB0) // 7:1 on Evergreen
    val Waiting = Color(0xFF7F9A8B)
    val Sunken = Color(0xFFF0F3F1)
    val Paper = Color(0xFFF4F1EC)
    val Line = Color(0xFFDCE3DF)
    val White = Color.White
    val Faint = Color(0x47FFFFFF)
}

val Geist = FontFamily(
    Font(R.font.geist_regular, FontWeight.Normal),
    Font(R.font.geist_medium, FontWeight.Medium),
    Font(R.font.geist_semibold, FontWeight.SemiBold),
)
val GeistSerif = FontFamily(Font(R.font.geist_serif_regular, FontWeight.Normal))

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

fun textStyle(
    size: TextUnit = 15.sp,
    color: Color = C.Ink,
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
fun Label(text: String, modifier: Modifier = Modifier, color: Color = C.Muted) =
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
