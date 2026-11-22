import AppKit
import SwiftUI

// The account screens Yves approved on 4 Nov 2026 (designs-account-v1):
// 1. Sign in (setup's first phase, and on its own if you're signed out),
// 2. Settings, Plan and account (Free and Pro),
// 3. The sheet that appears when this week's cloud words are used up.

// MARK: - Shared pieces

/// The big 48pt buttons on the sign-in screens and plan cards.
struct BigButton: ButtonStyle {
    enum Kind { case white, green }
    var kind: Kind = .green
    var enabled = true

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(15, .semibold))
            .foregroundStyle(kind == .green ? (enabled ? Palette.onAccent : Palette.muted) : Palette.ink)
            .padding(.horizontal, 20)
            .frame(maxWidth: .infinity)
            .frame(height: 48)
            .background(RoundedRectangle(cornerRadius: 12)
                .fill(kind == .green ? (enabled ? Palette.accent : Palette.sunken) : Palette.surface))
            .overlay {
                if kind == .white { RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line) }
            }
            .contentShape(Rectangle())
            .modifier(Springy(pressed: configuration.isPressed, lift: enabled))
    }
}

/// A small turning circle for "working on it".
struct Spinner: View {
    var size: CGFloat = 16
    var color: Color = Palette.muted
    @State private var turning = false

    var body: some View {
        Circle()
            .trim(from: 0.15, to: 0.85)
            .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round))
            .frame(width: size, height: size)
            .rotationEffect(.degrees(turning ? 360 : 0))
            .onAppear {
                withAnimation(.linear(duration: 0.8).repeatForever(autoreverses: false)) { turning = true }
            }
    }
}

/// A list item with a small check, used on the plan cards.
private struct CheckItem: View {
    let text: String
    var gold = false

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            HugeIcon("hi-check", size: 11)
                .foregroundStyle(gold ? Palette.accentText : Palette.accentText)
                .frame(width: 18, height: 18)
                .background(Circle().fill(gold ? Palette.accentSoft : Palette.accentSoft))
            Text(text)
                .font(.geist(13))
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
    }
}

private enum PlanCopy {
    static let free = [
        "Unlimited private dictation on this Mac",
        "\(Pricing.freeCloudWordsText) cloud words a week",
        "Streaks, coach and Dictionary",
        "Instant writing style",
        "1,000 Pro words a week to try Pro",
        "Pidgin to English",
    ]
    static let pro = [
        "Unlimited cloud words",
        "Polish, Structure and your own writing styles",
        "Restyle any past dictation",
        "A Dictionary that fills itself",
        "AI summary of your week and your notes",
        "Priority speed on the fastest models",
    ]
}

private struct CheckGrid: View {
    let items: [String]
    var gold = false

    var body: some View {
        Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 9) {
            ForEach(Array(stride(from: 0, to: items.count, by: 2)), id: \.self) { i in
                GridRow {
                    CheckItem(text: items[i], gold: gold)
                    if i + 1 < items.count { CheckItem(text: items[i + 1], gold: gold) } else { Color.clear }
                }
            }
        }
    }
}

/// The weekly cloud word bar. Pro shows a dashed, never-ending bar.
private struct WordTrack: View {
    let fraction: Double
    var unlimited = false
    var height: CGFloat = 8
    var color: Color = Palette.accent
    @State private var shown: Double = 0

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.sunken)
                if unlimited {
                    HStack(spacing: 4) {
                        ForEach(0..<Int(geo.size.width / 14) + 1, id: \.self) { _ in
                            Capsule().fill(color).frame(width: 10)
                        }
                    }
                    .frame(width: geo.size.width, alignment: .leading)
                    .clipShape(Capsule())
                } else {
                    Capsule().fill(color).frame(width: max(height, geo.size.width * shown))
                        .opacity(shown > 0 ? 1 : 0)
                }
            }
        }
        .frame(height: height)
        .onAppear { withAnimation(.spring(duration: 0.9, bounce: 0.15).delay(0.15)) { shown = fraction } }
        .onChange(of: fraction) { _, new in withAnimation(.spring(duration: 0.6, bounce: 0.15)) { shown = new } }
    }
}

private extension Int {
    /// 4000 → "4,000"
    var grouped: String { formatted(.number.grouping(.automatic)) }
}

// MARK: - 1. Sign in

/// Make your Sayd account: Google or email, then a 6-digit code.
/// Used as the first step of setup and on its own when you're signed out.
struct SignInFlow: View {
    @ObservedObject var account = Account.shared
    var onDone: () -> Void

    private enum Step { case choose, email, code }
    private enum Busy { case apple, google, send, verify, name }

    @State private var step: Step = .choose
    @State private var email = ""
    @State private var code = ""
    @State private var busy: Busy?
    @State private var error: String?
    @State private var shake = 0
    @FocusState private var emailFocused: Bool
    @FocusState private var codeFocused: Bool
    @State private var name = ""
    @FocusState private var nameFocused: Bool

    var body: some View {
        Group {
            if let user = account.user {
                if account.needsName { nameStep } else { signedIn(user) }
            } else {
                switch step {
                case .choose: choose
                case .email: emailStep
                case .code: codeStep
                }
            }
        }
        .frame(width: 420)
        .multilineTextAlignment(.center)
        .id(account.user == nil ? "\(step)" : (account.needsName ? "name" : "signed-in"))
        // The old step fades out quickly, then the new one rises in, so the two never overlap.
        .transition(.asymmetric(
            insertion: AnyTransition.opacity.combined(with: .offset(y: 12))
                .animation(.spring(duration: 0.4, bounce: 0.2).delay(0.12)),
            removal: AnyTransition.opacity.animation(.easeOut(duration: 0.1))))
        .animation(.spring(duration: 0.4, bounce: 0.2), value: step)
        .animation(.spring(duration: 0.4, bounce: 0.2), value: account.user)
        .animation(.spring(duration: 0.4, bounce: 0.2), value: account.needsName)
    }

