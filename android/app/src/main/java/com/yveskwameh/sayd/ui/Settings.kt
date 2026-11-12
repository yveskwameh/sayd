package com.yveskwameh.sayd.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.Account
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.SaydLog

/** Settings (A's tiles): switch tiles fill Evergreen when on. */
@Composable
fun SettingsScreen(
    state: SaydState,
    onStrip: () -> Unit,
    onDuck: () -> Unit,
    onAppearance: (String) -> Unit,
    onDetail: (Detail) -> Unit,
    onCheckSetup: () -> Unit,
    onGoPro: () -> Unit,
    onSignOut: () -> Unit,
) {
    val toFix = listOf(state.micOn, state.bubbleOn, state.batteryOn).count { !it }
    Column(
        Modifier.fillMaxSize().background(C.bg).verticalScroll(rememberScrollState()).statusBarsPadding().padding(horizontal = 16.dp),
    ) {
        Txt("Settings", Modifier.padding(start = 4.dp, top = 24.dp, bottom = 18.dp).semantics { heading() }, textStyle(40.sp, C.ink, serif = true))
        Column(Modifier.fillMaxWidth().surfaceCard(24.dp).padding(16.dp)) {
            Txt("Default style", style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
            Txt("Used in every app unless you pick one for that app", Modifier.padding(top = 2.dp, bottom = 12.dp), textStyle(13.sp, C.muted))
            StylePill(state.mode) { state.pickMode(it) }
        }
        Spacer(Modifier.height(10.dp))
        TileRow {
            SwitchTile("Strip on keyboard", if (state.bubbleOn) "Shows over any keyboard" else "Off. Opens Android settings", state.bubbleOn, onStrip)
            SwitchTile("Lower other sounds", "While you talk", state.duck, onDuck)
        }
        TileRow {
            NavTile(R.drawable.hi_book, "Dictionary", "${state.dictionary.size} words") { onDetail(Detail.Dictionary) }
            NavTile(R.drawable.hi_quill, "Each app's style", "${state.appStyles.size} apps set") { onDetail(Detail.AppStyles) }
        }
        TileRow {
            NavTile(R.drawable.hi_view_off, "Hidden in", if (state.tucked.isEmpty()) "No apps" else "${state.tucked.size} apps") { onDetail(Detail.Hidden) }
            NavTile(R.drawable.hi_security_check, "Setup check", if (toFix == 0) "All good" else "$toFix to fix", onCheckSetup)
        }
        Row(
            Modifier.fillMaxWidth().card(C.hero, 24.dp).padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Txt("You're on ${state.planTitle}", style = textStyle(15.sp, C.onHero, FontWeight.SemiBold))
                Txt(
                    if (state.isPro) "Unlimited words and every style" else "%,d cloud words left this week".format(state.cloudLeft),
                    Modifier.padding(top = 2.dp), textStyle(13.sp, C.onHeroMuted),
                )
            }
            if (!state.isPro) PrimaryButton("Go Pro", icon = R.drawable.hi_crown, fill = C.heroAccent, ink = C.onHeroAccent, onClick = onGoPro)
            else TextLink("Details", color = C.heroAccent) { onDetail(Detail.Plan) }
        }
        Spacer(Modifier.height(10.dp))
        Column(Modifier.fillMaxWidth().surfaceCard(24.dp).padding(16.dp)) {
            Txt("Appearance", style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
            Txt("Same colours as Sayd on your computer", Modifier.padding(top = 2.dp, bottom = 12.dp), textStyle(13.sp, C.muted))
            val values = listOf("system", "light", "dark")
            Segmented(listOf("Match my phone", "Light", "Dark"), values.indexOf(state.appearance).coerceAtLeast(0), labelPrefix = "Appearance ") {
                onAppearance(values[it])
            }
        }
        Row(Modifier.padding(top = 10.dp)) {
            TextLink(state.email?.let { "Sign out of $it" } ?: "Sign out", color = C.ink, icon = R.drawable.hi_logout, onClick = onSignOut)
        }
        if (state.debuggable) TextLink("Test log", color = C.ink) { onDetail(Detail.Log) }
        Spacer(Modifier.height(120.dp))
    }
}

@Composable
private fun TileRow(content: @Composable RowScope.() -> Unit) =
    Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), content = content)

