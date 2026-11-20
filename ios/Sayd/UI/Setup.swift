import SwiftUI

/// Setup, ported from Android's SetupScreens.kt: the sentence that lights up as steps finish, the card deck, and
/// "You're set" with a first dictation. The iPhone's three cards are different from Android's (iOS allows different
/// things): the microphone, adding the Sayd keyboard, and Full Access for it. Same deck, same style.
struct SetupScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let onFirstTalk: () -> Void

    var body: some View {
        let step = state.setupStep
        ZStack {
            c.hero.ignoresSafeArea()
            BrandPattern(name: "pattern_rings", tileWidth: 470, opacity: 0.9).ignoresSafeArea()

            VStack(alignment: .leading, spacing: 0) {
                Wordmark(color: c.onHero, height: 22, accent: c.heroAccent).padding(.top, 20)
                // The sentence: words, then three phrases that light up as steps finish. Not buttons.
                SentenceFlow(spacing: 4) {
                    Word(text: "Let Sayd ")
                    Phrase(text: "hear you", after: ",", step: step, index: 0, granted: state.micOn)
                    Phrase(text: "type for you", after: "", step: step, index: 1, granted: state.keyboardOn)
                    Word(text: "and ")
                    Phrase(text: "stay ready", after: ".", step: step, index: 2, granted: state.fullAccessOn)
                }
                .padding(.top, 22)
                .accessibilityElement(children: .combine)
                .accessibilityValue(step < 3 ? "Step \(step + 1) of 3" : "Setup done")
                Spacer()
            }
            .padding(.horizontal, 24)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)

            // The deck.
            ZStack {
                SetupCard(index: 2, step: step, fill: c.sunken, icon: "hi_lock", title: "Allow Full Access",
                          text: "Full Access lets the Sayd keyboard hand your words to the Sayd app, which writes them up. The keyboard keeps nothing you type.") {
                    if state.fullAccessOn { AlreadyOn { state.moveOn() } } else {
                        Steps(lines: ["Tap Open Settings", "Tap Keyboards", "Turn on Allow Full Access"])
                        PrimaryButton("Open Settings", icon: "hi_settings") { openSettings() }
                        TextLink("Not now") { state.moveOn() }.frame(maxWidth: .infinity)
                    }
                }
                SetupCard(index: 1, step: step, fill: c.accentSoft, icon: "hi_input_text", title: "Add the Sayd keyboard",
                          text: "Sayd types through its own keyboard. Add it once, then switch to it with the globe key in any app.") {
                    if state.keyboardOn { AlreadyOn { state.moveOn() } } else {
                        Steps(lines: ["Tap Open Settings", "Tap Keyboards", "Turn on Sayd"])
                        PrimaryButton("Open Settings", icon: "hi_settings") { openSettings() }
                        TextLink("Not now") { state.moveOn() }.frame(maxWidth: .infinity)
                    }
                }
                SetupCard(index: 0, step: step, fill: c.surface, icon: "hi_mic", title: "Allow the microphone",
                          text: "Sayd listens only while you're talking to it. Words you say between dictations are never sent anywhere.") {
                    if state.micOn { AlreadyOn { state.moveOn() } } else {
                        PrimaryButton("Allow the microphone", icon: "hi_mic") {
                            Task {
                                _ = await Recorder.askPermission()
                                state.refresh()
                                state.advanceIfGranted()
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 24).padding(.top, 220).padding(.bottom, 96)

            if step >= 3 {
                VStack(spacing: 0) {
                    Text("You're set").sayd(36, c.onHero, serif: true).accessibilityAddTraits(.isHeader)
                    Text("Switch to the Sayd keyboard in any app and tap the mic. Now try your first one here.")
                        .sayd(15, c.onHeroMuted, line: 22).multilineTextAlignment(.center).padding(.top, 8)
                    PulsingMic(action: onFirstTalk).padding(.top, 64)
                    Text("Tap the mic and say anything").sayd(14, c.onHeroMuted).padding(.top, 26)
                    TextLink("Skip for now", color: c.onHeroMuted) {
                        Store.setupDone = true
                        state.screen = .main
                        state.tab = .home
                    }
                    .padding(.top, 8)
                }
                .padding(.horizontal, 24).padding(.top, 120)
                .transition(.opacity.combined(with: .scale(scale: 0.92)))
            }
        }
        .animation(.smooth(450), value: step >= 3)
    }

    private func openSettings() {
        // Opens Sayd's own page in Settings, where Keyboards lists Sayd and Allow Full Access.
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }
}

/// The three taps in Settings, small and numbered, above the button (iPhone only: Android goes straight to the switch).
private struct Steps: View {
    @Environment(\.c) var c
    let lines: [String]
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(lines.enumerated()), id: \.offset) { i, line in
                HStack(spacing: 10) {
                    Text("\(i + 1)").sayd(12, c.accentText, .semibold).frame(width: 22, height: 22).background(c.surface, in: Circle())
                    Text(line).sayd(14, c.ink, .medium)
                }
            }
        }
        .padding(.bottom, 14)
    }
}

