package com.yveskwameh.sayd.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.border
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yveskwameh.sayd.Account
import com.yveskwameh.sayd.Billing
import com.yveskwameh.sayd.BuildConfig
import com.yveskwameh.sayd.R
import com.yveskwameh.sayd.SaydLog

/** Everything the Settings screen and its pages can do. */
class SettingsActions(
    val strip: () -> Unit,
    val duck: () -> Unit,
    val mic: () -> Unit,
    val battery: () -> Unit,
    val appearance: (String) -> Unit,
    val checkSetup: () -> Unit,
    val goPro: () -> Unit,
    /** Play build: Google Play's purchase sheet for this plan (Billing.kt). */
    val buyPro: (Billing.Plan) -> Unit,
    /** Play build: Google Play's own subscriptions page, to change plan, card or cancel. */
    val managePlay: () -> Unit,
    val signOut: () -> Unit,
    val clearHistory: () -> Unit,
    val saveDictionary: (List<String>) -> Unit,
    val appStyle: (String, String?) -> Unit,
    val unhide: (String) -> Unit,
    val goal: (Int) -> Unit,
    val micStyle: (String) -> Unit,
    val shareCrashReports: () -> Unit,
    /** Settings › AI and privacy › Share how you use Sayd (Analytics.kt). */
    val shareUsage: () -> Unit,
    /** The feedback sheet, from Settings or the Pro section (build 22). */
    val feedback: (com.yveskwameh.sayd.Feedback.Source) -> Unit,
    /** Google Play's review card, or Sayd's Play page. */
    val rate: () -> Unit,
    val sendTestReport: () -> Unit,
    val update: () -> Unit,
    /** reason, note, then done(null) on success or done(message) when it couldn't. */
    val deleteAccount: (String?, String, (String?) -> Unit) -> Unit,
    /** Settings › AI and privacy › Keep recordings: 7, 30, -1 until deleted, 0 only ones that fail (Recordings.kt). */
    val keepRecordings: (Int) -> Unit = {},
    /** Deletes every kept recording of a dictation that went through. Ones that didn't go through stay. */
    val deleteRecordings: () -> Unit = {},
)

/** The desktop's Settings panes: title, icon (the same Hugeicons) and subtitle, in the same order. */
private val panes = listOf(
    Triple(Detail.General, R.drawable.hi_settings, "How the mic shows, your goal and what Sayd can use"),
    Triple(Detail.Appearance, R.drawable.hi_brush, "Light, dark, or match your phone"),
    Triple(Detail.Shortcuts, R.drawable.hi_keyboard, "Every way to start Sayd"),
    // No Microphone pane (18 Nov 2026): its access row was already in General › Status, and how Sayd listens is in AI and privacy.
    Triple(Detail.Styles, R.drawable.hi_styles, "Each app can get its own style"),
    Triple(Detail.Privacy, R.drawable.hi_shield, "Where your words are polished, and what is kept"),
    Triple(Detail.Account, R.drawable.hi_crown, "Your plan, account and version"),
)

fun detailTitle(d: Detail) = when (d) {
    Detail.General -> "General"; Detail.Appearance -> "Appearance"; Detail.Shortcuts -> "Shortcuts"
    Detail.Microphone -> "Microphone"; Detail.Styles -> "Writing styles"; Detail.Privacy -> "AI and privacy"
    Detail.Account -> "Plan and account"; Detail.Dictionary -> "Dictionary"; Detail.AppStyles -> "Each app's style"
    Detail.Hidden -> "Hidden in"; Detail.Progress -> "Progress"; Detail.Log -> "Test log"; Detail.DeleteAccount -> "Delete account"; Detail.None -> ""
}

private fun detailSubtitle(d: Detail) = panes.firstOrNull { it.first == d }?.third ?: when (d) {
    Detail.Dictionary -> "Names and words Sayd should spell your way"
    Detail.AppStyles -> "Tap an app to choose its style"
    Detail.Hidden -> "Apps where you tucked the strip into its small tab"
    Detail.Progress -> "Your level, your week and your badges"
    Detail.DeleteAccount -> "Your account and what Sayd's server keeps"
    else -> ""
}