    private func title(_ text: String) -> some View {
        Text(text)
            .font(.serif(40))
            .tracking(-1)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, 12)
    }

    private func lead(_ text: AttributedString) -> some View {
        Text(text)
            .font(.geist(15))
            .foregroundStyle(Palette.muted)
            .lineSpacing(3)
            .frame(maxWidth: 400)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.bottom, 28)
    }

    private func backLink(_ label: String, to target: Step) -> some View {
        Button {
            error = nil
            code = ""
            step = target
        } label: {
            HStack(spacing: 4) {
                HugeIcon("hi-arrow", size: 13).rotationEffect(.degrees(180))
                Text(label).font(.geist(13, .semibold))
            }
            .foregroundStyle(Palette.muted)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .padding(.bottom, 22)
    }

    private var errorLine: some View {
        Group {
            if let error {
                Text(error)
                    .font(.geist(12.5, .medium))
                    .foregroundStyle(Palette.warnText)
                    .padding(.top, 12)
                    .transition(.opacity)
            }
        }
    }

    // Step 1: choose how to sign in

    private var choose: some View {
        VStack(spacing: 0) {
            title(account.signedOutElsewhere ? "Sign in again" : "Make your Sayd account")
            if account.signedOutElsewhere {
                Text("Your account was signed in on another computer, so Sayd signed out here. An account works on one computer at a time. Sign in to use this one instead.")
                    .font(.geist(13))
                    .foregroundStyle(Palette.warnText)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 14)
            }
            lead(AttributedString("Free forever on this Mac: unlimited private dictation and \(Pricing.freeCloudWordsText) cloud words every week."))
            VStack(spacing: 10) {
                // Apple and Google side by side (Yves picked option C, 10 Nov 2026), email underneath.
                HStack(spacing: 10) {
                    Button {
                        Task {
                            busy = .apple
                            error = nil
                            do {
                                try await account.signInWithApple()
                                busy = nil
                                if account.signedIn { onDone() }
                            } catch let failure {
                                busy = nil
                                if case AppleAuth.Failure.cancelled = failure { return }
                                error = failure.localizedDescription
                            }
                        }
                    } label: {
                        HStack(spacing: 10) {
                            if busy == .apple { Spinner() } else {
                                Image("logo-apple").renderingMode(.template).resizable().interpolation(.high).scaledToFit()
                                    .frame(width: 18, height: 18).foregroundStyle(Palette.ink)
                            }
                            Text("Apple")
                        }
                    }
                    .buttonStyle(BigButton(kind: .white))
                    .disabled(busy != nil && busy != .apple)
                    .accessibilityLabel("Continue with Apple")

                    Button {
                        Task {
                            busy = .google
                            error = nil
                            do {
                                try await account.signInWithGoogle()
                                busy = nil
                                if account.signedIn { onDone() }
                            } catch let failure {
                                busy = nil
                                // Starting over or backing out of Google isn't worth an error message.
                                if case GoogleAuth.Failure.cancelled = failure { return }
                                error = failure.localizedDescription
                            }
                        }
                    } label: {
                        HStack(spacing: 10) {
                            if busy == .google { Spinner() } else {
                                Image("logo-google").resizable().interpolation(.high).scaledToFit().frame(width: 18, height: 18)
                            }
                            Text("Google")
                        }
                    }
                    .buttonStyle(BigButton(kind: .white))
                    .disabled(busy != nil && busy != .google)
                    .accessibilityLabel("Continue with Google")
                }

                Button {
                    error = nil
                    step = .email
                } label: {
                    HStack(spacing: 10) {
                        HugeIcon("hi-mail", size: 18)
                        Text("Continue with email")
                    }
                }
                .buttonStyle(BigButton(kind: .white))
                .disabled(busy != nil)
            }
            HStack(spacing: 16) {
                perk("hi-lock", "Your voice and text are never stored")
                perk("hi-check", "No card needed")
            }
            .padding(.top, 22)
            Text(LocalizedStringKey("By continuing you agree to the [Terms](https://getsayd.xyz/terms) and [Privacy Policy](https://getsayd.xyz/privacy)."))
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .tint(Palette.ink)
                .padding(.top, 18)
        }
    }

    private func perk(_ icon: String, _ text: String) -> some View {
        HStack(spacing: 6) {
            HugeIcon(icon, size: 14).foregroundStyle(Palette.accentText)
            Text(text).font(.geist(12.5))
        }
        .foregroundStyle(Palette.muted)
    }

    // Step 2: email

    private var emailOK: Bool { Account.looksLikeEmail(email.trimmingCharacters(in: .whitespaces)) }

    private var emailStep: some View {
        VStack(spacing: 0) {
            backLink("Other ways to sign in", to: .choose)
            title("What's your email?")
            lead(AttributedString("We'll send you a 6-digit code. No password to remember."))
            VStack(spacing: 10) {
                HStack(spacing: 10) {
                    HugeIcon("hi-mail", size: 18).foregroundStyle(Palette.muted)
                    TextField("", text: $email, prompt: Text(verbatim: "you@example.com").foregroundColor(Palette.muted))
                        .textFieldStyle(.plain)
                        .font(.geist(15))
                        .multilineTextAlignment(.leading)
                        .focused($emailFocused)
                        .onSubmit(sendCode)
                }
                .padding(.horizontal, 14)
                .frame(height: 48)
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(emailFocused ? Palette.accent : Palette.line, lineWidth: emailFocused ? 2 : 1))
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft).padding(emailFocused ? -4 : 0))
                .animation(.easeOut(duration: 0.15), value: emailFocused)
                .modifier(Shake(count: shake))

                Button(action: sendCode) {
                    HStack(spacing: 8) {
                        if busy == .send { Spinner(color: Palette.onAccent) }
                        Text("Send my code")
                    }
                }
                .buttonStyle(BigButton(kind: .green, enabled: emailOK))
                .disabled(!emailOK || busy != nil)
            }
            errorLine
            Text("Sign in with Apple is coming soon.")
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .padding(.top, 18)
        }
        .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { emailFocused = true } }
    }

    private func sendCode() {
        guard emailOK, busy == nil else { return }
        error = nil
        Task {
            busy = .send
            do {
                try await account.sendCode(to: email)
                code = ""
                step = .code
            } catch {
                self.error = error.localizedDescription
                withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
            }
            busy = nil
        }
    }

    // Step 3: the code

    private var codeStep: some View {
        VStack(spacing: 0) {
            backLink("Use a different email", to: .email)
            title("Check your inbox")
            lead({
                var text = AttributedString("Enter the code we sent to ")
                var address = AttributedString(email.trimmingCharacters(in: .whitespaces))
                address.foregroundColor = Palette.ink
                address.font = .geist(15, .semibold)
                text += address
                text += AttributedString(".")
                return text
            }())
            ZStack {
                // The real field: hidden, it takes the typing (and pasting) for the six boxes.
                TextField("", text: $code)
                    .textFieldStyle(.plain)
                    .focused($codeFocused)
                    .frame(width: 1, height: 1)
                    .opacity(0.01)
                    .onChange(of: code) { _, new in
                        let digits = String(new.filter(\.isNumber).prefix(6))
                        if digits != new { code = digits }
                        if digits.count == 6 { verify(digits) }
                    }
                HStack(spacing: 10) {
                    ForEach(0..<6, id: \.self) { i in digitBox(i) }
                }
                .contentShape(Rectangle())
                .onTapGesture { codeFocused = true }
                .modifier(Shake(count: shake))
            }
            if busy == .verify {
                HStack(spacing: 8) {
                    Spinner()
                    Text("Checking").font(.geist(12.5, .medium)).foregroundStyle(Palette.muted)
                }
                .padding(.top, 14)
            }
            errorLine
            HStack(spacing: 4) {
                Text("The code works for 10 minutes.")
                Button("Send a new code") {
                    code = ""
                    error = nil
                    Task { try? await account.sendCode(to: email) }
                }
                .buttonStyle(.pointer)
                .foregroundStyle(Palette.ink)
                .underline()
            }
            .font(.geist(13))
            .foregroundStyle(Palette.muted)
            .padding(.top, 20)
        }
        .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { codeFocused = true } }
    }

    private func digitBox(_ i: Int) -> some View {
        let digits = Array(code)
        let current = codeFocused && i == min(digits.count, 5) && busy == nil
        return Text(i < digits.count ? String(digits[i]) : "")
            .font(.geist(26, .semibold))
            .monospacedDigit()
            .frame(width: 52, height: 62)
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 12)
                .strokeBorder(current ? Palette.accent : Palette.line, lineWidth: current ? 2 : 1))
            .scaleEffect(i < digits.count ? 1 : 0.97)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: digits.count)
    }

    private func verify(_ digits: String) {
        guard busy == nil else { return }
        error = nil
        Task {
            busy = .verify
            do {
                try await account.verify(code: digits, email: email)
                busy = nil
                // New email accounts give their name first (the next step shows by itself).
                if !account.needsName { onDone() }
            } catch {
                busy = nil
                self.error = error.localizedDescription
                code = ""
                withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
            }
        }
    }

    // Step 4 (new email accounts only): your name

    private var nameOK: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty }

    private var nameStep: some View {
        VStack(spacing: 0) {
            title("What should we call you?")
            lead(AttributedString("Your name shows on your account. You can change it any time in Plan and account."))
            VStack(spacing: 10) {
                HStack(spacing: 10) {
                    HugeIcon("hi-user", size: 18).foregroundStyle(Palette.muted)
                    TextField("", text: $name, prompt: Text(verbatim: "Full name").foregroundColor(Palette.muted))
                        .textFieldStyle(.plain)
                        .font(.geist(15))
                        .multilineTextAlignment(.leading)
                        .textContentType(.name)
                        .focused($nameFocused)
                        .onSubmit(saveName)
                }
                .padding(.horizontal, 14)
                .frame(height: 48)
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
                .overlay(RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(nameFocused ? Palette.accent : Palette.line, lineWidth: nameFocused ? 2 : 1))
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft).padding(nameFocused ? -4 : 0))
                .animation(.easeOut(duration: 0.15), value: nameFocused)
                .modifier(Shake(count: shake))

                Button(action: saveName) {
                    HStack(spacing: 8) {
                        if busy == .name { Spinner(color: Palette.onAccent) }
                        Text("Continue")
                    }
                }
                .buttonStyle(BigButton(kind: .green, enabled: nameOK))
                .disabled(!nameOK || busy != nil)
            }
            errorLine
        }
        .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { nameFocused = true } }
    }

    private func saveName() {
        guard nameOK, busy == nil else { return }
        error = nil
        Task {
            busy = .name
            do {
                try await account.setName(name)
                busy = nil
                onDone()
            } catch {
                busy = nil
                self.error = error.localizedDescription
                withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
            }
        }
    }

    // Already signed in (coming back to this step in setup)

    private func signedIn(_ user: Account.User) -> some View {
        VStack(spacing: 0) {
            title("You're signed in")
            lead(AttributedString("Your free plan is ready: unlimited private dictation and \(Pricing.freeCloudWordsText) cloud words every week."))
            HStack(spacing: 14) {
                Avatar(initials: user.initials)
                VStack(alignment: .leading, spacing: 2) {
                    Text(user.name).font(.geist(14, .semibold))
                    Text(user.signedInLine).font(.geist(12)).foregroundStyle(Palette.muted)
                }
                Spacer()
                Button("Not you?") { account.signOut() }
                    .buttonStyle(SecondaryButton())
            }
            .multilineTextAlignment(.leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
        }
    }
}

