# Screen 11-menu-bar-panel

Purpose: the menu bar panel: today's words, cloud words row, quick switches, open Sayd, quit.
Windows note: becomes the tray icon's flyout above the taskbar, same content and look.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## SaydApp.swift

#### SaydApp (SaydApp.swift:4)
   17                  .ignoresSafeArea(.container, edges: .top)

#### AppDelegate (SaydApp.swift:26)

#### DockIcon (SaydApp.swift:88)

#### SaydApp (SaydApp.swift:124)

#### MenuBarLabel (SaydApp.swift:144)
  148      var body: some View {
  149          Image(nsImage: SaydApp.menuBarLogo)
  150              .onAppear {

#### MenuPanel (SaydApp.swift:161)
  165      var body: some View {
  167          VStack(alignment: .leading, spacing: 6) {
  169              HStack(spacing: 12) {
  170                  ZStack {
  171                      Ring(progress: stats.goalProgress, lineWidth: 4)
  172                      HugeIcon("hi-mic", size: 18)
  174                  .frame(width: 44, height: 44)
  175                  VStack(alignment: .leading, spacing: 3) {
  176                      HStack(spacing: 6) {
  177                          Circle().fill(statusColor).frame(width: 7, height: 7)
  178                          Text(statusTitle).font(.geist(13, .semibold))
  180                      HStack(spacing: 0) {
  181                          Text("Hold ")
  182                          Text(state.pushKey.short).font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
  183                          Text(" and talk")
  185                      .font(.geist(12))
  186                      .foregroundStyle(Palette.muted)
  188                  Spacer()
  189                  Pill(icon: "hi-fire", text: "\(stats.streak)", iconColor: Palette.fire)
  190                      .help("Day streak")
  192              .padding(10)
  195              HStack(spacing: 4) {
  196                  ForEach(WritingMode.allCases) { mode in
  198                      Button { state.writingMode = mode } label: {
  199                          VStack(spacing: 3) {
  200                              HugeIcon(mode.icon, size: 16)
  201                              Text(mode.shortTitle).font(.geist(10, .semibold))
  203                          .foregroundStyle(on ? Palette.ink : Palette.muted)
  204                          .frame(maxWidth: .infinity)
  205                          .frame(height: 42)
  206                          .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.surface : .clear)
  207                              .shadow(color: .black.opacity(on ? 0.1 : 0), radius: 1, y: 1))
  208                          .contentShape(Rectangle())
  210                      .buttonStyle(.pointer)
  211                      .help(mode.title)
  214              .padding(4)
  215              .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
  216              .padding(.horizontal, 6)
  220                  VStack(alignment: .leading, spacing: 8) {
  221                      HStack {
  222                          HStack(spacing: 5) {
  223                              AppIconView(bundleID: last.bundleID, name: last.appName, size: 16)
  224                              Text("Last, in \(last.appName ?? "an app")").lineLimit(1)
  226                          Spacer()
  227                          Text(last.date.shortTime)
  229                      .font(.geist(11))
  230                      .foregroundStyle(Palette.muted)
  231                      Text(last.cleaned)
  232                          .font(.geist(13))
  233                          .lineSpacing(2)
  234                          .lineLimit(3)
  235                          .fixedSize(horizontal: false, vertical: true)
  236                          .frame(maxWidth: .infinity, alignment: .leading)
  237                      HStack(spacing: 6) {
  238                          Button {
  242                              HStack(spacing: 5) { HugeIcon("hi-copy", size: 14); Text("Copy") }.frame(maxWidth: .infinity)
  244                          .buttonStyle(MenuButton(primary: true))
  245                          Button {
  249                              HStack(spacing: 5) { HugeIcon("hi-undo", size: 14); Text("Paste again") }.frame(maxWidth: .infinity)
  251                          .buttonStyle(MenuButton(primary: false))
  254                  .padding(12)
  255                  .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
  256                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  257                  .padding(.horizontal, 6)
  258                  .padding(.top, 2)
  261              Divider().overlay(Palette.line).padding(.horizontal, 8).padding(.vertical, 2)
  263              VStack(spacing: 0) {
  272                      withAnimation(.spring(duration: 0.3, bounce: 0.2)) { showMics.toggle() }
  275                      VStack(spacing: 0) {
  277                          ForEach(state.microphones) { mic in
  281                      .padding(.leading, 26)
  282                      .transition(.opacity.combined(with: .offset(y: -6)))
  294              Divider().overlay(Palette.line).padding(.horizontal, 8).padding(.vertical, 2)
  303          .padding(6)
  304          .frame(width: 320)
  305          .background(Palette.bg)
  306          .foregroundStyle(Palette.ink)
  307          .font(.geist(13))
  335      private func micChoice(uid: String, name: String, sub: String) -> some View {
  337          return Button {
  339              withAnimation(.spring(duration: 0.3)) { showMics = false }
  341              HStack(spacing: 10) {
  343                  VStack(alignment: .leading, spacing: 0) {
  344                      Text(name).font(.geist(12, on ? .semibold : .regular)).lineLimit(1)
  345                      Text(sub).font(.geist(10)).foregroundStyle(Palette.muted)
  347                  Spacer()
  349              .padding(.horizontal, 10)
  350              .frame(height: 34)
  352              .contentShape(Rectangle())
  354          .buttonStyle(.pointer)

#### MenuRow (SaydApp.swift:393)
  402      var body: some View {
  403          Button(action: action) {
  404              HStack(spacing: 10) {
  405                  HugeIcon(icon, size: 16)
  406                      .foregroundStyle(hovering ? Palette.onAccent : (warn ? Palette.warnText : Palette.muted))
  407                  Text(title)
  408                      .foregroundStyle(hovering ? Palette.onAccent : (warn ? Palette.warnText : Palette.ink))
  409                  Spacer()
  411                      Text(meta)
  412                          .font(.geist(12))
  413                          .foregroundStyle(hovering ? Palette.onAccent.opacity(0.85) : Palette.muted)
  414                          .lineLimit(1)
  417                      HugeIcon(chevron, size: 12).foregroundStyle(hovering ? Palette.onAccent : Palette.muted)
  420              .font(.geist(13))
  421              .padding(.horizontal, 10)
  422              .frame(height: 32)
  423              .background(RoundedRectangle(cornerRadius: 7).fill(hovering ? Palette.accent : .clear))
  424              .contentShape(Rectangle())
  426          .buttonStyle(.pointer)
  427          .onHover { hovering = $0 }

#### MenuButton (SaydApp.swift:431)
  433      func makeBody(configuration: Configuration) -> some View {
  435              .font(.geist(12, .semibold))
  436              .foregroundStyle(primary ? Palette.onAccent : Palette.ink)
  437              .frame(height: 28)
  438              .background(RoundedRectangle(cornerRadius: 7).fill(primary ? Palette.accent : Palette.sunken))
  439              .opacity(configuration.isPressed ? 0.8 : 1)