@Composable
private fun RowScope.SwitchTile(title: String, sub: String, on: Boolean, onClick: () -> Unit) {
    val fill by animateColorAsState(if (on) C.hero else C.surface, smooth(350), label = "fill")
    val ink by animateColorAsState(if (on) C.onHero else C.ink, smooth(350), label = "ink")
    val subInk by animateColorAsState(if (on) C.onHeroMuted else C.muted, smooth(350), label = "sub")
    val track by animateColorAsState(if (on) C.heroAccent else C.line, smooth(300), label = "track")
    val knobX by animateDpAsState(if (on) 18.dp else 0.dp, springy(0.55f, 500f), label = "knob")
    Column(
        Modifier
            .weight(1f)
            .heightIn(min = 112.dp)
            .card(fill, 24.dp)
            .semantics { stateDescription = if (on) "On" else "Off" }
            .tap(label = title, role = Role.Switch, scale = 0.97f, onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Box(Modifier.width(44.dp).height(26.dp).clip(RoundedCornerShape(50)).background(track).padding(3.dp)) {
            Box(Modifier.offset(x = knobX).size(20.dp).clip(CircleShape).background(if (on) C.hero else C.surface))
        }
        Column(Modifier.padding(top = 18.dp)) {
            Txt(title, style = textStyle(15.sp, ink, FontWeight.SemiBold))
            Txt(sub, style = textStyle(13.sp, subInk))
        }
    }
}

@Composable
private fun RowScope.NavTile(icon: Int, title: String, sub: String, onClick: () -> Unit) {
    Column(
        Modifier.weight(1f).heightIn(min = 112.dp).surfaceCard(24.dp).tap(label = "Open $title", scale = 0.97f, onClick = onClick).padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Hi(icon, C.accentText, 24.dp)
        Column(Modifier.padding(top = 18.dp)) {
            Txt(title, style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
            Txt(sub, style = textStyle(13.sp, C.muted))
        }
    }
}

/** The pages behind Settings tiles. They slide in from the right. */
@Composable
fun DetailScreen(
    state: SaydState,
    detail: Detail,
    onBack: () -> Unit,
    onSaveDictionary: (List<String>) -> Unit,
    onAppStyle: (String, String?) -> Unit,
    onUnhide: (String) -> Unit,
    onGoPro: () -> Unit,
) {
    Column(Modifier.fillMaxSize().background(C.bg).statusBarsPadding().padding(horizontal = 16.dp)) {
        Row(
            Modifier.padding(top = 8.dp).heightIn(min = 48.dp).tap(label = "Back to Settings", onClick = onBack).padding(end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Hi(R.drawable.hi_arrow_left, C.ink, 22.dp)
            Txt("Settings", Modifier.padding(start = 6.dp), textStyle(15.sp, C.ink, FontWeight.Medium))
        }
        val title = when (detail) {
            Detail.Dictionary -> "Dictionary"; Detail.AppStyles -> "Each app's style"; Detail.Hidden -> "Hidden in"
            Detail.Plan -> "Your plan"; Detail.Log -> "Test log"; Detail.None -> ""
        }
        Txt(title, Modifier.padding(start = 4.dp, top = 8.dp, bottom = 16.dp).semantics { heading() }, textStyle(34.sp, C.ink, serif = true))
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            when (detail) {
                Detail.Dictionary -> {
                    var text by remember { mutableStateOf(state.dictionary.joinToString("\n")) }
                    Txt("Names and words Sayd should spell your way, one per line.", Modifier.padding(bottom = 12.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    BasicTextField(
                        text, { text = it },
                        textStyle = textStyle(17.sp, C.ink, lineHeight = 26.sp),
                        cursorBrush = SolidColor(C.accent),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 200.dp).surfaceCard(20.dp).padding(16.dp).semantics { contentDescription = "Dictionary words, one per line" },
                    )
                    PrimaryButton("Save", Modifier.padding(top = 14.dp).fillMaxWidth()) {
                        onSaveDictionary(text.split('\n').map { it.trim() }.filter { it.isNotEmpty() })
                    }
                }
                Detail.AppStyles -> {
                    val apps = (state.history.mapNotNull { it.app } + state.appStyles.keys).distinct().filter { it != "com.yveskwameh.sayd" }.take(20)
                    Txt("Tap an app to switch its style. Same as default follows your default style.", Modifier.padding(bottom = 12.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    if (apps.isEmpty()) Txt("Apps you dictate in show up here.", style = textStyle(15.sp, C.muted))
                    apps.forEach { pkg ->
                        val own = state.appStyles[pkg]
                        Row(
                            Modifier.padding(bottom = 8.dp).fillMaxWidth().heightIn(min = 56.dp).surfaceCard(18.dp)
                                .tap(label = "Change style for ${state.appName(pkg)}", scale = 0.98f) {
                                    val order = listOf<String?>(null) + pillModes
                                    onAppStyle(pkg, order[(order.indexOf(own) + 1) % order.size])
                                }
                                .padding(horizontal = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Txt(state.appName(pkg), Modifier.weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
                            Box(Modifier.clip(RoundedCornerShape(50)).background(C.accentSoft).padding(horizontal = 12.dp, vertical = 6.dp)) {
                                Txt(own?.let { pillTitle(it) } ?: "Same as default", style = textStyle(13.sp, C.accentText, FontWeight.SemiBold))
                            }
                        }
                    }
                }
                Detail.Hidden -> {
                    Txt("Apps where you tucked the strip into its small tab.", Modifier.padding(bottom = 12.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    if (state.tucked.isEmpty()) Txt("None. The strip shows in every app.", style = textStyle(15.sp, C.muted))
                    state.tucked.forEach { pkg ->
                        Row(
                            Modifier.padding(bottom = 8.dp).fillMaxWidth().heightIn(min = 56.dp).surfaceCard(18.dp).padding(start = 16.dp, end = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Txt(state.appName(pkg), Modifier.weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
                            TextLink("Show it again") { onUnhide(pkg) }
                        }
                    }
                }
                Detail.Plan -> {
                    val taste = Account.tasteLeft ?: Account.WEEKLY_PRO_TASTE
                    Txt(
                        if (state.isPro) "${state.planTitle}: unlimited words and every style."
                        else "Free: %,d of %,d cloud words left this week. %,d of %,d Pro words left to try Polish and Structure, then Instant until Monday.".format(
                            state.cloudLeft, Account.FREE_CLOUD_WORDS, taste, Account.WEEKLY_PRO_TASTE,
                        ),
                        style = textStyle(16.sp, C.ink, lineHeight = 24.sp),
                    )
                    if (!state.isPro) PrimaryButton("Go Pro", Modifier.padding(top = 18.dp), R.drawable.hi_crown, onClick = onGoPro)
                }
                Detail.Log -> {
                    var log by remember { mutableStateOf(SaydLog.read()) }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        TextLink("Refresh") { log = SaydLog.read() }
                        TextLink("Clear") { SaydLog.clear(); log = "" }
                    }
                    Txt(log.ifBlank { "Empty" }, Modifier.padding(top = 8.dp).surfaceCard(16.dp).padding(12.dp).fillMaxWidth(),
                        androidx.compose.ui.text.TextStyle(fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = C.ink, lineHeight = 17.sp))
                }
                Detail.None -> {}
            }
            Spacer(Modifier.height(40.dp))
        }
    }
}