/// Wobbles sideways when `count` changes, for a wrong code or email.
private struct Shake: ViewModifier, Animatable {
    var count: Int
    var progress: CGFloat = 0
    var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    init(count: Int) {
        self.count = count
        self.progress = CGFloat(count)
    }

    func body(content: Content) -> some View {
        content.offset(x: sin(progress * .pi * 6) * 7)
    }
}

/// Initials in a soft green circle.
struct Avatar: View {
    let initials: String
    var size: CGFloat = 40

    var body: some View {
        Text(initials)
            .font(.geist(size * 0.35, .bold))
            .foregroundStyle(Palette.accentText)
            .frame(width: size, height: size)
            .background(Circle().fill(Palette.accentSoft))
    }
}

/// Sign-in on its own, for when setup is done but nobody is signed in (after Sign out, or an older install).
struct SignInScreen: View {
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Color.clear.frame(width: 84, height: 1)
                Image("Wordmark").resizable().scaledToFit().frame(height: 18)
                Spacer()
            }
            .padding(.horizontal, 16)
            .frame(height: 52)
            Divider().overlay(Palette.line)
            SaydScroll(centered: true) {
                SignInFlow(onDone: {})
                    .padding(.vertical, 40)
                    .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(Palette.bg)
        .foregroundStyle(Palette.ink)
        .font(.geist(13))
    }
}

// MARK: - 2. Plan and account

