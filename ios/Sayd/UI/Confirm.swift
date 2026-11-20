import SwiftUI

/// Sayd's own dialog, ported from Android's Confirm.kt: a tinted icon, a serif question, what happens in plain words,
/// then Cancel and the action. Destructive actions use the record red. Tapping outside cancels. No shadow.
struct ConfirmDialog: View {
    @Environment(\.c) var c
    let request: ConfirmRequest
    let onClose: () -> Void
    @State private var shown = false

    var body: some View {
        let tint = request.destructive ? c.record : c.accentText
        ZStack {
            Color.black.opacity(c.isDark ? 0.62 : 0.38).ignoresSafeArea()
                .onTapGesture { close() }
                .accessibilityHidden(true)
            VStack(spacing: 0) {
                Hi(request.icon, tint, 26).frame(width: 60, height: 60)
                    .background(request.destructive ? c.record.opacity(0.12) : c.accentSoft, in: Circle())
                    .scaleEffect(shown ? 1 : 0.4).rotationEffect(.degrees(shown ? 0 : -25))
                Text(request.title).sayd(26, c.ink, serif: true, line: 32).multilineTextAlignment(.center).padding(.top, 18)
                    .accessibilityAddTraits(.isHeader)
                Text(request.message).sayd(14, c.muted, line: 20).multilineTextAlignment(.center).padding(.top, 8)
                HStack(spacing: 10) {
                    Text("Cancel").sayd(15, c.ink, .semibold)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(c.isDark ? c.line : c.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .tap("Cancel") { close() }
                    let ink = request.destructive ? c.onRecord : c.onAccent
                    HStack(spacing: 7) {
                        if request.destructive { Hi(request.icon, ink, 16) }
                        Text(request.confirmTitle).sayd(15, ink, .semibold)
                    }
                    .padding(.horizontal, 12)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(request.destructive ? c.record : c.accent, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .tap(request.confirmTitle) { close(then: request.onConfirm) }
                }
                .padding(.top, 22)
            }
            .padding(24)
            .frame(maxWidth: 420)
            .background(c.isDark ? c.sunken : c.surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(c.line, lineWidth: 1))
            .scaleEffect(shown ? 1 : 0.88).offset(y: shown ? 0 : 24)
            .padding(20)
            .accessibilityAddTraits(.isModal)
        }
        .opacity(shown ? 1 : 0)
        .onAppear { animate(.springy(0.68, 420)) { shown = true } }
    }

    private func close(then: @escaping () -> Void = {}) {
        animate(.smooth(160)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.17) { onClose(); then() }
    }
}
