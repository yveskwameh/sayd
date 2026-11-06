"""Writes one layout skeleton per screen from the Mac app's SwiftUI code.
Run from the project folder: python3 windows/design-spec/screens.py
Each skeleton keeps the view tree (every view and modifier line, with its indentation and line number)
and drops the logic, so the Windows rebuild can follow it element by element."""
import re, pathlib
src = pathlib.Path("Sayd")
out = pathlib.Path("windows/design-spec/screens")
SCREENS = {
  "01-sign-in": ["AccountViews.swift:SignInScreen,SignInFlow,BigButton,Spinner,Avatar"],
  "02-setup": ["SetupView.swift", "KeyboardPicker.swift"],
  "03-window-shell": ["MainWindow.swift"],
  "04-home": ["HomeScreen.swift"],
  "05-history": ["HistoryScreen.swift", "Summaries.swift"],
  "06-progress": ["ProgressScreen.swift", "Summaries.swift"],
  "07-dictionary": ["DictionaryScreen.swift"],
  "08-settings": ["SettingsScreen.swift", "StyleTuning.swift", "AccountViews.swift:PlanAccountPane,AccountTestMode,TestEmailsRow,ProStyleNote,GuaranteeLine"],
  "09-limit-sheet": ["AccountViews.swift:LimitSheet"],
  "10-pill": ["OverlayController.swift"],
  "11-menu-bar-panel": ["SaydApp.swift"],
  "12-celebrations": ["Celebrations.swift"],
  "13-search": ["SearchPalette.swift"],
  "00-shared-components": ["Components.swift", "Controls.swift", "Theme.swift"],
}
VIEW = re.compile(r"\b(VStack|HStack|ZStack|LazyVStack|LazyHStack|LazyVGrid|Grid|GridRow|ScrollView|SaydScroll|Text|Image|HugeIcon|Button|Toggle|TextField|SecureField|Spacer|Divider|Rectangle|RoundedRectangle|UnevenRoundedRectangle|Capsule|Circle|Ellipse|Path|Shape|ForEach|GeometryReader|Canvas|TimelineView|Group|Section|Label|ProgressView|Menu|Picker|Card|Pill|PrimaryButton|SecondaryButton|SectionLabel|Ring|Segmented|ProBadge|BigButton|Spinner|Avatar|SaydSwitch|SaydDropdown|Toast|ConfirmDialog|KeyboardPicker|AppIconView|DiffText|CopyIconButton|HoverRow|Confetti|GuaranteeLine)\b\s*[({<]")
MOD = re.compile(r"^\s*\.(frame|padding|font|foregroundStyle|foregroundColor|background|overlay|clipShape|cornerRadius|shadow|opacity|offset|scaleEffect|rotationEffect|blur|animation|transition|spacing|lineSpacing|tracking|kerning|multilineTextAlignment|lineLimit|fixedSize|layoutPriority|stroke|strokeBorder|fill|border|mask|matchedGeometryEffect|contentTransition|symbolEffect|onHover|onTapGesture|gesture|modifier|buttonStyle|keyframeAnimator|phaseAnimator|zIndex|ignoresSafeArea|aspectRatio|scaledToFit|scaledToFill|resizable|textCase|monospacedDigit|italic|bold|underline|strikethrough|sheet|popover|alert|onAppear|task|help|tip)\b")
DECL = re.compile(r"^\s*(private |fileprivate |public )?(struct|enum|final class|class|extension)\s+(\w+)")
FUNC = re.compile(r"^\s*(private |fileprivate |@ViewBuilder )*(func|var)\s+(\w+).*(some View|: View)")
ANIM = re.compile(r"withAnimation|\.spring\(|\.snappy|\.easeOut|\.easeIn|\.linear\(|repeatForever|\.delay\(")

def skeleton(path, only=None):
    lines = path.read_text().splitlines()
    res, keep, cur = [], only is None, None
    for n, line in enumerate(lines, 1):
        d = DECL.match(line)
        if d and not line.startswith(" "):
            cur = d.group(3)
            keep = only is None or cur in only
            if keep: res.append(f"\n#### {cur} ({path.name}:{n})")
            continue
        if not keep: continue
        if FUNC.match(line) or VIEW.search(line) or MOD.match(line) or ANIM.search(line):
            t = line.rstrip()
            if len(t) > 170: t = t[:167] + "..."
            res.append(f"{n:5}  {t}")
    return res

for name, files in SCREENS.items():
    body = [f"# Screen {name}", "",
            "Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.",
            "Written summary and Mac reference screenshots: see the top of this file once added.", ""]
    for spec in files:
        fname, _, names = spec.partition(":")
        only = set(names.split(",")) if names else None
        body.append(f"## {fname}" + (f" ({names})" if names else ""))
        body += skeleton(src / fname, only)
        body.append("")
    (out / f"{name}.md").write_text("\n".join(body))
    print(name, len(body), "lines")