struct PlanAccountPane: View {
    @ObservedObject var state: AppState
    @ObservedObject var account = Account.shared
    @State private var billing: Account.Billing = .monthly
    @State private var editingName = false
    @State private var paying: Account.Purchase?
    @State private var resuming = false
    @State private var choosingPlan = false
    @State private var draftName = ""
    @State private var savingName = false
    @State private var nameError: String?
    @FocusState private var nameFieldFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            accountCard
            if account.isPro {
                proPlanCard
                thanksCard
            } else {
                freePlanCard
                upgradeCard
                passCard
                foundingCard
            }
        }
    }

    private func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
    }

    private var yourPlanTag: some View {
        Text("Your plan")
            .font(.geist(11, .semibold))
            .foregroundStyle(Palette.muted)
            .padding(.horizontal, 8)
            .frame(height: 22)
            .overlay(Capsule().strokeBorder(Palette.line))
    }

    // Account

    private var accountCard: some View {
        HStack(spacing: 14) {
            if let user = account.user {
                Avatar(initials: user.initials)
                if editingName {
                    nameEditor
                } else {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 8) {
                            Text(user.name).font(.geist(14, .semibold))
                            Button("Edit") {
                                draftName = user.name
                                nameError = nil
                                editingName = true
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { nameFieldFocused = true }
                            }
                            .buttonStyle(.pointer)
                            .font(.geist(12, .semibold))
                            .foregroundStyle(Palette.accentText)
                        }
                        Text(user.signedInLine).font(.geist(12)).foregroundStyle(Palette.muted)
                    }
                }
                Spacer()
                if !editingName {
                Button {
                    state.confirm = ConfirmRequest(
                        icon: "hi-logout",
                        title: "Sign out of Sayd?",
                        message: "You'll sign in again to keep dictating. Your history, Dictionary and settings stay on this Mac.",
                        confirmTitle: "Sign out",
                        destructive: false,
                        action: { account.signOut() })
                } label: {
                    HStack(spacing: 6) {
                        HugeIcon("hi-logout", size: 14)
                        Text("Sign out")
                    }
                }
                .buttonStyle(SecondaryButton())
                }
            } else {
                Avatar(initials: "?")
                Text("Not signed in").font(.geist(14, .semibold))
                Spacer()
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
    }

    /// Opens Polar's checkout in the browser. Test mode (Developer options) can still switch the plan on this Mac from the Developer pane.
    private func pay(_ purchase: Account.Purchase) {
        guard paying == nil else { return }
        paying = purchase
        Task {
            do {
                try await account.openCheckout(purchase)
                state.flash("Checkout opened in your browser")
            } catch {
                state.flash(error.localizedDescription)
            }
            paying = nil
        }
    }

    private var nameEditor: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                TextField("", text: $draftName, prompt: Text(verbatim: "Full name").foregroundColor(Palette.muted))
                    .textFieldStyle(.plain)
                    .font(.geist(14, .semibold))
                    .textContentType(.name)
                    .focused($nameFieldFocused)
                    .onSubmit(saveDraftName)
                    .onExitCommand { editingName = false }
                    .padding(.horizontal, 10)
                    .frame(height: 34)
                    .background(RoundedRectangle(cornerRadius: 9).fill(Palette.surface))
                    .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Palette.accent, lineWidth: 2))
                    .frame(maxWidth: 260)
                Button(action: saveDraftName) {
                    HStack(spacing: 6) {
                        if savingName { Spinner() }
                        Text("Save")
                    }
                }
                .buttonStyle(SecondaryButton())
                .disabled(savingName || draftName.trimmingCharacters(in: .whitespaces).isEmpty)
                Button("Cancel") { editingName = false }
                    .buttonStyle(.pointer)
                    .font(.geist(12.5, .semibold))
                    .foregroundStyle(Palette.muted)
            }
            if let nameError {
                Text(nameError).font(.geist(12)).foregroundStyle(Palette.warnText)
            }
        }
    }

    private func saveDraftName() {
        guard !savingName, !draftName.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        Task {
            savingName = true
            do {
                try await account.setName(draftName)
                editingName = false
                state.flash("Name saved")
            } catch {
                nameError = error.localizedDescription
            }
            savingName = false
        }
    }

    // Free

    private var freePlanCard: some View {
        card {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    Text("Sayd Free").font(.serif(24))
                    yourPlanTag
                }
                Text("Resets every Monday").font(.geist(12)).foregroundStyle(Palette.muted).padding(.top, 4)

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(meterLine).font(.geist(13))
                        Spacer()
                        Text(account.limitReached ? "Back on Monday" : "\(account.cloudLeft.grouped) left")
                            .font(.geist(13))
                            .foregroundStyle(Palette.muted)
                    }
                    WordTrack(fraction: account.usedFraction,
                              color: Palette.accent)
                    HStack(spacing: 8) {
                        HugeIcon("hi-laptop", size: 15)
                        Text(account.limitReached
                             ? "Used up for this week. Sayd is working in private mode on your Mac until Monday."
                             : "When they run out, Sayd keeps working in private mode on your Mac.")
                            .font(.geist(12.5))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .foregroundStyle(Palette.muted)
                    .padding(.top, 2)

                    // The weekly taste of Pro (Yves, 9 Nov 2026).
                    Rectangle().fill(Palette.line).frame(height: 1).padding(.vertical, 4)
                    HStack {
                        Text(tasteLine).font(.geist(13))
                        Spacer()
                        Text(account.tasteLeft == 0 ? "Back on Monday" : "\(account.tasteLeft.grouped) left")
                            .font(.geist(13))
                            .foregroundStyle(Palette.muted)
                    }
                    WordTrack(fraction: min(1, Double(account.tasteWords) / Double(Account.weeklyProTaste)), color: Palette.gold)
                    HStack(spacing: 8) {
                        HugeIcon("hi-sparkles", size: 15)
                        Text("A taste of Polish, Structure and Pidgin written like Pro. Then Instant until Monday.")
                            .font(.geist(12.5))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .foregroundStyle(Palette.muted)
                    .padding(.top, 2)
                }
                .padding(14)
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
                .padding(.top, 16)
                .padding(.bottom, 14)

                CheckGrid(items: PlanCopy.free)
            }
        }
    }

    private var tasteLine: AttributedString {
        var used = AttributedString(min(account.tasteWords, Account.weeklyProTaste).grouped)
        used.font = .geist(13, .semibold)
        return used + AttributedString(" of \(Account.weeklyProTaste.grouped) Pro words this week")
    }

    private var meterLine: AttributedString {
        var used = AttributedString(account.cloudWords.grouped)
        used.font = .geist(13, .semibold)
        return used + AttributedString(" of \(Account.weeklyCloudWords.grouped) cloud words this week")
    }

    private var upgradeCard: some View {
        card {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    Text("Sayd").font(.serif(24))
                    ProBadge(large: true)
                    Spacer()
                    billingSwitch
                }
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(billing == .monthly ? Pricing.monthlyPrice : Pricing.yearlyPrice).font(.serif(40))
                        .contentTransition(.numericText())
                    Text(billing == .monthly ? "a month" : "a year, which is \(Pricing.yearlyPerMonth) a month")
                        .font(.geist(13))
                        .foregroundStyle(Palette.muted)
                }
                .animation(.snappy(duration: 0.25), value: billing)
                .padding(.vertical, 14)
                CheckGrid(items: PlanCopy.pro, gold: true).padding(.bottom, 18)
                Button {
                    pay(billing == .yearly ? .yearly : .monthly)
                } label: {
                    HStack(spacing: 8) {
                        if paying == .monthly || paying == .yearly { Spinner(color: Palette.onAccent) }
                        Text("Upgrade to Pro")
                    }
                }
                .buttonStyle(BigButton(kind: .green))
                .disabled(paying != nil)
                GuaranteeLine()
                    .frame(maxWidth: .infinity)
                    .padding(.top, 12)
                if account.user != nil {
                    Button { state.openFeedback(.pro) } label: {
                        HStack(spacing: 4) {
                            Text("Questions about Pro?").foregroundStyle(Palette.muted)
                            Text("Tell us").foregroundStyle(Palette.accentText)
                        }
                        .font(.geist(12, .medium))
                    }
                    .buttonStyle(.pointer)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 8)
                }
                Text("Checkout opens in your browser. Our payment partner handles the payment securely.")
                    .font(.geist(11.5))
                    .foregroundStyle(Palette.muted)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 6)
            }
        }
    }

    private var billingSwitch: some View {
        HStack(spacing: 0) {
            billingOption(.monthly, "Monthly", note: nil)
            billingOption(.yearly, "Yearly", note: "save \(Pricing.yearlySavingPercent)%")
        }
        .padding(3)
        .background(Capsule().fill(Palette.sunken))
    }

    @Namespace private var billingSlider

    private func billingOption(_ value: Account.Billing, _ label: String, note: String?) -> some View {
        let on = billing == value
        return Button {
            withAnimation(.snappy(duration: 0.25)) { billing = value }
        } label: {
            HStack(spacing: 4) {
                Text(label).foregroundStyle(on ? Palette.ink : Palette.muted)
                if let note { Text(note).foregroundStyle(Palette.accentText) }
            }
            .font(.geist(12, .semibold))
            .padding(.horizontal, 12)
            .frame(height: 28)
            .background {
                if on {
                    Capsule().fill(Palette.surface)
                        .shadow(color: .black.opacity(0.08), radius: 1, y: 1)
                        .matchedGeometryEffect(id: "billing", in: billingSlider)
                }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.pointer)
    }

    /// Pro paid once, for people who'd rather not subscribe (Yves picked option B, 7 Nov 2026).
    private var passCard: some View {
        card {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 14) {
                    passIcon
                    passText
                    Spacer(minLength: 12)
                    passButtons
                }
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 14) { passIcon; passText }
                    passButtons
                }
            }
        }
    }

    private var passIcon: some View {
        HugeIcon("hi-calendar", size: 20)
            .foregroundStyle(Palette.accentText)
            .frame(width: 40, height: 40)
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft))
    }

    private var passText: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("Rather not subscribe?").font(.geist(13, .semibold))
            Text("Get Pro for 3 or 12 months, paid once. Nothing renews.")
                .font(.geist(12.5))
                .foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var passButtons: some View {
        HStack(spacing: 8) {
            passButton(.pass3, "3 months, \(Pricing.pass3Price)")
            passButton(.pass12, "12 months, \(Pricing.pass12Price)")
        }
    }

    private func passButton(_ purchase: Account.Purchase, _ label: String, primary: Bool = false) -> some View {
        Button {
            pay(purchase)
        } label: {
            HStack(spacing: 6) {
                if paying == purchase { Spinner(color: primary ? Palette.onAccent : Palette.muted) }
                Text(label)
            }
        }
        .buttonStyle(SmallPayButton(green: primary))
        .disabled(paying != nil)
    }

    private var foundingCard: some View {
        card {
            HStack(spacing: 14) {
                HugeIcon("hi-crown", size: 20)
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft))
                VStack(alignment: .leading, spacing: 3) {
                    Text("Founding member").font(.geist(13, .semibold))
                    Text("Pro for life for a one-time \(Pricing.foundingPrice). Only the first \(Pricing.foundingPlacesText) people.")
                        .font(.geist(12.5))
                        .foregroundStyle(Palette.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    GuaranteeLine().padding(.top, 3)
                }
                Spacer(minLength: 12)
                Button {
                    pay(.founder)
                } label: {
                    HStack(spacing: 6) {
                        if paying == .founder { Spinner() }
                        Text("Become a founder")
                    }
                }
                .buttonStyle(SecondaryButton())
                .disabled(paying != nil)
            }
        }
    }

    // Pro

    private var proPlanCard: some View {
        card {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    Text("Sayd").font(.serif(24))
                    ProBadge(large: true)
                    yourPlanTag
                    Spacer()
                    if account.plan == .founder, account.founderSeat != nil {
                        Button { state.share(.founder) } label: {
                            HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Share my card") }
                        }
                        .buttonStyle(SecondaryButton())
                        .tip("Your founding member card as an image")
                    }
                    if account.plan != .founder && !account.onPass {
                        Button {
                            Task {
                                do { try await account.openBillingPortal() }
                                catch { state.flash(error.localizedDescription) }
                            }
                        } label: {
                            Text("Manage billing")
                        }
                        .buttonStyle(SecondaryButton())
                    }
                }
                Text(proSubline).font(.geist(12)).foregroundStyle(Palette.muted).padding(.top, 4)

                if account.onPass, let ends = account.serverEndsAt {
                    passNotice(ends)
                } else if account.plan != .founder, let ends = account.serverEndsAt {
                    endingNotice(ends)
                }

                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text({
                            var n = AttributedString(account.cloudWords.grouped)
                            n.font = .geist(13, .semibold)
                            return n + AttributedString(" cloud words this week")
                        }()).font(.geist(13))
                        Spacer()
                        Text("Unlimited").font(.geist(13)).foregroundStyle(Palette.muted)
                    }
                    WordTrack(fraction: 1, unlimited: true)
                }
                .padding(14)
                .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
                .padding(.top, 16)
                .padding(.bottom, 14)

                CheckGrid(items: PlanCopy.pro, gold: true)
            }
        }
    }

    private var proSubline: String {
        if account.plan == .founder { return "Founding member · Pro for life" }
        if account.onPass, let ends = account.serverEndsAt { return "Pro pass, paid once · Until \(ends.longDate)" }
        // What they actually pay: someone who joined before a price change keeps their price until moved.
        let paid = account.paidCents.map { "\(Pricing.dollars(cents: $0)) \(account.billing == .yearly ? "a year" : "a month")" }
        let price = paid ?? (account.billing == .yearly ? Pricing.yearlyText : Pricing.monthlyText)
        if let ends = account.serverEndsAt { return "\(price) · Cancelled, ends \(ends.longDate)" }
        guard let renews = account.renewsOn else { return price }
        return "\(price) · Renews \(renews.longDate)"
    }

    /// Shown after a cancellation in Polar's portal: Pro stays on until the paid period ends, and can be kept.
    private func endingNotice(_ ends: Date) -> some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Pro ends on \(ends.longDate)").font(.geist(13, .semibold))
                Text("You keep everything in Pro until then. After that, Sayd switches to Free.")
                    .font(.geist(12.5))
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 12)
            Button {
                guard !resuming else { return }
                resuming = true
                Task {
                    do {
                        try await account.resumePro()
                        state.flash("Pro will renew as usual")
                    } catch {
                        state.flash(error.localizedDescription)
                    }
                    resuming = false
                }
            } label: {
                HStack(spacing: 6) {
                    if resuming { Spinner() }
                    Text("Keep Pro")
                }
            }
            .buttonStyle(SecondaryButton())
            .disabled(resuming)
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft.opacity(0.55)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
        .padding(.top, 14)
    }

    /// A running pass (Yves picked P1, 7 Nov 2026): days left, then more time or a plan that starts when the pass ends.
    private func passNotice(_ ends: Date) -> some View {
        let days = account.passDaysLeft
        let total = max(Double(days), passLengthDays(ends))
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(days == 1 ? "1 day left on your pass" : "\(days) days left on your pass").font(.geist(13, .semibold))
                Spacer(minLength: 8)
                Text("Ends \(ends.formatted(.dateTime.day().month(.abbreviated).year()))")
                    .font(.geist(12.5))
                    .foregroundStyle(Palette.muted)
            }
            WordTrack(fraction: total > 0 ? Double(days) / total : 0, color: Palette.accent)
                .padding(.top, 10)
            Text("Nothing renews. To keep Pro after it ends, add more time or start a plan. A plan's first payment waits until your pass ends.")
                .font(.geist(12.5))
                .foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 10)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { passActions }
                VStack(alignment: .leading, spacing: 8) { passActions }
            }
            .padding(.top, 12)
            if choosingPlan {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        billingSwitch
                        Text(billing == .monthly ? "\(Pricing.monthlyText) from \(ends.longDate)" : "\(Pricing.yearlyText) from \(ends.longDate)")
                            .font(.geist(12.5))
                            .foregroundStyle(Palette.muted)
                            .contentTransition(.numericText())
                    }
                    Button {
                        pay(billing == .yearly ? .yearly : .monthly)
                    } label: {
                        HStack(spacing: 6) {
                            if paying == .monthly || paying == .yearly { Spinner(color: Palette.onAccent) }
                            Text("Continue Pro from \(ends.formatted(.dateTime.day().month(.wide)))")
                        }
                    }
                    .buttonStyle(BigButton(kind: .green))
                    .disabled(paying != nil)
                    Text("Nothing is charged until then, and you can cancel before.")
                        .font(.geist(11.5))
                        .foregroundStyle(Palette.muted)
                }
                .padding(.top, 14)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft.opacity(0.55)))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
        .padding(.top, 14)
        .animation(.snappy(duration: 0.25), value: choosingPlan)
    }

    @ViewBuilder private var passActions: some View {
        passButton(.pass3, "Add 3 months, \(Pricing.pass3Price)", primary: true)
        passButton(.pass12, "Add 12 months, \(Pricing.pass12Price)")
        Button {
            withAnimation(.snappy(duration: 0.25)) { choosingPlan.toggle() }
        } label: {
            Text(choosingPlan ? "Close" : "Start a plan")
        }
        .buttonStyle(SecondaryButton())
    }

    /// How long the running pass is in total, in days, so the bar shows the share left (3 or 12 months, or more when stacked).
    private func passLengthDays(_ ends: Date) -> Double {
        let left = ends.timeIntervalSinceNow / 86_400
        // 31 days a month, so a pass bought today (92 days for 3 months) still counts as a 3-month pass.
        for months in [3, 6, 12, 15, 24] {
            let length = Double(months) * 31
            if left <= length { return length }
        }
        return left
    }

    private var thanksCard: some View {
        card {
            HStack(spacing: 14) {
                HugeIcon("hi-sparkles", size: 20)
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft))
                VStack(alignment: .leading, spacing: 3) {
                    Text("Thank you for backing Sayd").font(.geist(13, .semibold))
                    Text("Pro keeps Sayd independent and helps build the Windows app.")
                        .font(.geist(12.5))
                        .foregroundStyle(Palette.muted)
                }
                Spacer()
            }
        }
    }

}