/** Settings: the two everyday switches up top, then the desktop's sections, each opening its own page. */
@Composable
fun SettingsScreen(state: SaydState, actions: SettingsActions, onDetail: (Detail) -> Unit) {
    Column(
        Modifier.fillMaxSize().background(C.bg).statusBarsPadding().verticalScroll(rememberScrollState())
            .contentStart().padding(end = 16.dp),
    ) {
        Txt("Settings", Modifier.padding(start = 4.dp, top = 24.dp, bottom = 18.dp).semantics { heading() }, textStyle(40.sp, C.ink, serif = true))
        TileRow {
            SwitchTile("Sayd in other apps", if (state.bubbleOn) "Shows whenever you type" else "Off. Opens Android settings", state.bubbleOn, actions.strip)
            SwitchTile("Lower other sounds", "While you talk", state.duck, actions.duck)
        }
        Column(Modifier.fillMaxWidth().surfaceCard(24.dp).padding(vertical = 6.dp)) {
            panes.forEachIndexed { i, (d, icon, sub) ->
                SettingRow(icon, detailTitle(d), sub, divider = i < panes.size - 1, chevron = true, onClick = { onDetail(d) })
            }
        }
        if (state.debuggable) {
            Spacer(Modifier.height(10.dp))
            Column(Modifier.fillMaxWidth().surfaceCard(24.dp).padding(vertical = 6.dp)) {
                SettingRow(R.drawable.hi_info, "Test log", "Every step the app takes. Debug builds only", divider = false, chevron = true) { onDetail(Detail.Log) }
            }
        }
        Txt(
            "Sayd ${BuildConfig.VERSION_NAME} for Android, by Yves Kwameh",
            Modifier.padding(start = 4.dp, top = 18.dp), textStyle(12.sp, C.muted),
        )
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
    Column(
        Modifier
            .weight(1f)
            .heightIn(min = 112.dp)
            .card(fill, 24.dp)
            // A real switch for TalkBack: "Sayd in other apps, switch, on" (18 Nov 2026 review).
            .semantics { toggleableState = androidx.compose.ui.state.ToggleableState(on) }
            .tap(label = title, role = Role.Switch, scale = 0.97f, onClick = onClick)
            .padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Toggle(on, onHero = true)
        Column(Modifier.padding(top = 18.dp)) {
            Txt(title, style = textStyle(15.sp, ink, FontWeight.SemiBold))
            Txt(sub, style = textStyle(13.sp, subInk))
        }
    }
}

/** Sayd's switch: a pill track with a sliding knob. `onHero` is the version on a deep green tile. */
@Composable
internal fun Toggle(on: Boolean, onHero: Boolean = false) {
    val track by animateColorAsState(if (on) (if (onHero) C.heroAccent else C.accent) else C.line, smooth(300), label = "track")
    val knobX by animateDpAsState(if (on) 18.dp else 0.dp, springy(0.55f, 500f), label = "knob")
    Box(Modifier.width(44.dp).height(26.dp).clip(RoundedCornerShape(50)).background(track).padding(3.dp)) {
        Box(Modifier.graphicsLayer { translationX = knobX.toPx() }.size(20.dp).clip(CircleShape).background(if (on && onHero) C.hero else C.surface))
    }
}

@Composable
fun RowScope.NavTile(icon: Int, title: String, sub: String, onClick: () -> Unit) {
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

/**
 * One row in a group, like the desktop's SettingRow: icon in a soft square, title, subtitle, and on the right
 * a switch, a chevron, or a small control. With `onClick` the whole row is the target (48dp or more).
 */
@Composable
private fun SettingRow(
    icon: Int,
    title: String,
    sub: String? = null,
    divider: Boolean = true,
    chevron: Boolean = false,
    switch: Boolean? = null,
    trailing: (@Composable () -> Unit)? = null,
    // Last, so a trailing lambda is always the tap and never the composable on the right.
    onClick: (() -> Unit)? = null,
) {
    Column {
        var m = Modifier.fillMaxWidth().heightIn(min = 64.dp)
        if (switch != null) m = m.semantics { toggleableState = androidx.compose.ui.state.ToggleableState(switch) }
        if (onClick != null) m = m.tap(label = title, role = if (switch != null) Role.Switch else Role.Button, scale = 0.985f, onClick = onClick)
        Row(m.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(C.accentSoft), contentAlignment = Alignment.Center) {
                Hi(icon, C.accentText, 19.dp)
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Txt(title, style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
                if (sub != null) Txt(sub, Modifier.padding(top = 1.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp))
            }
            when {
                switch != null -> Toggle(switch)
                trailing != null -> trailing()
                chevron -> Hi(R.drawable.hi_arrow, C.muted, 18.dp)
            }
        }
        if (divider) Box(Modifier.padding(start = 64.dp).fillMaxWidth().height(1.dp).background(C.line))
    }
}

/** A titled group of rows on a card, like the desktop's SettingsGroup. */
@Composable
private fun Group(title: String, content: @Composable ColumnScope.() -> Unit) {
    Label(title, Modifier.padding(start = 4.dp, top = 18.dp, bottom = 8.dp))
    Column(Modifier.fillMaxWidth().surfaceCard(22.dp).padding(vertical = 4.dp), content = content)
}

/** Minus, the number, plus. Steps of 250 words, from 250 to 10,000, like a sensible range on the Mac. */
@Composable
private fun GoalStepper(goal: Int, onChange: (Int) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        StepButton(R.drawable.hi_minus, "Lower the goal", goal > 250) { onChange((goal - 250).coerceAtLeast(250)) }
        Txt("%,d".format(goal), Modifier.width(56.dp).semantics { contentDescription = "$goal words a day" },
            textStyle(15.sp, C.ink, FontWeight.SemiBold, align = androidx.compose.ui.text.style.TextAlign.Center))
        StepButton(R.drawable.hi_plus, "Raise the goal", goal < 10_000) { onChange((goal + 250).coerceAtMost(10_000)) }
    }
}

@Composable
private fun StepButton(icon: Int, label: String, enabled: Boolean, onClick: () -> Unit) {
    // Named for TalkBack ("Lower the goal"), not read out as "dash" (18 Nov 2026 review).
    var m = Modifier.size(48.dp).clip(CircleShape).semantics { contentDescription = label }
    if (enabled) m = m.tap(label = label, onClick = onClick)
    Box(m, contentAlignment = Alignment.Center) {
        Box(Modifier.size(34.dp).clip(CircleShape).background(if (enabled) C.accentSoft else C.sunken), contentAlignment = Alignment.Center) {
            Hi(icon, if (enabled) C.accentText else C.muted, 18.dp)
        }
    }
}

/**
 * On the right of a Status row: a tick and "On" as plain text when it's on (it isn't a button, so it doesn't look
 * like one, 18 Nov 2026 review), or a green button such as "Allow" when it's off.
 */
@Composable
private fun StatusPill(text: String, on: Boolean, onClick: (() -> Unit)? = null) {
    if (on && onClick == null) {
        Row(Modifier.heightIn(min = 32.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Hi(R.drawable.hi_tick, C.accentText, 16.dp)
            Txt(text, Modifier.padding(start = 4.dp), textStyle(13.sp, C.accentText, FontWeight.SemiBold))
        }
        return
    }
    var m = Modifier.clip(RoundedCornerShape(50)).background(if (on) C.accentSoft else C.accent)
    if (onClick != null) m = m.tap(label = text, onClick = onClick)
    Box(m.heightIn(min = 32.dp).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
        Txt(text, style = textStyle(13.sp, if (on) C.accentText else C.onAccent, FontWeight.SemiBold))
    }
}

/** The pages behind Settings and the Home cards. They slide in from the right. Back goes to the page they came from. */
@Composable
fun DetailScreen(state: SaydState, detail: Detail, backTo: String, actions: SettingsActions, onBack: () -> Unit, onOpen: (Detail) -> Unit) {
    Column(Modifier.fillMaxSize().background(C.bg).statusBarsPadding().padding(horizontal = 16.dp)) {
        Row(
            Modifier.padding(top = 8.dp).heightIn(min = 48.dp).tap(label = "Back to $backTo", onClick = onBack).padding(end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Hi(R.drawable.hi_arrow_left, C.ink, 22.dp)
            Txt(backTo, Modifier.padding(start = 6.dp), textStyle(15.sp, C.ink, FontWeight.Medium))
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Txt(detailTitle(detail), Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }, textStyle(34.sp, C.ink, serif = true))
            val sub = detailSubtitle(detail)
            if (sub.isNotEmpty()) Txt(sub, Modifier.padding(start = 4.dp, top = 4.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
            when (detail) {
                Detail.General -> {
                    Group("How the mic shows") {
                        Column(Modifier.padding(12.dp)) {
                            val styles = listOf("bubble", "strip", "corner", "field")
                            Segmented(listOf("Edge tab", "Strip", "Corner", "Beside"), styles.indexOf(state.micStyle).coerceAtLeast(0), labelPrefix = "Mic style ") {
                                actions.micStyle(styles[it])
                            }
                            Txt(
                                when (state.micStyle) {
                                    "corner" -> "A small mic just above the keyboard. Slide it along the keyboard's edge. Your keyboard keeps its own top row."
                                    "field" -> "A small mic at the end of the box you're typing in. It moves above the keyboard when the box is small."
                                    "strip" -> "The full strip over your keyboard's top row, with the mic and the four styles. It shrinks to a small mic while the keyboard suggests words."
                                    else -> "A small tab on the edge of the screen while you type. Your keyboard stays as it is. Drag the tab up or down, or across to the other side."
                                },
                                Modifier.padding(start = 4.dp, top = 10.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp),
                            )
                            if (!state.isPro) Txt(
                                if (state.debuggable) "Corner and Beside are Pro. This test build has them all." else "Corner and Beside come with Pro.",
                                Modifier.padding(start = 4.dp, top = 4.dp), textStyle(13.sp, C.accentText, FontWeight.SemiBold, lineHeight = 18.sp),
                            )
                            if (state.micStyle != "strip") Txt(
                                // The edge tab shows the styles while you talk, it has no press and hold (18 Nov 2026 review).
                                if (state.micStyle == "bubble") "Tap the tab to talk. The styles show while you talk." else "Tap the mic to talk. Press and hold it to pick a style.",
                                Modifier.padding(start = 4.dp, top = 4.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp),
                            )
                        }
                    }
                    // "Sayd in other apps" and "Lower other sounds" are the two switch tiles at the top of Settings (and
                    // Typing for you in Status below), so they aren't repeated here. Hidden in only matters for the strip.
                    if (state.micStyle == "strip" || state.tucked.isNotEmpty()) Group("In other apps") {
                        SettingRow(R.drawable.hi_view_off, "Hidden in", if (state.tucked.isEmpty()) "The strip shows in every app" else if (state.tucked.size == 1) "1 app" else "${state.tucked.size} apps", divider = false, chevron = true) { onOpen(Detail.Hidden) }
                    }
                    Group("Your goal") {
                        SettingRow(R.drawable.hi_target, "Daily word goal", "Hit it to keep your streak", divider = false,
                            trailing = { GoalStepper(state.goal, actions.goal) })
                    }
                    Group("Status") {
                        SettingRow(R.drawable.hi_mic, "Microphone access", if (state.micOn) "Sayd can hear you" else "Needed to hear you",
                            trailing = { StatusPill(if (state.micOn) "On" else "Allow", state.micOn, if (state.micOn) null else actions.mic) })
                        SettingRow(R.drawable.hi_keyboard, "Typing for you", if (state.bubbleOn) "Sayd can type into other apps" else "Needed to type in other apps",
                            trailing = { StatusPill(if (state.bubbleOn) "On" else "Turn on", state.bubbleOn, if (state.bubbleOn) null else actions.strip) })
                        SettingRow(R.drawable.hi_battery, "Stay ready", if (state.batteryOn) "Android won't stop Sayd in the background" else "Android may stop Sayd in the background",
                            trailing = { StatusPill(if (state.batteryOn) "On" else "Allow", state.batteryOn, if (state.batteryOn) null else actions.battery) },
                            divider = state.debuggable)
                        // Testing only (18 Nov 2026): each row above already turns its own permission on, and Home's card
                        // shows anything that's off, so people never need to walk through setup again.
                        if (state.debuggable) SettingRow(R.drawable.hi_security_check, "Run setup again", "Debug builds only", divider = false, chevron = true, onClick = actions.checkSetup)
                    }
                }
                Detail.Appearance -> {
                    Group("Theme") {
                        Column(Modifier.padding(12.dp)) {
                            val values = listOf("system", "light", "dark")
                            Segmented(listOf("Match my phone", "Light", "Dark"), values.indexOf(state.appearance).coerceAtLeast(0), labelPrefix = "Appearance ") {
                                actions.appearance(values[it])
                            }
                            Txt("Same colours as Sayd on your computer.", Modifier.padding(start = 4.dp, top = 10.dp), textStyle(13.sp, C.muted))
                        }
                    }
                }
                Detail.Shortcuts -> {
                    // Only the mic style in use (18 Nov 2026), so the page isn't a manual for styles nobody picked.
                    if (state.micStyle == "bubble") Group("With the edge tab") {
                        SettingRow(R.drawable.hi_mic, "Tap the tab", "Talk, then tap the tick. Sayd types where your cursor is. The styles show while you talk.")
                        SettingRow(R.drawable.hi_arrow, "Drag it", "Up and down its edge, or across to the other side", divider = false)
                    }
                    if (state.micStyle == "strip") Group("With the strip") {
                        SettingRow(R.drawable.hi_mic, "Tap the mic on the strip", "Talk, then tap the tick. Sayd types where your cursor is.")
                        SettingRow(R.drawable.hi_close, "Cancel", "Tap the cross while Sayd listens. Nothing is sent.")
                        SettingRow(R.drawable.hi_undo, "Undo", "Shows for 4 seconds after Sayd types")
                        SettingRow(R.drawable.hi_view_off, "Hide", "Tucks the strip into a small tab in that app. Tap the tab to bring it back.")
                        SettingRow(R.drawable.hi_mic, "Hold the small tab", "Starts talking straight away", divider = false)
                    }
                    if (state.micStyle == "corner" || state.micStyle == "field") Group("With the Corner or Beside mic") {
                        SettingRow(R.drawable.hi_mic, "Tap the small mic", "Talk, then tap the tick. The strip shows while you talk.")
                        SettingRow(R.drawable.hi_styles, "Press and hold it", "Shows the four styles. The arrow folds them away.")
                        SettingRow(R.drawable.hi_arrow, "Drag it", "The corner mic slides along the keyboard.", divider = false)
                    }
                    Group("Without a keyboard on screen") {
                        SettingRow(R.drawable.hi_keyboard, "The mic dot", "Shows when no keyboard is open. Tap it to talk, or drag it out of the way.", divider = false)
                    }
                    Group("In the Sayd app") {
                        SettingRow(R.drawable.hi_mic, "The mic next to the tabs", "Talk, then copy what Sayd wrote", divider = false)
                    }
                }
                Detail.Microphone -> {
                    Group("Access") {
                        SettingRow(R.drawable.hi_mic, "Microphone access", if (state.micOn) "Sayd can hear you" else "Sayd needs it to hear you", divider = false,
                            trailing = { StatusPill(if (state.micOn) "On" else "Allow", state.micOn, if (state.micOn) null else actions.mic) })
                    }
                    Group("How Sayd listens") {
                        SettingRow(R.drawable.hi_wave, "Your phone's microphone", "Only while Sayd is listening, in other apps or on the talk screen")
                        SettingRow(R.drawable.hi_volume, "Silence stays on your phone", "A recording with no sound is never sent", divider = false)
                    }
                }
                Detail.Styles -> {
                    Group("Default style") {
                        Column(Modifier.padding(12.dp)) {
                            StylePill(state.mode) { state.pickMode(it) }
                            Txt("Used in every app unless you pick one for that app.", Modifier.padding(start = 4.dp, top = 10.dp), textStyle(13.sp, C.muted))
                        }
                    }
                    Group("Per app") {
                        SettingRow(R.drawable.hi_styles, "Each app's style", if (state.appStyles.isEmpty()) "Every app uses your default" else if (state.appStyles.size == 1) "1 app set" else "${state.appStyles.size} apps set", divider = false, chevron = true) { onOpen(Detail.AppStyles) }
                    }
                    Group("Your words") {
                        SettingRow(R.drawable.hi_dictionary, "Dictionary", "${state.dictionary.size} words Sayd spells your way", divider = false, chevron = true) { onOpen(Detail.Dictionary) }
                    }
                }
                Detail.Privacy -> {
                    Group("How Sayd listens") {
                        SettingRow(R.drawable.hi_wave, "Your phone's microphone", "Only while Sayd is listening, in other apps or on the talk screen")
                        SettingRow(R.drawable.hi_volume, "Silence stays on your phone", "A recording with no sound is never sent", divider = false)
                    }
                    Group("Helping Sayd get better") {
                        SettingRow(
                            R.drawable.hi_chart, "Share crash reports",
                            "Where in Sayd's code it broke, Sayd's version and Android's. Never your words, your account or your phone's name.",
                            switch = state.shareCrashReports, onClick = actions.shareCrashReports,
                        )
                        SettingRow(
                            R.drawable.hi_trend, "Share how you use Sayd",
                            "Which screens and buttons you use, and recordings of the screen with every word hidden. Never what you say.",
                            divider = false, switch = state.shareUsage, onClick = actions.shareUsage,
                        )
                    }
                    Group("Turning speech into words") {
                        SettingRow(R.drawable.hi_cloud, "Sayd cloud", "Your recording goes to Sayd's server to become words, then it's written in your style.", divider = false)
                    }
                    // Recordings (3 Dec 2026): every recording is saved on the phone as you talk, never on Sayd's server.
                    Group("Recordings") {
                        Column(Modifier.padding(12.dp)) {
                            val values = listOf(7, 30, -1, 0)
                            Txt("Keep the recording of each dictation", Modifier.padding(start = 4.dp, bottom = 10.dp), textStyle(15.sp, C.ink, FontWeight.SemiBold))
                            Segmented(listOf("7 days", "30 days", "Always", "Failed only"), values.indexOf(state.keepRecordings).coerceAtLeast(1), labelPrefix = "Keep recordings ") {
                                actions.keepRecordings(values[it])
                            }
                            Txt(
                                when (state.keepRecordings) {
                                    0 -> "Only ones that didn't go through are kept, so you can try them again."
                                    -1 -> "Kept until you delete them. Play or download them from History."
                                    else -> "Play or download them from History for ${state.keepRecordings} days."
                                } + " They stay on this phone and are never in a phone backup.",
                                Modifier.padding(start = 4.dp, top = 10.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp),
                            )
                        }
                        Box(Modifier.padding(start = 64.dp).fillMaxWidth().height(1.dp).background(C.line))
                        SettingRow(R.drawable.hi_alert, "Ones that didn't go through", "Kept until you try them again or delete them, however long they are")
                        SettingRow(
                            R.drawable.hi_trash, "Delete kept recordings",
                            "Recordings use ${com.yveskwameh.sayd.Recordings.size(state.recordingsBytes)} on this phone",
                            divider = false,
                            onClick = if (state.recordings.isEmpty()) null else ({
                                val n = state.recordings.size
                                state.confirm = ConfirmRequest(
                                    R.drawable.hi_trash, "Delete kept recordings?",
                                    "The recordings of $n ${if (n == 1) "dictation" else "dictations"} are deleted from this phone. What Sayd wrote stays in History. Ones that didn't go through are kept. This can't be undone.",
                                    "Delete recordings", onConfirm = actions.deleteRecordings,
                                )
                            }),
                        )
                    }
                    Group("History") {
                        SettingRow(R.drawable.hi_history, "Kept on this phone", "Your last 200 dictations. Never in a phone backup.")
                        SettingRow(
                            R.drawable.hi_trash, "Clear history", "${state.history.size} dictations on this phone",
                            divider = false,
                            onClick = if (state.history.isEmpty()) null else ({
                                val n = state.history.size
                                state.confirm = ConfirmRequest(
                                    R.drawable.hi_trash, "Clear your history?",
                                    "All $n ${if (n == 1) "dictation" else "dictations"} on this phone are deleted, with what you said, what Sayd wrote and their recordings. Your streak and stats start again. This can't be undone.",
                                    "Clear history", onConfirm = actions.clearHistory,
                                )
                            }),
                        )
                    }
                }
                Detail.Account -> {
                    Row(
                        Modifier.padding(top = 18.dp).fillMaxWidth().card(C.hero, 24.dp).padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Txt("You're on ${state.planTitle}", style = textStyle(15.sp, C.onHero, FontWeight.SemiBold))
                            Txt(
                                if (state.isPro) "Unlimited words and every style" else "%,d cloud words left this week".format(state.cloudLeft),
                                Modifier.padding(top = 2.dp), textStyle(13.sp, C.onHeroMuted),
                            )
                        }
                        // The Play version can't send people to a web checkout (Google Play's payments policy). Pro bought
                        // on getsayd.xyz still works there, since it comes with the account.
                        if (!state.isPro && BuildConfig.WEB_CHECKOUT) PrimaryButton("Go Pro", icon = R.drawable.hi_crown, fill = C.heroAccent, ink = C.onHeroAccent, onClick = actions.goPro)
                    }
                    if (!state.isPro) {
                        val taste = Account.tasteLeft ?: Account.WEEKLY_PRO_TASTE
                        Txt(
                            "Free gives you %,d cloud words a week. %,d of %,d Pro words are left to try Polish and Structure, then Instant until Monday.".format(
                                Account.FREE_CLOUD_WORDS, taste, Account.WEEKLY_PRO_TASTE,
                            ),
                            Modifier.padding(start = 4.dp, top = 12.dp), textStyle(13.sp, C.muted, lineHeight = 19.sp),
                        )
                    }
                    if (BuildConfig.PLAY_BILLING) PlayPro(state, actions)
                    Group("Account") {
                        SettingRow(R.drawable.hi_user, state.email ?: "Signed in", "Your Sayd account")
                        SettingRow(R.drawable.hi_logout, "Sign out", "Your History stays on this phone") {
                            state.confirm = ConfirmRequest(
                                R.drawable.hi_logout, "Sign out of Sayd?",
                                "Sayd stops typing in your other apps until you sign in again with your email code or Google. Your History, Dictionary and settings stay on this phone.",
                                "Sign out", onConfirm = actions.signOut,
                            )
                        }
                        SettingRow(R.drawable.hi_trash, "Delete account", "Deletes it from Sayd's server", divider = false, chevron = true) { onOpen(Detail.DeleteAccount) }
                    }
                    // Build 22 (approved S): Help above About.
                    Group("Help") {
                        SettingRow(R.drawable.hi_message, "Send feedback", "Tell us what to fix or add", chevron = true) { actions.feedback(com.yveskwameh.sayd.Feedback.Source.Settings) }
                        SettingRow(R.drawable.hi_star, "Rate Sayd", "On Google Play", divider = false, chevron = true, onClick = actions.rate)
                    }
                    Group("About") {
                        state.updates // redraws when the updater changes
                        val u = com.yveskwameh.sayd.Updates
                        SettingRow(
                            R.drawable.hi_info, "Version",
                            "Sayd ${BuildConfig.VERSION_NAME} for Android. " + when (u.state) {
                                com.yveskwameh.sayd.Updates.State.Off -> "Updates come from Google Play."
                                com.yveskwameh.sayd.Updates.State.Checking -> "Checking for updates."
                                com.yveskwameh.sayd.Updates.State.Downloading -> "Downloading ${u.newVersion}."
                                com.yveskwameh.sayd.Updates.State.Ready -> "${u.newVersion} is ready. Tap to update."
                                com.yveskwameh.sayd.Updates.State.Installing -> "Updating to ${u.newVersion}."
                                com.yveskwameh.sayd.Updates.State.UpToDate -> "Up to date."
                                com.yveskwameh.sayd.Updates.State.Failed -> "Couldn't check. Tap to try again."
                                com.yveskwameh.sayd.Updates.State.Idle -> "Tap to check for updates."
                            },
                            divider = false,
                            onClick = if (u.state == com.yveskwameh.sayd.Updates.State.Off) null else actions.update,
                        )
                    }
                }
                Detail.Progress -> ProgressPage(state.stats)
                Detail.DeleteAccount -> {
                    // The Mac's "Delete your account?" dialog, as a page. Why is optional. One tap on the button deletes,
                    // since getting here already took Plan and account, then Delete account.
                    var reason by remember { mutableStateOf<String?>(null) }
                    var note by remember { mutableStateOf("") }
                    var busy by remember { mutableStateOf(false) }
                    var problem by remember { mutableStateOf<String?>(null) }
                    Txt(
                        "This deletes your Sayd account and signs you out on every device." +
                            (if (state.isPro) " Your Pro plan stops today and you won't be charged again." else "") +
                            " Your History, Dictionary and settings stay on this phone. Changed your mind? Write to hello@getsayd.xyz within 30 days and we can bring it back on the free plan. After that it's erased for good.",
                        Modifier.padding(start = 4.dp, top = 16.dp), textStyle(15.sp, C.ink, lineHeight = 22.sp),
                    )
                    Group("Why are you leaving? (optional)") {
                        val reasons = listOf(
                            "too_expensive" to "Too expensive", "not_accurate" to "Not accurate enough", "not_using" to "I don't use it enough",
                            "switching" to "Switching to another app", "privacy" to "Privacy worries", "other" to "Something else",
                        )
                        reasons.forEachIndexed { i, (key, label) ->
                            val picked = reason == key
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 52.dp)
                                    .semantics { selected = picked }
                                    .tap(label = label, role = Role.RadioButton, scale = 0.985f) { reason = if (picked) null else key }
                                    .padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                // A radio circle, so the pick is visible and can be undone (18 Nov 2026 review).
                                Box(
                                    Modifier.size(22.dp).clip(CircleShape).border(2.dp, if (picked) C.accent else C.muted, CircleShape).padding(5.dp),
                                ) { if (picked) Box(Modifier.fillMaxSize().clip(CircleShape).background(C.accent)) }
                                Txt(label, Modifier.weight(1f).padding(start = 14.dp), textStyle(15.sp, C.ink, if (picked) FontWeight.SemiBold else FontWeight.Normal))
                            }
                            if (i < reasons.lastIndex) Box(Modifier.padding(start = 16.dp).fillMaxWidth().height(1.dp).background(C.line))
                        }
                    }
                    if (reason == "other") {
                        Txt("Tell us what happened. We read every one.", Modifier.padding(start = 4.dp, top = 14.dp, bottom = 8.dp), textStyle(14.sp, C.muted))
                        BasicTextField(
                            note, { note = it.take(500) },
                            textStyle = textStyle(15.sp, C.ink, lineHeight = 22.sp),
                            cursorBrush = SolidColor(C.accent),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 96.dp).surfaceCard(18.dp).padding(14.dp).semantics { contentDescription = "What happened" },
                        )
                    }
                    problem?.let {
                        Txt(it, Modifier.padding(start = 4.dp, top = 14.dp).semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite }, textStyle(14.sp, C.ink, FontWeight.SemiBold))
                    }
                    PrimaryButton(if (busy) "Deleting…" else "Delete account", Modifier.padding(top = 18.dp, bottom = 24.dp).fillMaxWidth(), icon = R.drawable.hi_trash, fill = C.record, ink = C.onRecord) {
                        if (busy) return@PrimaryButton
                        // Asks once more (18 Nov 2026, Yves): nothing is deleted until the dialog's own button is tapped.
                        state.confirm = ConfirmRequest(
                            R.drawable.hi_trash, "Delete your account?",
                            "You're signed out on every device and Sayd stops working until you make a new account." +
                                (if (state.isPro) " Pro stops today." else "") +
                                " Your account can only come back if you write to hello@getsayd.xyz within 30 days.",
                            "Delete account",
                            onConfirm = {
                                busy = true; problem = null
                                actions.deleteAccount(reason, note) { err -> busy = false; problem = err }
                            },
                        )
                    }
                }
                Detail.Dictionary -> {
                    // A list with an add field, like the desktop's Dictionary (18 Nov 2026 review: one blank box gave no idea what to put in).
                    var word by remember { mutableStateOf("") }
                    fun add() {
                        val w = word.trim()
                        if (w.isEmpty()) return
                        if (state.dictionary.none { it.equals(w, true) }) actions.saveDictionary(state.dictionary + w)
                        word = ""
                    }
                    Txt("For example Sajib, Dribbble or Pennivault. Sayd writes them this way from then on.", Modifier.padding(start = 4.dp, top = 16.dp, bottom = 10.dp), textStyle(14.sp, C.muted, lineHeight = 20.sp))
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f).heightIn(min = 52.dp).surfaceCard(14.dp).padding(horizontal = 14.dp), contentAlignment = Alignment.CenterStart) {
                            if (word.isEmpty()) Txt("Add a word", style = textStyle(16.sp, C.muted))
                            BasicTextField(
                                word, { word = it.replace("\n", "").take(60) }, singleLine = true,
                                textStyle = textStyle(16.sp, C.ink),
                                cursorBrush = SolidColor(C.accent),
                                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { add() }),
                                modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Add a word" },
                            )
                        }
                        PrimaryButton("Add", Modifier.padding(start = 10.dp)) { add() }
                    }
                    if (state.dictionary.isEmpty()) {
                        Txt("No words yet.", Modifier.padding(start = 4.dp, top = 18.dp), textStyle(15.sp, C.muted))
                    } else {
                        Group(if (state.dictionary.size == 1) "1 word" else "${state.dictionary.size} words") {
                            state.dictionary.forEachIndexed { i, w ->
                                Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Txt(w, Modifier.weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold), maxLines = 1)
                                    Box(
                                        Modifier.size(44.dp).clip(CircleShape).semantics { contentDescription = "Remove $w" }
                                            .tap(label = "Remove $w") { actions.saveDictionary(state.dictionary.filterIndexed { j, _ -> j != i }) },
                                        contentAlignment = Alignment.Center,
                                    ) { Hi(R.drawable.hi_close, C.muted, 18.dp) }
                                }
                                if (i < state.dictionary.lastIndex) Box(Modifier.padding(start = 16.dp).fillMaxWidth().height(1.dp).background(C.line))
                            }
                        }
                    }
                }
                Detail.AppStyles -> {
                    val apps = (state.history.mapNotNull { it.app } + state.appStyles.keys).distinct().filter { it != "com.yveskwameh.sayd" }.take(20)
                    // Tap an app to see the choices, then pick one (18 Nov 2026 review: a tap used to switch it blind).
                    var openApp by remember { mutableStateOf<String?>(null) }
                    Txt("Apps show up here once you've dictated in them.", Modifier.padding(start = 4.dp, top = 16.dp, bottom = 10.dp), textStyle(14.sp, C.muted))
                    if (apps.isEmpty()) Txt("None yet. Use Sayd's tab in any app and it shows up here.", style = textStyle(15.sp, C.muted))
                    apps.forEach { pkg ->
                        val own = state.appStyles[pkg]
                        val isOpen = openApp == pkg
                        Column(Modifier.padding(bottom = 8.dp).fillMaxWidth().surfaceCard(18.dp)) {
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 56.dp)
                                    .semantics { stateDescription = own?.let { pillTitle(it) } ?: "Same as default" }
                                    .tap(label = if (isOpen) "Close" else "Choose a style for ${state.appName(pkg)}", scale = 0.98f) { openApp = if (isOpen) null else pkg }
                                    .padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Txt(state.appName(pkg), Modifier.weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
                                Box(Modifier.clip(RoundedCornerShape(50)).background(C.accentSoft).padding(horizontal = 12.dp, vertical = 6.dp)) {
                                    Txt(own?.let { pillTitle(it) } ?: "Same as default", style = textStyle(13.sp, C.accentText, FontWeight.SemiBold))
                                }
                            }
                            androidx.compose.animation.AnimatedVisibility(isOpen) {
                                val order = listOf<String?>(null) + pillModes
                                Column(Modifier.padding(bottom = 6.dp)) {
                                    Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(C.line))
                                    order.forEach { m ->
                                        val picked = m == own
                                        Row(
                                            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                                                .semantics { selected = picked }
                                                .tap(label = m?.let { pillTitle(it) } ?: "Same as default", role = Role.RadioButton, scale = 0.985f) {
                                                    actions.appStyle(pkg, m); openApp = null
                                                }
                                                .padding(horizontal = 16.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Box(
                                                Modifier.size(20.dp).clip(CircleShape).border(2.dp, if (picked) C.accent else C.muted, CircleShape).padding(4.dp),
                                            ) { if (picked) Box(Modifier.fillMaxSize().clip(CircleShape).background(C.accent)) }
                                            Txt(m?.let { pillTitle(it) } ?: "Same as default", Modifier.padding(start = 12.dp), textStyle(15.sp, C.ink, if (picked) FontWeight.SemiBold else FontWeight.Normal))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Detail.Hidden -> {
                    Spacer(Modifier.height(16.dp))
                    if (state.tucked.isEmpty()) Txt("None. The strip shows in every app.", Modifier.padding(start = 4.dp), textStyle(15.sp, C.muted))
                    state.tucked.forEach { pkg ->
                        Row(
                            Modifier.padding(bottom = 8.dp).fillMaxWidth().heightIn(min = 56.dp).surfaceCard(18.dp).padding(start = 16.dp, end = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Txt(state.appName(pkg), Modifier.weight(1f), textStyle(15.sp, C.ink, FontWeight.SemiBold))
                            TextLink("Show it again") { actions.unhide(pkg) }
                        }
                    }
                }
                Detail.Log -> {
                    var log by remember { mutableStateOf(SaydLog.read()) }
                    Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        TextLink("Refresh") { log = SaydLog.read() }
                        TextLink("Clear") { SaydLog.clear(); log = "" }
                        TextLink("Send a test crash report") { actions.sendTestReport(); log = SaydLog.read() }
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

/** The desktop's Progress page, for a phone: level, numbers, the last seven days and badges. */
@Composable
private fun ProgressPage(stats: Stats) {
    Column(Modifier.padding(top = 18.dp).fillMaxWidth().card(C.hero, 24.dp).padding(18.dp)) {
        Row(verticalAlignment = Alignment.Bottom) {
            Txt("Level ${stats.level}", style = textStyle(34.sp, C.onHero, serif = true, lineHeight = 38.sp))
            Txt(stats.levelTitle, Modifier.padding(start = 10.dp, bottom = 5.dp), textStyle(15.sp, C.onHeroMuted))
        }
        Bar(stats.levelProgress, C.heroFaint, C.heroAccent, Modifier.padding(top = 14.dp))
        Txt("%,d XP. %,d more to level %d.".format(stats.xp, stats.xpToNext, stats.level + 1), Modifier.padding(top = 8.dp), textStyle(13.sp, C.onHeroMuted))
        Txt("One point for every word, and 50 for every day you talk.", Modifier.padding(top = 2.dp), textStyle(13.sp, C.onHeroMuted))
    }
    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Number("%,d".format(stats.totalWords), "words in all")
        Number("${stats.daysTalked}", if (stats.daysTalked == 1) "day talked" else "days talked")
    }
    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Number("${stats.streak}", "day streak")
        Number("${stats.bestStreak}", "best streak")
    }

    val week = stats.summary()
    Group("This week") {
        Column(Modifier.padding(16.dp)) {
            val top = maxOf(week.daily.maxOrNull() ?: 1, 1)
            Row(Modifier.fillMaxWidth().height(96.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                week.daily.forEach { w ->
                    Box(Modifier.weight(1f).fillMaxHeight(), contentAlignment = Alignment.BottomCenter) {
                        Box(
                            Modifier.fillMaxWidth().fillMaxHeight((w.toFloat() / top).coerceAtLeast(0.05f)).clip(RoundedCornerShape(6.dp))
                                .background(if (w > 0) C.accent else C.sunken),
                        )
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("M", "T", "W", "T", "F", "S", "S").forEach {
                    Txt(it, Modifier.weight(1f), textStyle(11.5.sp, C.muted, align = androidx.compose.ui.text.style.TextAlign.Center))
                }
            }
            Txt(
                "%,d words in %,d dictations. About %s saved.".format(week.words, week.count, Stats.duration(week.savedMinutes)),
                Modifier.padding(top = 12.dp), textStyle(13.sp, C.muted),
            )
        }
    }

    Group("Badges") {
        stats.badges.chunked(3).forEach { row ->
            Row(Modifier.padding(horizontal = 8.dp, vertical = 8.dp)) {
                row.forEach { b ->
                    Column(
                        Modifier.weight(1f).semantics(mergeDescendants = true) { contentDescription = b.title + if (b.earned) ", earned" else ", not yet. ${b.how}" },
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(
                            Modifier.size(52.dp).clip(CircleShape).background(if (b.earned) C.accentSoft else C.sunken),
                            contentAlignment = Alignment.Center,
                        ) { Hi(b.icon, if (b.earned) C.accentText else C.muted, 24.dp) }
                        Txt(b.title, Modifier.padding(top = 6.dp), textStyle(12.5.sp, if (b.earned) C.ink else C.muted, FontWeight.Medium, align = androidx.compose.ui.text.style.TextAlign.Center))
                        Txt(if (b.earned) "Earned" else b.how, style = textStyle(11.5.sp, C.muted, lineHeight = 15.sp, align = androidx.compose.ui.text.style.TextAlign.Center))
                    }
                }
            }
        }
    }
}

@Composable
private fun RowScope.Number(value: String, label: String) {
    Column(Modifier.weight(1f).surfaceCard(20.dp).padding(16.dp)) {
        Txt(value, style = textStyle(26.sp, C.ink, serif = true))
        Txt(label, style = textStyle(13.sp, C.muted))
    }
}


/**
 * Pro bought in the Play build through Google Play (Billing.kt, 20 Nov 2026). Same content as the Mac's approved
 * Pro card in Plan and account (4 Nov 2026): the plans, what Pro adds, one button. Prices come from Google Play in the
 * person's own currency. Pro bought on Play works on Mac and Windows too, because it belongs to the Sayd account.
 */
@Composable
private fun PlayPro(state: SaydState, actions: SettingsActions) {
    state.billing // redraws when prices or a purchase change
    val prices = Billing.prices
    if (state.isPro) {
        if (Billing.ownsPlay) Group("Your subscription") {
            SettingRow(R.drawable.hi_crown, "Manage on Google Play", "Change your plan or card, or cancel", divider = false, chevron = true, onClick = actions.managePlay)
        }
        return
    }
    var pick by remember { mutableStateOf(Billing.Plan.Yearly) }
    val plans = listOf(
        Triple(Billing.Plan.Yearly, "Yearly", prices[Billing.Plan.Yearly]?.let { "$it a year, 25% less than monthly" }),
        Triple(Billing.Plan.Monthly, "Monthly", prices[Billing.Plan.Monthly]?.let { "$it a month" }),
        Triple(Billing.Plan.Founder, "Founding member", prices[Billing.Plan.Founder]?.let { "$it once. Pro for life." }),
    ).filter { it.third != null }
    Group("Sayd Pro") {
        if (plans.isEmpty()) {
            Txt("Loading prices from Google Play.", Modifier.padding(16.dp), textStyle(14.sp, C.muted))
        }
        plans.forEachIndexed { i, (plan, title, price) ->
            val picked = pick == plan
            Row(
                Modifier.fillMaxWidth().heightIn(min = 60.dp)
                    .semantics { selected = picked }
                    .tap(label = title, role = Role.RadioButton, scale = 0.985f) { pick = plan }
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier.size(22.dp).clip(CircleShape).border(2.dp, if (picked) C.accent else C.muted, CircleShape).padding(5.dp),
                ) { if (picked) Box(Modifier.fillMaxSize().clip(CircleShape).background(C.accent)) }
                Column(Modifier.weight(1f).padding(start = 14.dp)) {
                    Txt(title, style = textStyle(15.sp, C.ink, FontWeight.SemiBold))
                    Txt(price!!, Modifier.padding(top = 1.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp))
                }
            }
            if (i < plans.lastIndex) Box(Modifier.padding(start = 52.dp).fillMaxWidth().height(1.dp).background(C.line))
        }
    }
    Group("What Pro adds") {
        SettingRow(R.drawable.hi_check, "No weekly word limit", "Free stops cloud words at %,d a week".format(Account.FREE_CLOUD_WORDS))
        SettingRow(R.drawable.hi_check, "Polish and Structure every time", "Free gets a taste of them each week")
        SettingRow(R.drawable.hi_check, "Pidgin laid out like Structure", "Paragraphs and lists, not a plain translation")
        SettingRow(R.drawable.hi_check, "Pro on your computer too", "The same account on Mac and Windows", divider = false)
    }
    Billing.message?.let {
        Txt(it, Modifier.padding(start = 4.dp, top = 14.dp).semantics { liveRegion = androidx.compose.ui.semantics.LiveRegionMode.Polite }, textStyle(14.sp, C.ink, FontWeight.SemiBold, lineHeight = 20.sp))
    }
    val label = when {
        Billing.busy && Billing.unconfirmed -> "Turning on Pro…"
        Billing.busy -> "Waiting for Google Play…"
        Billing.unconfirmed -> "Finish turning on Pro"
        pick == Billing.Plan.Founder -> "Become a founding member"
        else -> "Get Pro"
    }
    PrimaryButton(label, Modifier.padding(top = 16.dp).fillMaxWidth(), icon = R.drawable.hi_crown) {
        if (!Billing.busy && plans.isNotEmpty()) actions.buyPro(pick)
    }
    Txt(
        if (pick == Billing.Plan.Founder) "Paid once through Google Play." else "Billed by Google Play. Renews until you cancel, which you can do anytime in Google Play.",
        Modifier.padding(start = 4.dp, top = 10.dp), textStyle(13.sp, C.muted, lineHeight = 18.sp),
    )
    // Build 22: feedback one tap away on the Pro screen.
    TextLink("Questions about Pro? Tell us", Modifier.padding(top = 4.dp), icon = R.drawable.hi_message) { actions.feedback(com.yveskwameh.sayd.Feedback.Source.Pro) }
}
