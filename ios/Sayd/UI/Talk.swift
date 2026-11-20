import SwiftUI

/// The talk screen (Android's Flood): Evergreen grows out of the mic as a circle and fills the screen.
/// The first dictation grows from the big mic in the middle of setup.
struct TalkScreen: View {
    @Bindable var state: SaydState
    let talk: TalkController
    /// Called once the circle has shrunk back into the mic.
    let onGone: () -> Void
    @Environment(\.c) var c
    @State private var grown = false
    /// What was on screen when it closed, kept while the circle shrinks.
    @State private var last: Talk = .listening

    var body: some View {
        GeometryReader { g in
            // Closing always goes back into the Home mic, even after the first dictation started in the middle.
            let origin = state.firstTalk && state.screen == .setup && state.talk != .closed
                ? CGPoint(x: g.size.width / 2, y: g.size.height * 0.62)
                : CGPoint(x: g.size.width - 48, y: g.size.height - 40)
            let maxR = hypot(g.size.width, g.size.height) * 1.05
            ZStack {
                c.hero
                BrandPattern(name: "pattern_rings", tileWidth: 470, opacity: 0.9)
                content
                    .padding(.horizontal, 24).padding(.vertical, 20)
                    .padding(.top, Self.insets.top).padding(.bottom, Self.insets.bottom)
                    .animation(.smooth(260), value: kind)
            }
            .mask {
                Circle().frame(width: grown ? maxR * 2 : 0, height: grown ? maxR * 2 : 0).position(origin)
            }
            .ignoresSafeArea()
            .onAppear { animate(.smooth(600)) { grown = true } }
            .onChange(of: state.talk) { old, new in
                if new == .closed {
                    last = old
                    animate(.smooth(520)) { grown = false }
                    DispatchQueue.main.asyncAfter(deadline: .now() + (UIAccessibility.isReduceMotionEnabled ? 0 : 0.53)) { onGone() }
                } else if !grown {
                    animate(.smooth(600)) { grown = true }
                }
            }
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
    }

    /// The screen ignores the safe area so the circle can fill it, so the content reads the window's insets itself.
    static var insets: UIEdgeInsets {
        (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.keyWindow?.safeAreaInsets ?? .zero
    }

    private var kind: Int {
        switch state.talk {
        case .closed: 0
        case .listening: 1
        case .writing: 2
        case .result: 3
        case .problem: 4
        }
    }

    @ViewBuilder private var content: some View {
        switch state.talk == .closed ? last : state.talk {
        case .closed: Color.clear
        case .listening: Listening(state: state, talk: talk).transition(.opacity)
        case let .writing(mode): Writing(mode: mode).transition(.opacity)
        case let .result(raw, text, mode, note):
            ResultView(state: state, raw: raw, text: text, mode: mode, note: note, talk: talk).transition(.opacity)
        case let .problem(message):
            Problem(message: message, onClose: { talk.cancel(state) }, onAgain: { state.talk = .closed; talk.start(state, first: state.firstTalk) })
                .transition(.opacity)
        }
    }
}

private struct Listening: View {
    @Bindable var state: SaydState
    let talk: TalkController
    @Environment(\.c) var c
    @State private var seconds = 0

    var body: some View {
        GeometryReader { g in
            let short = g.size.height < 520
            VStack(alignment: .leading, spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        Label2(state.firstTalk ? "Listening · your first one" : "Listening", color: c.heroAccent)
                        Text("Talk like you would to a friend. Tap the tick when you're done.")
                            .sayd(short ? 22 : 30, c.onHero, serif: true, line: short ? 28 : 38)
                            .padding(.top, short ? 8 : 16)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .scrollBounceBehavior(.basedOnSize)
                VoiceWave(levels: { talk.recorder?.waveLevels($0) ?? Array(repeating: 0, count: $0) }, color: c.heroAccent)
                    .frame(height: short ? 48 : 96)
                Text(String(format: "0:%02d", seconds)).sayd(13, c.onHeroMuted).padding(.top, short ? 4 : 10)
                Spacer().frame(height: short ? 8 : 24)
                if !short { Label2("Write it in", color: c.onHeroMuted).padding(.leading, 4).padding(.bottom, 8) }
                StylePill(mode: state.mode, dark: true) { m in animate(.springy()) { state.pickMode(m) } }
                HStack {
                    RoundButton(icon: "hi_cancel", label: "Cancel", fill: .white.opacity(0.25), ink: c.onHero) { talk.cancel(state) }
                    Spacer()
                    RoundButton(icon: "hi_tick", label: "Done", fill: c.heroAccent, ink: c.onHeroAccent) { talk.finish(state) }
                }
                .padding(.top, short ? 10 : 22)
            }
        }
        .task { while !Task.isCancelled { try? await Task.sleep(for: .seconds(1)); seconds += 1 } }
    }
}

private struct Writing: View {
    let mode: String
    @Environment(\.c) var c
    @State private var on = false
    var body: some View {
        HStack(spacing: 10) {
            Text("Writing in \(Writer.shortTitle(mode))").sayd(16, c.onHero, .medium)
            HStack(spacing: 4) {
                ForEach(0..<3, id: \.self) { i in
                    Circle().fill(c.heroAccent).frame(width: 6, height: 6).opacity(on ? 1 : 0.3)
                        .animation(.easeInOut(duration: 0.5).repeatForever().delay(Double(i) * 0.15), value: on)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .combine)
        .onAppear { if !UIAccessibility.isReduceMotionEnabled { on = true } }
    }
}

private struct ResultView: View {
    @Bindable var state: SaydState
    let raw: String, text: String, mode: String, note: String?
    let talk: TalkController
    @Environment(\.c) var c
    @State private var shown = false

    var body: some View {
        let count = text.split(whereSeparator: \.isWhitespace).filter { $0.contains { $0.isLetter || $0.isNumber } }.count
        VStack(alignment: .leading, spacing: 0) {
            Label2("\(Writer.shortTitle(mode)) · \(count) \(count == 1 ? "word" : "words")", color: c.heroAccent)
            ScrollView {
                Text(text).sayd(32, c.onHero, serif: true, line: 40)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .opacity(shown ? 1 : 0).offset(y: shown ? 0 : 8)
                    .textSelection(.enabled)
            }
            .padding(.top, 16)
            if let note { Text(note).sayd(13, c.onHeroMuted, line: 19).padding(.bottom, 12) }
            Label2("Try another style", color: c.onHeroMuted).padding(.leading, 4).padding(.bottom, 8)
            StylePill(mode: mode, dark: true) { if $0 != mode { talk.restyle(state, $0) } }
            HStack(spacing: 10) {
                PrimaryButton("Copy and close", icon: "hi_copy", fill: c.heroAccent, ink: c.onHeroAccent) { talk.copyAndClose(state) }
                PrimaryButton("Again", icon: "hi_undo", fill: .white.opacity(0.12), ink: c.onHero) {
                    state.talk = .closed
                    talk.start(state, first: state.firstTalk)
                }
                .fixedSize(horizontal: true, vertical: false)
            }
            .padding(.top, 18)
        }
        .onAppear { animate(.smooth(min(1100, Double(count) * 45 + 200))) { shown = true } }
    }
}

private struct Problem: View {
    let message: String
    let onClose: () -> Void
    let onAgain: () -> Void
    @Environment(\.c) var c
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Hi("hi_alert", c.heroAccent, 28)
            Text(message).sayd(26, c.onHero, serif: true, line: 34).padding(.top, 14)
            Spacer()
            HStack(spacing: 10) {
                PrimaryButton("Try again", icon: "hi_mic", fill: c.heroAccent, ink: c.onHeroAccent, action: onAgain)
                PrimaryButton("Close", fill: .white.opacity(0.12), ink: c.onHero, action: onClose).fixedSize(horizontal: true, vertical: false)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onAppear { UIAccessibility.post(notification: .announcement, argument: message) }
    }
}

private struct RoundButton: View {
    let icon: String, label: String, fill: Color, ink: Color
    let action: () -> Void
    var body: some View {
        Hi(icon, ink, 26).frame(width: 64, height: 64).background(fill, in: Circle()).tap(label, scale: 0.9, action)
    }
}

/// The voice wave, like the Mac's pill: the newest loudness enters on the right and the bars scroll left.
struct VoiceWave: View {
    let levels: (Int) -> [Float]
    let color: Color
    var bars = 36
    @State private var shown: [Float] = Array(repeating: 0, count: 36)

    var body: some View {
        Canvas { ctx, size in
                let gap: CGFloat = 4
                let w = min(6, (size.width - gap * CGFloat(bars - 1)) / CGFloat(bars))
                var x = (size.width - (w * CGFloat(bars) + gap * CGFloat(bars - 1))) / 2
                let minH: CGFloat = 6
                for i in 0..<bars {
                    let h = minH + (size.height - minH) * CGFloat(shown[i])
                    let rect = CGRect(x: x, y: (size.height - h) / 2, width: w, height: h)
                    ctx.fill(Path(roundedRect: rect, cornerRadius: w / 2), with: .color(color.opacity(0.45 + 0.55 * Double(i + 1) / Double(bars))))
                    x += w + gap
                }
            }
            .task(id: 0) {
                while !Task.isCancelled {
                    let target = levels(bars)
                    for i in 0..<bars { shown[i] += (target[i] - shown[i]) * 0.35 }
                    try? await Task.sleep(for: .milliseconds(16))
                }
            }
        .accessibilityLabel("Your voice")
    }
}