/// The pass buttons: the same size as SecondaryButton, green when it's the main action.
private struct SmallPayButton: ButtonStyle {
    var green = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.geist(13, .semibold))
            .foregroundStyle(green ? Palette.onAccent : Palette.ink)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background {
                if green { RoundedRectangle(cornerRadius: 10).fill(Palette.accent) }
                else { RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line) }
            }
            .contentShape(Rectangle())
            .modifier(Springy(pressed: configuration.isPressed, lift: true))
    }
}

/// Test mode controls, for development. Shown in Settings, Developer.
struct AccountTestMode: View {
    @ObservedObject var account = Account.shared

    var body: some View {
        SettingsGroup(title: "Test mode") {
            SettingRow(icon: "hi-crown", title: "Plan",
                       sub: "Switch plans to try both. This only changes the plan on this Mac.") {
                Segmented(options: [(value: Account.Plan.free, label: "Free", icon: String?.none),
                                    (value: Account.Plan.pro, label: "Pro", icon: String?.none),
                                    (value: Account.Plan.founder, label: "Founding", icon: String?.none)],
                          selection: Binding(get: { account.plan }, set: { account.setPlan($0) }))
                    .fixedSize()
            }
            SettingRow(icon: "hi-calendar", title: "Pro pass",
                       sub: account.onPass ? "On a test pass, \(account.passDaysLeft) days left." : "Try Plan and account while a pass is running.") {
                HStack(spacing: 8) {
                    Button("60 days left") { account.testPass(days: 60) }.buttonStyle(SecondaryButton())
                    Button("5 days left") { account.testPass(days: 5) }.buttonStyle(SecondaryButton())
                }
            }
            SettingRow(icon: "hi-cloud", title: "Cloud words this week",
                       sub: "\(account.cloudWords.grouped) used. Use them up to see the limit sheet and private mode.",
                       divider: false) {
                HStack(spacing: 8) {
                    Button("Use up") { account.useUpWeek() }.buttonStyle(SecondaryButton())
                    Button("Reset") { account.resetWeek() }.buttonStyle(SecondaryButton())
                }
            }
        }
    }
}

