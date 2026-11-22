import SwiftUI

/// The feedback screens from Android build 22, as dialogs over Sayd's window (Yves, 22 Nov 2026): every one uses the
/// same card and heading, text reads from the left, the face is the centrepiece of the week question, and Back on
/// the feedback sheet returns to the week question with the answer kept. Logic in Feedback.swift.
struct FeedbackHost: View {
    @ObservedObject var state: AppState
    @State private var shown = false

    var body: some View {
        if let sheet = state.feedback {
            ZStack {
                Color.black.opacity(shown ? 0.38 : 0)
                    .ignoresSafeArea()
                    .contentShape(Rectangle())
                    .onTapGesture { close() }

                FeedbackCard {
                    switch sheet {
                    case .week(let moment, let start):
                        WeekQuestion(state: state, moment: moment, start: start, close: close)
                    case .tell(let source, let answer, let style, let app, let fromWeek):
                        TellUs(state: state, source: source, answer: answer, style: style, app: app, fromWeek: fromWeek, close: close)
                            .id("\(source.rawValue)-\(answer ?? "")-\(fromWeek ?? "")")
                    case .thanks:
                        ThanksView(close: close)
                    }
                }
                .animation(.snappy(duration: 0.28), value: sheet)
                .scaleEffect(shown ? 1 : 0.9)
                .offset(y: shown ? 0 : 20)
                .opacity(shown ? 1 : 0)
            }
            .onKeyPress(.escape) { close(); return .handled }
            .onAppear { withAnimation(.spring(duration: 0.42, bounce: 0.28)) { shown = true } }
            .onDisappear { shown = false }
        }
    }

    private func close() {
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { state.feedback = nil }
    }
}

/// The one card every feedback screen sits in (Android's SheetSurface).
private struct FeedbackCard<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .padding(28)
            .frame(width: 440)
            .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
    }
}

/// Title and line under it, left-aligned, with Back above when there's somewhere to go back to.
private struct FeedbackHeading: View {
    let title: String
    var sub: String? = nil
    var back: (() -> Void)? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let back {
                Button(action: back) {
                    HStack(spacing: 6) {
                        HugeIcon("hi-arrow", size: 15).rotationEffect(.degrees(180))
                        Text("Back").font(.geist(13, .medium))
                    }
                    .foregroundStyle(Palette.ink)
                    .frame(height: 28)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .padding(.bottom, 4)
            }
            Text(title)
                .font(.serif(26))
                .tracking(-0.4)
                .fixedSize(horizontal: false, vertical: true)
            if let sub {
                Text(sub)
                    .font(.geist(13))
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: The week question

private let answers: [(key: String, label: String)] = [("bad", "Not good"), ("okay", "Okay"), ("great", "Great")]

private struct WeekQuestion: View {
    @ObservedObject var state: AppState
    let moment: String
    let start: String
    let close: () -> Void
    @State private var picked = "great"

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            FeedbackHeading(title: "How was this week with Sayd?", sub: "Your answer helps decide what gets fixed next.")
            WeekFace(answer: picked)
                .frame(width: 190, height: 190)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 22)
            Segmented(options: answers.map { (value: $0.key, label: $0.label, icon: nil) }, selection: $picked)
                .frame(maxWidth: .infinity)
            Button("Continue") { next() }
                .buttonStyle(PrimaryButton())
                .frame(maxWidth: .infinity)
                .controlSize(.large)
                .padding(.top, 22)
            Button("Not now") { close() }
                .buttonStyle(.pointer)
                .font(.geist(13, .medium))
                .foregroundStyle(Palette.muted)
                .frame(maxWidth: .infinity)
                .frame(height: 32)
                .padding(.top, 6)
        }
        .onAppear {
            picked = start
            Feedback.asked(moment)
        }
    }

    private func next() {
        if picked == "great" {
            Feedback.saidGreat()
            let opened = Feedback.openReview()
            Task { await Feedback.send(.week, answer: "great", reviewed: opened) }
            if opened { close() } else { state.feedback = .thanks }
        } else {
            state.feedback = .tell(source: .week, answer: picked, fromWeek: moment)
        }
    }
}

/// The approved face (Yves, 20 Nov 2026), drawn like Android's: the app icon's dark green tile, two tall word blocks
/// for eyes, and three word blocks for a mouth that bends into a smile, a flat line or a frown. Okay's middle block
/// is dashed like an um Sayd removes, and Not good's whole mouth is dashed.
struct WeekFace: View {
    let answer: String

