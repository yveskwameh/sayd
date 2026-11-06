# Screen 01-sign-in

Purpose: first step of setup and the screen anyone signed out sees first.
Steps and states: choose (Continue with Google, Continue with email, terms line), email (field, Send code), 6-digit code, "What should we call you?" for new email accounts, "You're signed in". Busy spinner on the pressed button, error line in warnText under the form. Column 420 wide, centred both ways in the window. Steps change with spring(0.4, bounce 0.2), new step delayed 0.12 s, old one fades out in 0.1 s.
Windows note: Google opens in the default browser with PKCE and a loopback address (Desktop app client).

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## AccountViews.swift (SignInScreen,SignInFlow,BigButton,Spinner,Avatar)

#### BigButton (AccountViews.swift:12)
   17      func makeBody(configuration: Configuration) -> some View {
   19              .font(.geist(15, .semibold))
   20              .foregroundStyle(kind == .green ? (enabled ? Palette.onAccent : Palette.muted) : Palette.ink)
   21              .padding(.horizontal, 20)
   22              .frame(maxWidth: .infinity)
   23              .frame(height: 48)
   24              .background(RoundedRectangle(cornerRadius: 12)
   25                  .fill(kind == .green ? (enabled ? Palette.accent : Palette.sunken) : Palette.surface))
   26              .overlay {
   27                  if kind == .white { RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line) }
   29              .contentShape(Rectangle())
   30              .modifier(Springy(pressed: configuration.isPressed, lift: enabled))

#### Spinner (AccountViews.swift:35)
   40      var body: some View {
   41          Circle()
   43              .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round))
   44              .frame(width: size, height: size)
   45              .rotationEffect(.degrees(turning ? 360 : 0))
   46              .onAppear {
   47                  withAnimation(.linear(duration: 0.8).repeatForever(autoreverses: false)) { turning = true }

#### SignInFlow (AccountViews.swift:143)
  161      var body: some View {
  162          Group {
  173          .frame(width: 420)
  174          .multilineTextAlignment(.center)
  177          .transition(.asymmetric(
  179                  .animation(.spring(duration: 0.4, bounce: 0.2).delay(0.12)),
  180              removal: AnyTransition.opacity.animation(.easeOut(duration: 0.1))))
  181          .animation(.spring(duration: 0.4, bounce: 0.2), value: step)
  182          .animation(.spring(duration: 0.4, bounce: 0.2), value: account.user)
  183          .animation(.spring(duration: 0.4, bounce: 0.2), value: account.needsName)
  186      private func title(_ text: String) -> some View {
  187          Text(text)
  188              .font(.serif(40))
  189              .tracking(-1)
  190              .fixedSize(horizontal: false, vertical: true)
  191              .padding(.bottom, 12)
  194      private func lead(_ text: AttributedString) -> some View {
  195          Text(text)
  196              .font(.geist(15))
  197              .foregroundStyle(Palette.muted)
  198              .lineSpacing(3)
  199              .frame(maxWidth: 400)
  200              .fixedSize(horizontal: false, vertical: true)
  201              .padding(.bottom, 28)
  204      private func backLink(_ label: String, to target: Step) -> some View {
  205          Button {
  210              HStack(spacing: 4) {
  211                  HugeIcon("hi-arrow", size: 13).rotationEffect(.degrees(180))
  212                  Text(label).font(.geist(13, .semibold))
  214              .foregroundStyle(Palette.muted)
  215              .contentShape(Rectangle())
  217          .buttonStyle(.pointer)
  218          .padding(.bottom, 22)
  221      private var errorLine: some View {
  222          Group {
  224                  Text(error)
  225                      .font(.geist(12.5, .medium))
  226                      .foregroundStyle(Palette.warnText)
  227                      .padding(.top, 12)
  228                      .transition(.opacity)
  235      private var choose: some View {
  236          VStack(spacing: 0) {
  239              VStack(spacing: 10) {
  240                  Button {
  256                      HStack(spacing: 10) {
  257                          if busy == .google { Spinner() } else {
  258                              Image("logo-google").resizable().interpolation(.high).scaledToFit().frame(width: 18, height: 18)
  260                          Text("Continue with Google")
  263                  .buttonStyle(BigButton(kind: .white))
  266                  Button {
  270                      HStack(spacing: 10) {
  271                          HugeIcon("hi-mail", size: 18)
  272                          Text("Continue with email")
  275                  .buttonStyle(BigButton(kind: .white))
  278              HStack(spacing: 16) {
  282              .padding(.top, 22)
  283              Text(LocalizedStringKey("By continuing you agree to the [Terms](https://getsayd.xyz/terms) and [Privacy Policy](https://getsayd.xyz/privacy)."))
  284                  .font(.geist(12))
  285                  .foregroundStyle(Palette.muted)
  287                  .padding(.top, 18)
  291      private func perk(_ icon: String, _ text: String) -> some View {
  292          HStack(spacing: 6) {
  293              HugeIcon(icon, size: 14).foregroundStyle(Palette.accentText)
  294              Text(text).font(.geist(12.5))
  296          .foregroundStyle(Palette.muted)
  303      private var emailStep: some View {
  304          VStack(spacing: 0) {
  308              VStack(spacing: 10) {
  309                  HStack(spacing: 10) {
  310                      HugeIcon("hi-mail", size: 18).foregroundStyle(Palette.muted)
  311                      TextField("", text: $email, prompt: Text(verbatim: "you@example.com").foregroundColor(Palette.muted))
  313                          .font(.geist(15))
  314                          .multilineTextAlignment(.leading)
  318                  .padding(.horizontal, 14)
  319                  .frame(height: 48)
  320                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
  321                  .overlay(RoundedRectangle(cornerRadius: 12)
  322                      .strokeBorder(emailFocused ? Palette.accent : Palette.line, lineWidth: emailFocused ? 2 : 1))
  323                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft).padding(emailFocused ? -4 : 0))
  324                  .animation(.easeOut(duration: 0.15), value: emailFocused)
  325                  .modifier(Shake(count: shake))
  327                  Button(action: sendCode) {
  328                      HStack(spacing: 8) {
  329                          if busy == .send { Spinner(color: Palette.onAccent) }
  330                          Text("Send my code")
  333                  .buttonStyle(BigButton(kind: .green, enabled: emailOK))
  337              Text("Sign in with Apple is coming soon.")
  338                  .font(.geist(12))
  339                  .foregroundStyle(Palette.muted)
  340                  .padding(.top, 18)
  342          .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { emailFocused = true } }
  356                  withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
  364      private var codeStep: some View {
  365          VStack(spacing: 0) {
  377              ZStack {
  379                  TextField("", text: $code)
  382                      .frame(width: 1, height: 1)
  383                      .opacity(0.01)
  389                  HStack(spacing: 10) {
  390                      ForEach(0..<6, id: \.self) { i in digitBox(i) }
  392                  .contentShape(Rectangle())
  393                  .onTapGesture { codeFocused = true }
  394                  .modifier(Shake(count: shake))
  397                  HStack(spacing: 8) {
  398                      Spinner()
  399                      Text("Checking").font(.geist(12.5, .medium)).foregroundStyle(Palette.muted)
  401                  .padding(.top, 14)
  404              HStack(spacing: 4) {
  405                  Text("The code works for 10 minutes.")
  406                  Button("Send a new code") {
  411                  .buttonStyle(.pointer)
  412                  .foregroundStyle(Palette.ink)
  413                  .underline()
  415              .font(.geist(13))
  416              .foregroundStyle(Palette.muted)
  417              .padding(.top, 20)
  419          .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { codeFocused = true } }
  422      private func digitBox(_ i: Int) -> some View {
  425          return Text(i < digits.count ? String(digits[i]) : "")
  426              .font(.geist(26, .semibold))
  427              .monospacedDigit()
  428              .frame(width: 52, height: 62)
  429              .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
  430              .overlay(RoundedRectangle(cornerRadius: 12)
  431                  .strokeBorder(current ? Palette.accent : Palette.line, lineWidth: current ? 2 : 1))
  432              .scaleEffect(i < digits.count ? 1 : 0.97)
  433              .animation(.spring(duration: 0.25, bounce: 0.4), value: digits.count)
  450                  withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
  459      private var nameStep: some View {
  460          VStack(spacing: 0) {
  463              VStack(spacing: 10) {
  464                  HStack(spacing: 10) {
  465                      HugeIcon("hi-user", size: 18).foregroundStyle(Palette.muted)
  466                      TextField("", text: $name, prompt: Text(verbatim: "Full name").foregroundColor(Palette.muted))
  468                          .font(.geist(15))
  469                          .multilineTextAlignment(.leading)
  474                  .padding(.horizontal, 14)
  475                  .frame(height: 48)
  476                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
  477                  .overlay(RoundedRectangle(cornerRadius: 12)
  478                      .strokeBorder(nameFocused ? Palette.accent : Palette.line, lineWidth: nameFocused ? 2 : 1))
  479                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft).padding(nameFocused ? -4 : 0))
  480                  .animation(.easeOut(duration: 0.15), value: nameFocused)
  481                  .modifier(Shake(count: shake))
  483                  Button(action: saveName) {
  484                      HStack(spacing: 8) {
  485                          if busy == .name { Spinner(color: Palette.onAccent) }
  486                          Text("Continue")
  489                  .buttonStyle(BigButton(kind: .green, enabled: nameOK))
  494          .onAppear { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { nameFocused = true } }
  509                  withAnimation(.easeOut(duration: 0.45)) { shake += 1 }
  516      private func signedIn(_ user: Account.User) -> some View {
  517          VStack(spacing: 0) {
  520              HStack(spacing: 14) {
  521                  Avatar(initials: user.initials)
  522                  VStack(alignment: .leading, spacing: 2) {
  523                      Text(user.name).font(.geist(14, .semibold))
  524                      Text(user.signedInLine).font(.geist(12)).foregroundStyle(Palette.muted)
  526                  Spacer()
  527                  Button("Not you?") { account.signOut() }
  528                      .buttonStyle(SecondaryButton())
  530              .multilineTextAlignment(.leading)
  531              .padding(.horizontal, 16)
  532              .padding(.vertical, 14)
  533              .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  534              .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))

#### Avatar (AccountViews.swift:559)
  563      var body: some View {
  564          Text(initials)
  565              .font(.geist(size * 0.35, .bold))
  566              .foregroundStyle(Palette.accentText)
  567              .frame(width: size, height: size)
  568              .background(Circle().fill(Palette.accentSoft))

#### SignInScreen (AccountViews.swift:573)
  574      var body: some View {
  575          VStack(spacing: 0) {
  576              HStack {
  578                  Image("Wordmark").resizable().scaledToFit().frame(height: 18)
  579                  Spacer()
  581              .padding(.horizontal, 16)
  582              .frame(height: 52)
  583              Divider().overlay(Palette.line)
  584              SaydScroll(centered: true) {
  586                      .padding(.vertical, 40)
  587                      .frame(maxWidth: .infinity)
  591          .background(Palette.bg)
  592          .foregroundStyle(Palette.ink)
  593          .font(.geist(13))