/// Admins only: asks the server to send one of every Sayd email to your own inbox, marked [Test].
struct TestEmailsRow: View {
    @State private var status: String?
    @State private var sending = false

    private struct Reply: Decodable { let sent: Int; let total: Int }

    var body: some View {
        SettingsGroup(title: "Emails") {
            SettingRow(icon: "hi-mail", title: "Send test emails",
                       sub: status ?? "Sends one of every Sayd email to your address, marked [Test]. Admins only.",
                       divider: false) {
                Button {
                    send()
                } label: {
                    HStack(spacing: 6) {
                        if sending { Spinner() }
                        Text(sending ? "Sending" : "Send")
                    }
                }
                .buttonStyle(SecondaryButton())
                .disabled(sending)
            }
        }
    }

    private func send() {
        sending = true
        status = "Sending six emails. This takes a few seconds."
        Task {
            do {
                let reply: Reply = try await SaydAPI.send("/v1/admin/test-emails", timeout: 30)
                status = reply.sent == reply.total
                    ? "Sent all \(reply.total). Check your inbox."
                    : "Sent \(reply.sent) of \(reply.total). Check your inbox, and Resend's logs for the rest."
            } catch {
                status = error.localizedDescription
            }
            sending = false
        }
    }
}

// MARK: - 3. Weekly limit reached