    var body: some View {
        let bend: Double = answer == "great" ? 1 : answer == "okay" ? 0 : -1
        let solid: [Double] = answer == "great" ? [1, 1, 1] : answer == "okay" ? [1, 0, 1] : [0, 0, 0]
        let color: Color = answer == "great" ? Color(nsColor: NSColor(hex: 0x4ADE80)) : answer == "okay" ? Color(nsColor: NSColor(hex: 0xE7B04A)) : Color(nsColor: NSColor(hex: 0xF08A8A))
        FaceShape(bend: bend, solid0: solid[0], solid1: solid[1], solid2: solid[2], color: color)
            .animation(.spring(duration: 0.45, bounce: 0.35), value: answer)
            .accessibilityElement()
            .accessibilityLabel(answer == "great" ? "A smiling face" : answer == "okay" ? "A face with a flat mouth" : "A frowning face")
    }
}

private struct FaceShape: View, Animatable {
    var bend: Double
    var solid0: Double
    var solid1: Double
    var solid2: Double
    let color: Color

    var animatableData: AnimatablePair<Double, AnimatablePair<Double, AnimatablePair<Double, Double>>> {
        get { AnimatablePair(bend, AnimatablePair(solid0, AnimatablePair(solid1, solid2))) }
        set { bend = newValue.first; solid0 = newValue.second.first; solid1 = newValue.second.second.first; solid2 = newValue.second.second.second }
    }

    var body: some View {
        Canvas { ctx, size in
            let k = min(size.width, size.height) / 160
            func r(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> CGRect { CGRect(x: x * k, y: y * k, width: w * k, height: h * k) }
            ctx.fill(Path(roundedRect: r(6, 6, 148, 148), cornerRadius: 48 * k), with: .color(Palette.hero))
            for x in [47.0, 93.0] {
                ctx.fill(Path(roundedRect: r(x, 44, 20, 30), cornerRadius: 10 * k), with: .color(color))
            }
            let widths = [18.0, 26.0, 18.0]
            let gap = 4.0
            let total = widths.reduce(0, +) + gap * Double(widths.count - 1)
            let d = 16.0
            let solids = [solid0, solid1, solid2]
            var x = 80 - total / 2
            for (i, w) in widths.enumerated() {
                let cx = x + w / 2
                let t = (cx - 80) / (total / 2)
                let y = 106 + bend * d * (1 - t * t) - bend * d * 0.5
                let angle = atan2(-bend * d * 2 * t / (total / 2), 1) * 0.7
                var c = ctx
                c.translateBy(x: cx * k, y: y * k)
                c.rotate(by: .radians(angle))
                let a = solids[i]
                if a > 0.01 {
                    c.fill(Path(roundedRect: CGRect(x: -w / 2 * k, y: -6.5 * k, width: w * k, height: 13 * k), cornerRadius: 6.5 * k),
                           with: .color(color.opacity(a)))
                }
                if a < 0.99 {
                    c.stroke(Path(roundedRect: CGRect(x: (-w / 2 + 1) * k, y: -5.5 * k, width: (w - 2) * k, height: 11 * k), cornerRadius: 5.5 * k),
                             with: .color(color.opacity(1 - a)),
                             style: StrokeStyle(lineWidth: 2 * k, dash: [3.5 * k, 2.5 * k]))
                }
                x += w + gap
            }
        }
    }
}

// MARK: The feedback sheet

private struct TellUs: View {
    @ObservedObject var state: AppState
    let source: Feedback.Source
    let answer: String?
    let style: String?
    let app: String?
    let fromWeek: String?
    let close: () -> Void
    @State private var ticked: Set<String> = []
    @State private var text = ""
    @State private var details = true
    @State private var busy = false
    @State private var problem: String?
    @State private var sent = false
    @State private var goingBack = false
    @FocusState private var typing: Bool

    private var title: (String, String) {
        if source == .failed { return ("What went wrong?", "Tick any that apply, then add a line if you want.") }
        if answer != nil { return ("What could be better?", "Tick any that apply, then add a line if you want.") }
        return ("Tell us more", "What should we fix or add?")
    }

