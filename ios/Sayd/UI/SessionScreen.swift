import SwiftUI

/// Session start screen A (Yves, 20 Nov 2026): shown when the Sayd keyboard opens the app to start a session.
/// One sentence, what is kept, and how long the session waits. Vertically centred, like every screen with little content.
struct SessionScreen: View {
    @Bindable var state: SaydState
    @Environment(\.c) var c
    let engine = SessionEngine.shared
    let onClose: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            VStack(spacing: 0) {
                HStack(spacing: 7) {
                    Circle().fill(engine.on ? c.accent : c.muted).frame(width: 7, height: 7)
                    Text(engine.on ? "Session on" : "Starting").sayd(13, c.accentText, .semibold)
                }
                .padding(.horizontal, 12).frame(minHeight: 28)
                .background(c.accentSoft, in: Capsule())
                (Text("Session on.\n").foregroundStyle(c.ink) + Text("Swipe back and tap the mic.").foregroundStyle(c.muted))
                    .font(.serif(34)).lineSpacing(2).multilineTextAlignment(.center)
                    .padding(.top, 26)
                    .accessibilityAddTraits(.isHeader)
                Text("Talk in any app without coming back here. Sayd only uses what you say after you tap the mic. Nothing else is kept or sent.")
                    .sayd(15, c.muted, line: 22).multilineTextAlignment(.center).padding(.top, 18)
                Text("Ends after this long with no talking").sayd(13, c.muted).padding(.top, 28)
                HStack(spacing: 8) {
                    ForEach([(5, "5 min"), (15, "15 min"), (60, "1 hour")], id: \.0) { m, label in
                        let on = state.sessionMinutes == m
                        Text(label).sayd(15, on ? c.onAccent : c.ink, on ? .semibold : .regular)
                            .padding(.horizontal, 16).frame(minHeight: 44)
                            .background(on ? c.accent : c.surface, in: Capsule())
                            .overlay(Capsule().strokeBorder(on ? .clear : c.line, lineWidth: 1))
                            .tap("End after \(label)") {
                                Store.sessionMinutes = m
                                animate(.springy()) { state.sessionMinutes = m }
                            }
                            .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                .padding(.top, 10)
            }
            .padding(.horizontal, 32)
            Spacer()
            VStack(spacing: 4) {
                HStack(spacing: 4) {
                    Text("Swipe right on the bar to go back").sayd(14, c.muted)
                    Hi("hi_arrow", c.muted, 14)
                }
                TextLink("Stay in Sayd", color: c.accentText, action: onClose)
            }
            .padding(.bottom, 16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(c.bg.ignoresSafeArea())
    }
}
