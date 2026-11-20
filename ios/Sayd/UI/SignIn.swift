import SwiftUI

/// Welcome and sign-in, ported from Android's SignIn.kt (option B with option C's welcome picture as the first card).
/// Three welcome cards on the spoken rings pattern, then sign-in rises as a sheet: email, then the 6-digit code.
/// Returning people tap Sign in at the top and skip the cards.
/// iPhone difference: card 2 shows the Sayd keyboard instead of Android's edge tab, and the sheet offers
/// Sign in with Apple where Android offers Google (once the server's native Apple route is live).
struct SignInScreen: View {
    @Environment(\.c) var c
    let onSignedIn: (String, String) -> Void
    @State private var page = 0
    @State private var sheet = false
    @State private var drag: CGFloat = 0

    var body: some View {
        ZStack(alignment: .bottom) {
            c.hero.ignoresSafeArea()
            BrandPattern(name: "pattern_rings", tileWidth: 470, opacity: 0.9).ignoresSafeArea()

            VStack(spacing: 0) {
                HStack {
                    Wordmark(color: c.onHero, height: 22, accent: c.heroAccent)
                    Spacer()
                    if !sheet {
                        Text("Sign in").sayd(14, c.onHero, .semibold)
                            .padding(.horizontal, 18).frame(minHeight: 44)
                            .background(Color.hex(0x08130C).opacity(0.72), in: Capsule())
                            .overlay(Capsule().strokeBorder(.white.opacity(0.2), lineWidth: 1))
                            .tap("Sign in") { animate(.smooth(420)) { sheet = true } }
                    }
                }
                .padding(.top, 14)
                Spacer().frame(height: 24)
                ZStack {
                    ForEach([2, 1, 0], id: \.self) { i in WelcomeCard(index: i, page: page) }
                }
                .frame(maxWidth: 520, maxHeight: .infinity, alignment: .center)
                .gesture(DragGesture(minimumDistance: 20).onEnded { v in
                    animate(.springy(0.85, 260)) {
                        if v.translation.width < -60 && page < 2 { page += 1 } else if v.translation.width > 60 && page > 0 { page -= 1 }
                    }
                })
                Spacer().frame(height: 18)
                HStack(spacing: 6) {
                    ForEach(0..<3, id: \.self) { i in
                        Capsule().fill(i == page ? c.heroAccent : .white.opacity(0.3)).frame(width: i == page ? 20 : 7, height: 7)
                    }
                }
                .animation(.springy(0.8, 500), value: page)
                .accessibilityElement().accessibilityLabel("Card \(page + 1) of 3")
                Spacer().frame(height: 16)
                PrimaryButton(page < 2 ? "Next" : "Get started", icon: page < 2 ? "hi_arrow_right" : nil, fill: c.heroAccent, ink: c.onHeroAccent) {
                    if page < 2 { animate(.springy(0.85, 260)) { page += 1 } } else { animate(.smooth(420)) { sheet = true } }
                }
                Spacer().frame(height: 20)
            }
            .padding(.horizontal, 24)

            if sheet {
                Color.black.opacity(0.6).ignoresSafeArea()
                    .tap("Close sign in", scale: 1) { animate(.smooth(320)) { sheet = false } }
                    .transition(.opacity)
                SignInSheet(onSignedIn: onSignedIn)
                    .transition(.move(edge: .bottom))
            }
        }
    }
}

/// One welcome card: on top, behind (fanned) or flown out to the left. Transforms only.
private struct WelcomeCard: View {
    @Environment(\.c) var c
    let index: Int
    let page: Int

    var body: some View {
        let pos = index - page
        let fill = pos == 0 ? c.surface : pos == 1 ? c.accentSoft : c.sunken
        // Hugs its content, at least 440 tall like Android, so the three cards line up. Never stretched to the screen.
        VStack(alignment: .leading, spacing: 0) {
            if pos <= 0 { content }
        }
        .padding(24)
        .frame(maxWidth: .infinity, minHeight: 440, alignment: .topLeading)
        .background(fill, in: RoundedRectangle(cornerRadius: 32, style: .continuous))
        .scaleEffect(pos == 1 ? 0.94 : pos == 2 ? 0.88 : 1, anchor: .bottom)
        .rotationEffect(.degrees(pos < 0 ? -10 : pos == 1 ? 3 : pos == 2 ? -3 : 0), anchor: .bottom)
        .offset(x: pos < 0 ? -600 : 0, y: pos == 1 ? -16 : pos == 2 ? -30 : 0)
        .opacity(pos < 0 ? 0 : 1)
        .accessibilityHidden(pos != 0)
    }