/// A card whose permission is already on (a returning person): say so, and one tap moves on.
private struct AlreadyOn: View {
    @Environment(\.c) var c
    let onNext: () -> Void
    var body: some View {
        HStack(spacing: 6) {
            Hi("hi_tick", c.accentText, 18)
            Text("Already on for this iPhone").sayd(14, c.accentText, .semibold)
        }
        .padding(.bottom, 12)
        PrimaryButton("Next", icon: "hi_arrow_right", action: onNext)
    }
}

private struct Word: View {
    @Environment(\.c) var c
    let text: String
    var body: some View { Text(text).sayd(30, c.onHero, serif: true, line: 40) }
}

private struct Phrase: View {
    @Environment(\.c) var c
    let text: String
    let after: String
    let step: Int
    let index: Int
    let granted: Bool

    var body: some View {
        let done = step > index && granted
        let now = step == index
        HStack(spacing: 0) {
            HStack(spacing: 2) {
                if done { Hi("hi_tick", c.onHeroAccent, 20).transition(.scale) }
                Text(text).sayd(30, done ? c.onHeroAccent : now ? c.onHero : c.heroWaiting, serif: true, line: 40)
            }
            .background(done ? c.heroAccent : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous).inset(by: -5))
            .padding(.leading, done ? 6 : 0)
            Text(after + " ").sayd(30, c.onHero, serif: true, line: 40).padding(.leading, done ? 6 : 0)
        }
        .animation(.smooth(400), value: done)
    }
}

/// One card of the deck: on top, behind (fanned) or flown out to the right. Transforms only.
private struct SetupCard<Actions: View>: View {
    @Environment(\.c) var c
    let index: Int
    let step: Int
    let fill: Color
    let icon: String
    let title: String
    let text: String
    @ViewBuilder let actions: () -> Actions

    var body: some View {
        let pos = index - step
        GeometryReader { g in
            VStack(alignment: .leading, spacing: 0) {
                if pos <= 0 {
                    Hi(icon, c.accentText, 26).frame(width: 56, height: 56).background(fill == c.surface ? c.accentSoft : c.surface, in: Circle())
                    Text(title).sayd(28, c.ink, serif: true, line: 34).padding(.top, 20).accessibilityAddTraits(.isHeader)
                    Text(text).sayd(15, fill == c.accentSoft ? c.ink : c.muted, line: 22).padding(.top, 10)
                    Spacer(minLength: 16)
                    actions()
                }
            }
            .padding(.horizontal, 24).padding(.vertical, 26)
            .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
            .background(fill, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
            .scaleEffect(pos == 1 ? 0.94 : pos == 2 ? 0.88 : 1, anchor: .bottom)
            .rotationEffect(.degrees(pos < 0 ? 14 : pos == 1 ? -4 : pos == 2 ? 4 : 0), anchor: .bottom)
            .offset(x: pos < 0 ? g.size.width * 1.2 : 0, y: pos == 1 ? -22 : pos == 2 ? -42 : 0)
            .opacity(pos < 0 ? 0 : 1)
            .allowsHitTesting(pos == 0)
            .accessibilityHidden(pos != 0)
        }
    }
}

struct PulsingMic: View {
    @Environment(\.c) var c
    let action: () -> Void
    @State private var on = false
    var body: some View {
        ZStack {
            Circle().strokeBorder(c.heroAccent, lineWidth: 2).frame(width: 96, height: 96)
                .scaleEffect(on ? 1.8 : 1).opacity(on ? 0 : 0.5)
                .animation(on ? .linear(duration: 1.8).repeatForever(autoreverses: false) : .default, value: on)
            Hi("hi_mic", c.onHeroAccent, 36).frame(width: 96, height: 96).background(c.heroAccent, in: Circle())
                .scaleEffect(on ? 1.07 : 1)
                .animation(on ? .easeInOut(duration: 0.9).repeatForever() : .default, value: on)
                .tap("Say your first sentence", scale: 0.9, action)
        }
        .onAppear { if !UIAccessibility.isReduceMotionEnabled { on = true } }
    }
}

/// Lays words out left to right and wraps, like Compose's FlowRow.
struct SentenceFlow: Layout {
    var spacing: CGFloat = 4
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        rows(proposal.width ?? .infinity, subviews).size
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (i, p) in rows(bounds.width, subviews).points.enumerated() {
            subviews[i].place(at: CGPoint(x: bounds.minX + p.x, y: bounds.minY + p.y), proposal: .unspecified)
        }
    }
    private func rows(_ width: CGFloat, _ subviews: Subviews) -> (points: [CGPoint], size: CGSize) {
        var points: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > width { x = 0; y += line + spacing; line = 0 }
            points.append(CGPoint(x: x, y: y))
            x += s.width
            line = max(line, s.height)
            widest = max(widest, x)
        }
        return (points, CGSize(width: widest, height: y + line))
    }
}