    private var ready: Bool { !busy && (!ticked.isEmpty || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || answer != nil) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            FeedbackHeading(title: title.0, sub: title.1, back: fromWeek.map { moment in {
                goingBack = true
                state.feedback = .week(moment: moment, start: answer ?? "great")
            } })

            FlowLayout(spacing: 8) {
                ForEach(Feedback.reasons, id: \.key) { reason in
                    let on = ticked.contains(reason.key)
                    Button {
                        withAnimation(.snappy(duration: 0.18)) {
                            if on { ticked.remove(reason.key) } else { ticked.insert(reason.key) }
                        }
                    } label: {
                        HStack(spacing: 6) {
                            if on { HugeIcon("hi-check", size: 14) }
                            Text(reason.label).font(.geist(12.5, .medium))
                        }
                        .foregroundStyle(on ? Palette.accentText : Palette.ink)
                        .padding(.horizontal, 12)
                        .frame(height: 32)
                        .background(Capsule().fill(on ? Palette.accentSoft : Palette.sunken))
                        .overlay(Capsule().strokeBorder(on ? Palette.accent : .clear, lineWidth: 1.5))
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.pointer)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.top, 16)

            ZStack(alignment: .topLeading) {
                if text.isEmpty {
                    Text(answer != nil || source == .failed ? "Anything else? (optional)" : "Write a line or two")
                        .font(.geist(13))
                        .foregroundStyle(Palette.muted)
                        .padding(.top, 1)
                        .padding(.leading, 5)
                        .allowsHitTesting(false)
                }
                TextEditor(text: $text)
                    .font(.geist(13))
                    .scrollContentBackground(.hidden)
                    .focused($typing)
                    .onChange(of: text) { _, value in if value.count > 2000 { text = String(value.prefix(2000)) } }
                    .accessibilityLabel("Your message")
            }
            .padding(10)
            .frame(height: 104)
            .background(RoundedRectangle(cornerRadius: 14).fill(Palette.sunken))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(typing ? Palette.accent : .clear, lineWidth: 2))
            .animation(.easeOut(duration: 0.15), value: typing)
            .padding(.top, 14)

            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Include app details").font(.geist(13, .medium))
                    Text("Version, Mac model and the last error. Never your words.")
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                SaydSwitch(isOn: $details)
            }
            .padding(.top, 14)

            if let problem {
                Text(problem)
                    .font(.geist(12.5))
                    .foregroundStyle(Palette.record)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 10)
                    .transition(.opacity)
            }

            Button(action: send) {
                HStack(spacing: 7) {
                    if busy { Spinner(color: Palette.onAccent) }
                    Text(busy ? "Sending…" : "Send")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButton())
            .disabled(!ready)
            .padding(.top, 16)
        }
        .onDisappear {
            // Okay or Not good closed without sending: the answer still counts, with nothing else. Going back to
            // the week question doesn't count as an answer yet.
            if !sent, !goingBack, let answer {
                Task { await Feedback.send(source, answer: answer, style: style, app: app, details: false) }
            }
        }
    }

    private func send() {
        guard ready else { return }
        busy = true
        problem = nil
        let picked = Feedback.reasons.map(\.key).filter { ticked.contains($0) }
        Task {
            let error = await Feedback.send(source, answer: answer, reasons: picked, message: text, style: style, app: app, details: details)
            busy = false
            if let error {
                withAnimation(.snappy(duration: 0.2)) { problem = error }
            } else {
                sent = true
                state.feedback = .thanks
            }
        }
    }
}

// MARK: Thank you

private struct ThanksView: View {
    let close: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HugeIcon("hi-check", size: 24)
                .foregroundStyle(Palette.accentText)
                .frame(width: 52, height: 52)
                .background(Circle().fill(Palette.accentSoft))
                .padding(.bottom, 14)
            FeedbackHeading(title: "Thank you", sub: "Yves reads every message. If you asked something, the reply comes to your email.")
            Button { close() } label: { Text("Done").frame(maxWidth: .infinity) }
                .buttonStyle(SoftButton())
                .padding(.top, 18)
        }
        .task {
            try? await Task.sleep(for: .seconds(3))
            close()
        }
    }
}

/// Lays chips out in rows, wrapping to the next row when one doesn't fit.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width { y += row + spacing; x = 0; row = 0 }
            x += size.width + spacing
            row = max(row, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: width.isFinite ? width : widest, height: y + row)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX { y += row + spacing; x = bounds.minX; row = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            row = max(row, size.height)
        }
    }
}