    @ViewBuilder private var content: some View {
        switch index {
        case 0:
            Label2("You said")
            Text("ok so um tell them the meeting is like moved to three and uh bring the slides")
                .sayd(15, c.muted, line: 21).strikethrough(color: c.muted).padding(.top, 6)
            Label2("Sayd wrote", color: c.accentText).padding(.top, 16)
            Text("The meeting moved to 3pm. Please bring the slides.").sayd(24, c.ink, serif: true, line: 30).padding(.top, 6)
            Text("You talk. Sayd writes.").sayd(30, c.ink, serif: true, line: 36).padding(.top, 24).accessibilityAddTraits(.isHeader)
            Text("Say it the way it comes out. Sayd takes out the ums, fixes the punctuation and keeps your meaning.")
                .sayd(15, c.muted, line: 22).padding(.top, 8)
        case 1:
            CardIcon(icon: "hi_mic")
            Text("Talk in any app").sayd(30, c.ink, serif: true, line: 36).padding(.top, 18).accessibilityAddTraits(.isHeader)
            Text("Switch to the Sayd keyboard in WhatsApp, Gmail and everywhere else you type. Tap the mic, talk, and Sayd types where your cursor is.")
                .sayd(15, c.muted, line: 22).padding(.top, 8)
            // A message box with the Sayd keyboard's talk bar under it, the way it looks in other apps.
            VStack(spacing: 8) {
                Text("Message").sayd(14, c.muted).padding(.horizontal, 14)
                    .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)
                    .background(c.surface, in: Capsule())
                HStack(spacing: 8) {
                    Hi("hi_mic", c.onHero, 16)
                    Text("Tap to talk").sayd(13, c.onHero, .semibold)
                }
                .frame(maxWidth: .infinity, minHeight: 40)
                .background(c.hero, in: Capsule())
            }
            .padding(10)
            .background(c.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .padding(.top, 20)
            .accessibilityHidden(true)
        default:
            CardIcon(icon: "hi_styles")
            Text("Written your way").sayd(30, c.ink, serif: true, line: 36).padding(.top, 18).accessibilityAddTraits(.isHeader)
            Text("Polish, Instant, Structure or Pidgin. Each app can keep its own. Your History stays on your iPhone.")
                .sayd(15, c.muted, line: 22).padding(.top, 8)
            VStack(spacing: 8) {
                ForEach([("Polish", "Can we move it to Friday?"), ("Structure", "Agenda\n• Budget\n• Launch date")], id: \.0) { s, t in
                    VStack(alignment: .leading, spacing: 4) {
                        Label2(s, color: c.accentText)
                        Text(t).sayd(15, c.ink, line: 21)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(c.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }
            .padding(.top, 20)
        }
    }
}

struct CardIcon: View {
    @Environment(\.c) var c
    let icon: String
    var body: some View { Hi(icon, c.accentText, 24).frame(width: 52, height: 52).background(c.accentSoft, in: Circle()) }
}

/// Email, then the 6-digit code. The code fills itself from the keyboard's suggestion and signs in at the sixth digit.
private struct SignInSheet: View {
    @Environment(\.c) var c
    let onSignedIn: (String, String) -> Void
    @State private var email = ""
    @State private var code = ""
    @State private var sent = false
    @State private var busy = false
    @State private var message: String?
    @State private var wait = 0
    @FocusState private var focus: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Capsule().fill(c.line).frame(width: 36, height: 4).frame(maxWidth: .infinity).padding(.bottom, 16)
            if !sent {
                Text("Sign in or create your account").sayd(26, c.ink, serif: true, line: 32).accessibilityAddTraits(.isHeader)
                Text("Use the same email as on your computer and your plan comes with you.").sayd(14, c.muted, line: 20).padding(.top, 6)
                // Apple and Google side by side, like the Mac (option C, 10 Nov), in Android's button style.
                HStack(spacing: 10) {
                    ProviderButton(title: "Apple", busy: busyWith == "apple") {
                        Image("logo_apple").renderingMode(.template).resizable().scaledToFit().frame(width: 18, height: 18).foregroundStyle(c.ink)
                    } action: { provider("apple") }
                    .accessibilityLabel("Continue with Apple")
                    ProviderButton(title: "Google", busy: busyWith == "google") {
                        Image("logo_google").resizable().scaledToFit().frame(width: 18, height: 18)
                    } action: { provider("google") }
                    .accessibilityLabel("Continue with Google")
                }
                .padding(.top, 16)
                HStack(spacing: 12) {
                    Rectangle().fill(c.line).frame(height: 1)
                    Text("or use your email").sayd(13, c.muted).fixedSize()
                    Rectangle().fill(c.line).frame(height: 1)
                }
                .padding(.vertical, 14)
                TextField("", text: $email, prompt: Text(verbatim: "you@example.com").foregroundStyle(c.muted))
                    .font(.geist(17)).foregroundStyle(c.ink).tint(c.accent)
                    .keyboardType(.emailAddress).textContentType(.emailAddress)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .submitLabel(.send).onSubmit(send)
                    .focused($focus)
                    .padding(.horizontal, 16).frame(minHeight: 54)
                    .background(c.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .accessibilityLabel("Email")
                PrimaryButton(busy ? "Sending" : "Send me a code", action: send).padding(.top, 12)
            } else {
                Text("Enter the code").sayd(26, c.ink, serif: true, line: 32).accessibilityAddTraits(.isHeader)
                Text("We sent 6 digits to \(email).").sayd(14, c.muted, line: 20).padding(.top, 6)
                CodeBoxes(code: $code) { if $0.count == 6 { verify() } }.padding(.top, 16)
                HStack {
                    TextLink("Change email") { animate(.smooth(250)) { sent = false; message = nil } }
                    Spacer()
                    if wait > 0 { Text(String(format: "Resend in 0:%02d", wait)).sayd(13, c.muted) }
                    else { TextLink("Send it again", action: send) }
                }
                .padding(.top, 6)
                if busy { Text("Signing in").sayd(13, c.muted).padding(.top, 4) }
            }
            if let message { Text(message).sayd(14, c.accentText, .medium).padding(.top, 10) }
            HStack(spacing: 0) {
                Text("By continuing you agree to Sayd's ").sayd(12, c.muted)
                Link(destination: URL(string: "https://getsayd.xyz/terms")!) { Text("Terms").font(.geist(12)).underline().foregroundStyle(c.accentText) }
                Text(" and ").sayd(12, c.muted)
                Link(destination: URL(string: "https://getsayd.xyz/privacy")!) { Text("Privacy Policy").font(.geist(12)).underline().foregroundStyle(c.accentText) }
                Text(".").sayd(12, c.muted)
            }
            .padding(.top, 14).frame(minHeight: 32)
        }
        .padding(.horizontal, 24).padding(.top, 12).padding(.bottom, 20)
        .frame(maxWidth: 560)
        .background(c.surface, in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous))
        .background(c.surface.ignoresSafeArea(edges: .bottom).padding(.top, 40))
        .animation(.smooth(250), value: sent)
        .task(id: wait) {
            if wait > 0 { try? await Task.sleep(for: .seconds(1)); wait -= 1 }
        }
        .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { focus = true } }
    }