struct LimitSheet: View {
    @ObservedObject var state: AppState
    let close: () -> Void
    @State private var shown = false
    @FocusState private var focused: Bool

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.38 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss() }

            VStack(spacing: 0) {
                ZStack {
                    Ring(progress: 1, color: Palette.accent, lineWidth: 7)
                    Text(Account.weeklyCloudWords.grouped).font(.geist(15, .semibold))
                }
                .frame(width: 80, height: 80)
                .scaleEffect(shown ? 1 : 0.5)
                .padding(.bottom, 14)

                Text("This week's cloud words\nare used up")
                    .font(.serif(26))
                    .tracking(-0.4)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 10)

                Text(message)
                    .font(.geist(14))
                    .foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 18)

                HStack(alignment: .top, spacing: 10) {
                    compare(icon: "hi-laptop", title: Text("Private mode"), pro: false,
                            text: "Free, on your Mac. A little slower, lighter polish.")
                    compare(icon: "hi-cloud", title: Text("Sayd"), pro: true,
                            text: "Unlimited cloud words, fastest models, every style.")
                }
                // Both cards as tall as the taller one's text, and no taller.
                .fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, 18)

                Button {
                    dismiss()
                    state.openSettings(.account)
                } label: {
                    Text("Upgrade to Pro, \(Pricing.monthlyText)")
                }
                .buttonStyle(BigButton(kind: .green))

                Button { dismiss() } label: {
                    Text("Keep going in private mode")
                        .font(.geist(13.5, .semibold))
                        .foregroundStyle(Palette.muted)
                        .frame(height: 36)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .padding(.top, 10)
            }
            .padding(28)
            .frame(width: 440)
            .background(RoundedRectangle(cornerRadius: 22).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Palette.line))
            .scaleEffect(shown ? 1 : 0.88)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) { dismiss(); return .handled }
        .onAppear {
            focused = true
            withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true }
        }
    }

    private var message: AttributedString {
        func bold(_ s: String) -> AttributedString {
            var a = AttributedString(s)
            a.foregroundColor = Palette.ink
            a.font = .geist(14, .semibold)
            return a
        }
        return AttributedString("Sayd switched to ") + bold("private mode")
            + AttributedString(" on your Mac, so you can keep talking. Cloud words come back on ")
            + bold("Monday") + AttributedString(".")
    }

    private func compare(icon: String, title: Text, pro: Bool, text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HugeIcon(icon, size: 15)
                .foregroundStyle(pro ? Palette.accentText : Palette.ink)
                .frame(width: 28, height: 28)
                .background(RoundedRectangle(cornerRadius: 8).fill(pro ? Palette.accentSoft : Palette.sunken))
                .padding(.bottom, 4)
            HStack(spacing: 6) {
                title.font(.geist(13, .semibold))
                if pro { ProBadge() }
            }
            Text(text)
                .font(.geist(12))
                .foregroundStyle(Palette.muted)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
            if pro { GuaranteeLine(compact: true).padding(.top, 4) }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(pro ? Palette.accent : Palette.line))
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.16)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) { close() }
    }
}

/// Shown under a style picker when the chosen style is part of Pro and you're on Free.
struct ProStyleNote: View {
    @ObservedObject var state: AppState
    let mode: WritingMode
    /// Home: one centred line under the styles, with See Pro as a link.
    var compact = false
    @ObservedObject private var account = Account.shared

    /// Free's weekly taste of Pro (Yves, 9 Nov 2026): how many Pro words are left, or what happens until Monday.
    private var text: String {
        let left = account.tasteLeft
        let after = mode == .pidgin ? "plain Pidgin to English" : "Instant"
        if left > 0 {
            return "\(left.grouped) of \(Account.weeklyProTaste.grouped) Pro words left this week, then \(after) until Monday."
        }
        return mode == .pidgin ? "Pro words used for this week. Pidgin is a plain translation until Monday."
                               : "\(mode.shortTitle) is part of Pro. Your Pro words for this week are used, so Sayd writes with Instant until Monday."
    }

    var body: some View {
        if compact {
            HStack(spacing: 8) {
                ProBadge()
                Text(text).font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
                    .contentTransition(.numericText())
                    .animation(.spring(duration: 0.4), value: account.tasteLeft)
                Button { state.openSettings(.account) } label: {
                    Text("See Pro").font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
                }
                .buttonStyle(.pointer)
            }
        } else {
            HStack(spacing: 8) {
                ProBadge()
                Text(text)
                    .font(.geist(12))
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Button("See Pro") { state.openSettings(.account) }
                    .buttonStyle(SecondaryButton())
            }
        }
    }
}

/// "30-day money-back guarantee" with a shield, under every place Sayd asks for money.
struct GuaranteeLine: View {
    /// Smaller, for narrow cards, so it always stays on one line.
    var compact = false

    var body: some View {
        HStack(spacing: compact ? 4 : 5) {
            HugeIcon("hi-shield", size: compact ? 11 : 12)
            Text(Pricing.guaranteeText)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .font(.geist(compact ? 11 : 11.5))
        .foregroundStyle(Palette.muted)
    }
}


// MARK: Gifts (Yves, 9 Nov 2026)

/// Plan and account, "Have a code?": a gift code or a free Pro code from Sayd (made in the dashboard), and Pro starts.
/// Same look and motion as Sayd's confirm dialog (Lovable's redeem dialog on Mobbin for the shape).
struct GiftCodeDialog: View {
    let close: () -> Void
    @ObservedObject private var account = Account.shared
    @State private var shown = false
    @State private var code = ""
    @State private var opening = false
    @State private var problem: String?
    @FocusState private var focused: Bool

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.38 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { if !opening { dismiss() } }

