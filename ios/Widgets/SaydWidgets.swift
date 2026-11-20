import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct SaydWidgets: WidgetBundle {
    var body: some Widget {
        SessionLiveActivity()
    }
}

/// Live Activity B, word blocks (Yves, 20 Nov 2026), with the waiting state between dictations.
/// Evergreen hero colours, the same values as the app's Theme.
private enum LA {
    static let hero = Color(red: 0x12 / 255, green: 0x30 / 255, blue: 0x1F / 255)
    static let accent = Color(red: 0x4A / 255, green: 0xDE / 255, blue: 0x80 / 255)
    static let onAccent = Color(red: 0x08 / 255, green: 0x13 / 255, blue: 0x0C / 255)
    static let onHero = Color(red: 0xEE / 255, green: 0xF6 / 255, blue: 0xF0 / 255)
    static let muted = Color(red: 0xB9 / 255, green: 0xCD / 255, blue: 0xC0 / 255)
    static func font(_ size: CGFloat, _ bold: Bool = false) -> Font { .custom(bold ? "Geist-SemiBold" : "Geist-Regular", size: size) }
}

/// Twelve word blocks: lit and tall while you talk, faint while waiting.
private struct Blocks: View {
    let levels: [Double]
    let live: Bool
    var height: CGFloat = 26
    var body: some View {
        HStack(spacing: 4) {
            ForEach(0..<12, id: \.self) { i in
                let v = i < levels.count ? levels[i] : 0
                RoundedRectangle(cornerRadius: 2.5)
                    .fill(live && v > 0.08 ? LA.accent : LA.accent.opacity(live ? 0.35 : 0.22))
                    .frame(width: 9, height: max(9, height * (live ? 0.35 + 0.65 * v : 0.35)))
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}

private struct RoundIntentButton<I: AppIntent>: View {
    let intent: I
    let icon: String
    let label: String
    let fill: Color
    let ink: Color
    var body: some View {
        Button(intent: intent) {
            Image(icon).renderingMode(.template).resizable().scaledToFit().frame(width: 20, height: 20).foregroundStyle(ink)
                .frame(width: 44, height: 44).background(fill, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

struct SessionLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SessionActivityAttributes.self) { context in
            LockScreenView(state: context.state)
                .activityBackgroundTint(LA.hero)
                .activitySystemActionForegroundColor(LA.onHero)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 10) {
                        Text(title(s) + " · " + s.style).font(LA.font(14)).foregroundStyle(LA.muted)
                        Blocks(levels: s.levels, live: s.phase == "listening")
                        HStack(spacing: 8) {
                            if s.phase == "listening" {
                                Button(intent: SessionCancelIntent()) {
                                    Text("Cancel").font(LA.font(15)).foregroundStyle(LA.onHero).frame(maxWidth: .infinity, minHeight: 40)
                                        .background(Color.white.opacity(0.12), in: Capsule())
                                }.buttonStyle(.plain)
                                Button(intent: SessionDoneIntent()) {
                                    Text("Done").font(LA.font(15, true)).foregroundStyle(LA.onAccent).frame(maxWidth: .infinity, minHeight: 40)
                                        .background(LA.accent, in: Capsule())
                                }.buttonStyle(.plain)
                            } else if s.phase == "ready" {
                                Button(intent: SessionEndIntent()) {
                                    Text("End session").font(LA.font(15)).foregroundStyle(LA.onHero).frame(maxWidth: .infinity, minHeight: 40)
                                        .background(Color.white.opacity(0.12), in: Capsule())
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                }
            } compactLeading: {
                Blocks(levels: Array(s.levels.suffix(5)) + Array(repeating: 0, count: 7), live: s.phase == "listening", height: 14)
                    .frame(width: 44, alignment: .leading).clipped()
            } compactTrailing: {
                timer(s).font(LA.font(13)).foregroundStyle(LA.onHero).frame(width: 40)
            } minimal: {
                Circle().fill(LA.accent).frame(width: 10, height: 10)
            }
            .keylineTint(LA.accent)
        }
    }
}

private func title(_ s: SessionActivityAttributes.ContentState) -> String {
    switch s.phase {
    case "listening": "Listening"
    case "writing": "Writing"
    default: "Session on"
    }
}

/// While listening, how long you've talked. Otherwise, how long the session has left.
@ViewBuilder
private func timer(_ s: SessionActivityAttributes.ContentState) -> some View {
    if s.phase == "listening", let start = s.startedAt {
        Text(timerInterval: start...Date.distantFuture, countsDown: false).monospacedDigit().multilineTextAlignment(.trailing)
    } else {
        Text(timerInterval: Date()...max(Date(), s.endsAt), countsDown: true).monospacedDigit().multilineTextAlignment(.trailing)
    }
}

private struct LockScreenView: View {
    let state: SessionActivityAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(title(state)).font(LA.font(15, true)).foregroundStyle(LA.onHero)
                Spacer()
                timer(state).font(LA.font(14)).foregroundStyle(LA.muted).frame(maxWidth: 70, alignment: .trailing)
            }
            Blocks(levels: state.levels, live: state.phase == "listening").frame(maxWidth: .infinity)
            HStack {
                Group {
                    if state.phase == "ready" {
                        Text("\(state.style) · ") + Text(timerInterval: Date()...max(Date(), state.endsAt), countsDown: true) + Text(" left in this session")
                    } else {
                        Text(state.phase == "writing" ? "Writing in \(state.style)" : "\(state.style) · tap the tick when you're done")
                    }
                }
                .font(LA.font(13)).foregroundStyle(LA.muted).lineLimit(1)
                Spacer()
                if state.phase == "listening" {
                    RoundIntentButton(intent: SessionDoneIntent(), icon: "hi_tick", label: "Done", fill: LA.accent, ink: LA.onAccent)
                } else if state.phase == "ready" {
                    Button(intent: SessionEndIntent()) {
                        Text("End").font(LA.font(14, true)).foregroundStyle(LA.onHero).padding(.horizontal, 16).frame(height: 36)
                            .background(Color.white.opacity(0.14), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("End session")
                }
            }
        }
        .padding(16)
    }
}
