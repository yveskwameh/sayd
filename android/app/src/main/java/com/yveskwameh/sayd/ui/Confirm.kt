package com.yveskwameh.sayd.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

/**
 * A question before anything that can't be taken back (18 Nov 2026, Yves): sign out, delete the account, clear
 * History, delete a dictation or a recording that didn't go through. Sayd's own dialog, the desktop's ConfirmDialog
 * (Components.swift): a tinted icon, a serif question, what happens in plain words, then Cancel and the action.
 * Destructive actions use the desktop's record red. Tapping outside or Back cancels. Nothing happens until the
 * action button is tapped.
 */
data class ConfirmRequest(
    val icon: Int,
    val title: String,
    val message: String,
    val confirmTitle: String,
    val destructive: Boolean = true,
    val onConfirm: () -> Unit,
)

@Composable
fun ConfirmDialog(request: ConfirmRequest, onClose: () -> Unit) {
    val reduce = LocalReduceMotion.current
    val shown = remember(request) { Animatable(if (reduce) 1f else 0f) }
    val scope = rememberCoroutineScope()
    val inSpec = springy<Float>(0.68f, 420f)
    val outSpec = smooth<Float>(160)
    LaunchedEffect(request) { if (!reduce) shown.animateTo(1f, inSpec) }
    val closing = remember(request) { booleanArrayOf(false) }
    fun close(then: () -> Unit = {}) {
        if (closing[0]) return
        closing[0] = true
        scope.launch {
            if (!reduce) shown.animateTo(0f, outSpec)
            onClose(); then()
        }
    }
    BackHandler { close() }
    val tint = if (request.destructive) C.record else C.accentText
    val tintSoft = if (request.destructive) C.record.copy(alpha = 0.12f) else C.accentSoft

    Box(
        Modifier.fillMaxSize()
            .graphicsLayer { alpha = shown.value.coerceIn(0f, 1f) }
            // Darker behind the card in dark mode, so the card stands apart from the page (18 Nov 2026 review).
            .background(Color.Black.copy(alpha = if (C.isDark) 0.62f else 0.38f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { close() }
            .statusBarsPadding().navigationBarsPadding().padding(20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier.widthIn(max = 420.dp).fillMaxWidth()
                .graphicsLayer {
                    val v = shown.value
                    scaleX = 0.88f + 0.12f * v; scaleY = 0.88f + 0.12f * v
                    translationY = (1f - v) * 24.dp.toPx()
                }
                .clip(RoundedCornerShape(24.dp)).background(if (C.isDark) C.sunken else C.surface).border(1.dp, C.line, RoundedCornerShape(24.dp))
                // Taps inside the card never close it.
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .semantics { paneTitle = request.title }
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                Modifier.size(60.dp).graphicsLayer {
                    val v = shown.value
                    scaleX = 0.4f + 0.6f * v; scaleY = 0.4f + 0.6f * v; rotationZ = (1f - v) * -25f
                }.clip(CircleShape).background(tintSoft),
                contentAlignment = Alignment.Center,
            ) { Hi(request.icon, tint, 26.dp) }
            Spacer(Modifier.size(18.dp))
            Txt(request.title, Modifier.semantics { heading() }, textStyle(26.sp, C.ink, serif = true, lineHeight = 32.sp, align = TextAlign.Center))
            Txt(
                request.message,
                Modifier.padding(top = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                textStyle(14.sp, C.muted, lineHeight = 20.sp, align = TextAlign.Center),
            )
            Row(Modifier.padding(top = 22.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                // The desktop's SoftButton: Sayd's sunken fill, no outline.
                Box(
                    Modifier.weight(1f).heightIn(min = 52.dp).clip(RoundedCornerShape(14.dp)).background(if (C.isDark) C.line else C.sunken)
                        .tap(label = "Cancel") { close() },
                    contentAlignment = Alignment.Center,
                ) { Txt("Cancel", style = textStyle(15.sp, C.ink, FontWeight.SemiBold)) }
                Row(
                    Modifier.weight(1f).heightIn(min = 52.dp).clip(RoundedCornerShape(14.dp)).background(if (request.destructive) C.record else C.accent)
                        .tap(label = request.confirmTitle) { close(request.onConfirm) }
                        .padding(horizontal = 12.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val ink = if (request.destructive) C.onRecord else C.onAccent
                    if (request.destructive) { Hi(request.icon, ink, 16.dp); Spacer(Modifier.width(7.dp)) }
                    Txt(request.confirmTitle, style = textStyle(15.sp, ink, FontWeight.SemiBold))
                }
            }
        }
    }
}