    private func send() {
        guard !busy else { return }
        guard email.contains("@"), email.contains(".") else { message = "Type your email address."; return }
        busy = true; message = nil
        Task {
            do {
                try await Api.startEmail(email.trimmingCharacters(in: .whitespaces))
                sent = true; code = ""; wait = 30
            } catch { message = error.localizedDescription }
            busy = false
        }
    }

    private func verify() {
        guard !busy, code.count == 6 else { return }
        busy = true; message = nil
        Task {
            do {
                let token = try await Api.verifyEmail(email.trimmingCharacters(in: .whitespaces), code: code)
                onSignedIn(token, email)
            } catch {
                message = error.localizedDescription
                code = ""
            }
            busy = false
        }
    }

    @State private var busyWith: String?

    private func provider(_ which: String) {
        guard !busy, busyWith == nil else { return }
        busyWith = which; message = nil
        Task {
            do {
                let (token, mail) = which == "apple" ? try await WebSignIn.apple() : try await WebSignIn.google()
                onSignedIn(token, mail)
            } catch {
                if let m = (error as? LocalizedError)?.errorDescription { message = m }
            }
            busyWith = nil
        }
    }
}

/// A white sign-in button with the provider's own logo and a hairline border (Android's GoogleButton).
private struct ProviderButton<Logo: View>: View {
    @Environment(\.c) var c
    let title: String
    let busy: Bool
    @ViewBuilder let logo: () -> Logo
    let action: () -> Void
    var body: some View {
        HStack(spacing: 10) {
            if busy { ProgressView().tint(c.ink).frame(width: 18, height: 18) } else { logo() }
            Text(title).sayd(15, c.ink, .semibold)
        }
        .frame(maxWidth: .infinity, minHeight: 52)
        .background(c.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(c.line, lineWidth: 1))
        .tap("Continue with \(title)", action)
    }
}

/// Six boxes over one hidden field, so the keyboard's code suggestion and paste fill all six at once (Android's CodeBoxes).
private struct CodeBoxes: View {
    @Environment(\.c) var c
    @Binding var code: String
    let onChange: (String) -> Void
    @FocusState private var focus: Bool

    var body: some View {
        let chars = Array(code)
        HStack(spacing: 8) {
            ForEach(0..<6, id: \.self) { i in
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(c.sunken)
                    .aspectRatio(0.82, contentMode: .fit)
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(i == code.count && focus ? c.accent : .clear, lineWidth: 2))
                    .overlay(Text(i < chars.count ? String(chars[i]) : "").sayd(24, c.ink, .semibold))
            }
        }
        .frame(maxWidth: .infinity)
        .background(
            // The real field: invisible, behind the boxes. It takes the typing, paste and the code from Messages or Mail.
            TextField("", text: $code)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .focused($focus)
                .opacity(0.02)
                .onChange(of: code) { _, new in
                    let digits = String(new.filter(\.isNumber).prefix(6))
                    if digits != new { code = digits }
                    onChange(digits)
                }
                .accessibilityLabel("6-digit code, \(code.count) typed")
        )
        .contentShape(Rectangle())
        .onTapGesture { focus = true }
        .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { focus = true } }
    }
}