            VStack(spacing: 18) {
                HugeIcon("hi-gift", size: 26)
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 60, height: 60)
                    .background(Circle().fill(Palette.accentSoft))
                    .scaleEffect(shown ? 1 : 0.4)
                    .rotationEffect(.degrees(shown ? 0 : -25))

                VStack(spacing: 8) {
                    Text("Enter a code")
                        .font(.serif(28))
                        .tracking(-0.5)
                    Text("Type the code from your gift email, or a code someone gave you. Pro starts straight away.")
                        .font(.geist(13))
                        .foregroundStyle(Palette.muted)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }

                VStack(alignment: .leading, spacing: 8) {
                    TextField("", text: $code, prompt: Text(verbatim: "Your code").foregroundColor(Palette.muted))
                        .textFieldStyle(.plain)
                        .font(.geist(17, .semibold))
                        .tracking(1.5)
                        .focused($focused)
                        .padding(.horizontal, 12)
                        .frame(height: 46)
                        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(problem != nil ? Palette.record : (focused ? Palette.accent : Palette.line), lineWidth: focused || problem != nil ? 2 : 1))
                        .animation(.easeOut(duration: 0.15), value: focused)
                        .onChange(of: code) { _, value in
                            let up = String(value.uppercased().prefix(40))
                            if up != value { code = up }
                            if problem != nil { withAnimation(.snappy(duration: 0.2)) { problem = nil } }
                        }
                        .onSubmit(open)
                    if let problem {
                        Text(problem)
                            .font(.geist(12.5))
                            .foregroundStyle(Palette.record)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .center)
                            .multilineTextAlignment(.center)
                            .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                }

                HStack(spacing: 10) {
                    Button { dismiss() } label: { Text("Cancel").frame(maxWidth: .infinity) }
                        .buttonStyle(SoftButton())
                        .disabled(opening)
                    Button(action: open) {
                        HStack(spacing: 7) {
                            if opening { Spinner(color: Palette.onAccent) } else { HugeIcon("hi-gift", size: 15) }
                            Text(opening ? "Opening…" : "Use code")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButton())
                    .disabled(opening || code.trimmingCharacters(in: .whitespaces).count < 3)
                }
                .padding(.top, 4)
            }
            .padding(28)
            .frame(width: 400)
            .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
            .scaleEffect(shown ? 1 : 0.88)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .onKeyPress(.escape) { if !opening { dismiss() }; return .handled }
        .onAppear {
            withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { focused = true }
        }
    }

    private func open() {
        guard !opening, code.trimmingCharacters(in: .whitespaces).count >= 3 else { return }
        opening = true
        Task {
            do {
                // Success closes this dialog and shows the gift (AppState listens for Account.giftOpened).
                try await account.openGift(code: code)
            } catch {
                withAnimation(.snappy(duration: 0.2)) { problem = error.localizedDescription }
            }
            opening = false
        }
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { close() }
    }
}

/// Shown when a gift is opened: who it's from and how long Pro runs (Blue Apron's "redeemed" moment on Mobbin).
struct GiftOpenedModal: View {
    let opened: Account.GiftOpened
    /// Opens the share window with this gift.
    var share: (() -> Void)? = nil
    let close: () -> Void
    @State private var shown = false
    @State private var lifted = false

    private var until: String { opened.endsAt.formatted(.dateTime.day().month(.wide).year()) }
    private var from: String {
        let f = opened.fromName.trimmingCharacters(in: .whitespaces)
        return f.isEmpty ? "Someone" : f
    }

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.42 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss() }

            VStack(spacing: 0) {
                // The gift card, as on the website: evergreen, the wordmark, how long and who it's from.
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        Image("Wordmark").renderingMode(.template).resizable().scaledToFit().frame(height: 20)
                            .foregroundStyle(Color(red: 0.93, green: 0.96, blue: 0.94))
                        Spacer()
                        Text("Gift")
                            .font(.geist(11, .semibold))
                            .foregroundStyle(Color(red: 0.43, green: 0.91, blue: 0.63))
                            .padding(.horizontal, 10).frame(height: 22)
                            .background(Capsule().fill(Color(red: 0.29, green: 0.87, blue: 0.5).opacity(0.16)))
                    }
                    Spacer(minLength: 12)
                    Text("A Pro pass").font(.geist(12)).foregroundStyle(Color(red: 0.62, green: 0.72, blue: 0.65))
                    Text("\(opened.months) months of Pro")
                        .font(.serif(32))
                        .tracking(-0.5)
                        .foregroundStyle(Color(red: 0.93, green: 0.96, blue: 0.94))
                    HStack(spacing: 4) {
                        Text("From").foregroundStyle(Color(red: 0.62, green: 0.72, blue: 0.65))
                        Text(from).fontWeight(.semibold).foregroundStyle(Color(red: 0.93, green: 0.96, blue: 0.94)).lineLimit(1)
                    }
                    .font(.geist(12.5))
                }
                .padding(22)
                .frame(width: 320, height: 196, alignment: .topLeading)
                .background(RoundedRectangle(cornerRadius: 20).fill(Color(red: 0.075, green: 0.188, blue: 0.122)))
                .rotationEffect(.degrees(lifted ? 0 : -4))
                .offset(y: lifted ? 0 : 18)
                .scaleEffect(lifted ? 1 : 0.94)
                .padding(.bottom, 26)

                Text("A gift from \(from)")
                    .font(.serif(30))
                    .tracking(-0.5)
                    .multilineTextAlignment(.center)
                Text(opened.extended
                     ? "\(opened.months) more months of Pro are on your pass. It now runs until \(until)."
                     : "Pro is on until \(until): unlimited cloud words, every writing style and the fastest models. Nothing renews.")
                    .font(.geist(13.5))
                    .foregroundStyle(Palette.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)

                HStack(spacing: 10) {
                    if let share {
                        Button { share() } label: {
                            HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Share") }.frame(maxWidth: .infinity)
                        }
                        .buttonStyle(SoftButton())
                    }
                    Button { dismiss() } label: { Text("Start talking").frame(maxWidth: .infinity) }
                        .buttonStyle(PrimaryButton())
                }
                .padding(.top, 22)
            }
            .padding(32)
            .frame(width: 420)
            .background(RoundedRectangle(cornerRadius: 26).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 26).strokeBorder(Palette.line))
            .scaleEffect(shown ? 1 : 0.9)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .onKeyPress(.escape) { dismiss(); return .handled }
        .onKeyPress(.return) { dismiss(); return .handled }
        .onAppear {
            withAnimation(.spring(duration: 0.45, bounce: 0.3)) { shown = true }
            withAnimation(.spring(duration: 0.7, bounce: 0.35).delay(0.12)) { lifted = true }
        }
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { close() }
    }
}
