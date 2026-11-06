# Screen 10-pill

Purpose: the floating pill while dictating: 460 x 76 window that never takes focus, listening level, writing state, notices (Private mode until Monday with Upgrade, Private until Monday tag, Polish is on). Position options (PillSpot).
Windows note: borderless, transparent, always on top, WS_EX_NOACTIVATE, click-through where the Mac version is.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## OverlayController.swift

#### PillSpot (OverlayController.swift:5)

#### OverlayController (OverlayController.swift:21)
   96              context.timingFunction = CAMediaTimingFunction(name: .easeIn)

#### ClickThroughHostingView (OverlayController.swift:109)

#### OverlayView (OverlayController.swift:115)
  118      var body: some View {
  119          HStack(spacing: 10) {
  121                  Image(nsImage: icon)
  122                      .resizable()
  124                      .frame(width: 28, height: 28)
  125                      .help(state.targetApp?.name ?? "")
  127                  RoundedRectangle(cornerRadius: 7)
  128                      .fill(Palette.sunken)
  129                      .frame(width: 28, height: 28)
  130                      .overlay(HugeIcon("hi-laptop", size: 16).foregroundStyle(Palette.muted))
  132              Group { content }
  134                  .transition(AnyTransition.opacity.combined(with: AnyTransition.scale(scale: 0.85)))
  136          .padding(.leading, showsApp ? 8 : 14)
  137          .padding(.trailing, 16)
  138          .frame(height: 44)
  139          .background(Capsule().fill(Palette.pill))
  140          .overlay(Capsule().strokeBorder(ringColor, lineWidth: 1))
  141          .background(Capsule().fill(glowColor).padding(-4))
  142          .shadow(color: .black.opacity(0.18), radius: 14, y: 8)
  143          .animation(.spring(duration: 0.4, bounce: 0.35), value: contentKey)
  144          .frame(width: 460, height: 76)
  173      private var content: some View {
  176              HugeIcon(state.handsFree ? "hi-lock" : "hi-mic", size: 18)
  177                  .foregroundStyle(state.handsFree ? Palette.accentText : Palette.record)
  178                  .help(state.handsFree ? "Hands-free. Press your talk key or Done to finish, Esc to cancel." : "")
  181                  TimelineView(.periodic(from: started, by: 1)) { context in
  182                      Text(Self.clock(context.date.timeIntervalSince(started)))
  183                          .font(.geist(12, .medium))
  184                          .monospacedDigit()
  185                          .foregroundStyle(Palette.muted)
  192              HugeIcon("hi-sparkles", size: 18).foregroundStyle(Palette.accentText)
  194              Text(state.phase == .polishing ? "Polishing" : "Writing")
  195                  .font(.geist(13, .semibold))
  196                  .foregroundStyle(Palette.ink)
  198              HugeIcon(message.lowercased().contains("hear") ? "hi-mic" : "hi-info", size: 18)
  199                  .foregroundStyle(Palette.warnText)
  200              Text(message)
  201                  .font(.geist(13, .semibold))
  202                  .foregroundStyle(Palette.ink)
  203                  .lineLimit(1)
  211      private func noticeView(_ notice: PillNotice) -> some View {
  214              HugeIcon("hi-check", size: 18).foregroundStyle(Palette.accentText)
  215              Text(copied ? "Copied" : "Pasted").font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
  218                  Button { state.openSettings(.account) } label: {
  219                      HStack(spacing: 5) {
  220                          HugeIcon("hi-laptop", size: 12)
  221                          Text("Private until Monday").font(.geist(11.5, .semibold)).lineLimit(1)
  223                      .foregroundStyle(Palette.accentText)
  224                      .padding(.horizontal, 9)
  225                      .frame(height: 24)
  226                      .background(Capsule().fill(Palette.accentSoft))
  228                  .buttonStyle(.pointer)
  230                  Text("\(words) \(words == 1 ? "word" : "words")").font(.geist(12)).foregroundStyle(Palette.muted)
  240              HStack(spacing: 4) {
  241                  ForEach(WritingMode.allCases) { item in
  242                      HugeIcon(item.icon, size: 13)
  243                          .foregroundStyle(item == mode ? Palette.onAccent : Palette.muted)
  244                          .frame(width: 24, height: 24)
  245                          .background(Circle().fill(item == mode ? Palette.accent : Palette.pillSunken))
  248              Text(mode.shortTitle).font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
  249              Text(app.map { "for \($0)" } ?? "⌃⌥\((WritingMode.allCases.firstIndex(of: mode) ?? 0) + 1)")
  250                  .font(.geist(12))
  251                  .foregroundStyle(Palette.muted)
  252                  .lineLimit(1)
  254              HugeIcon("hi-download", size: 18).foregroundStyle(Palette.accentText)
  255              Text("Private AI").font(.geist(13, .semibold)).foregroundStyle(Palette.ink)
  257                  Capsule()
  258                      .fill(Palette.pillSunken)
  259                      .frame(width: 90, height: 6)
  260                      .overlay(alignment: .leading) {
  261                          Capsule().fill(Palette.accent).frame(width: 90 * fraction, height: 6)
  263                  Text("\(Int(fraction * 100))%").font(.geist(12, .medium)).monospacedDigit().foregroundStyle(Palette.muted)
  265              Text("Instant until ready").font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
  267              HugeIcon(icon, size: 18).foregroundStyle(Palette.gold)
  268              Text(text).font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
  269              HugeIcon("hi-sparkles", size: 15).foregroundStyle(Palette.gold)
  271              HugeIcon("hi-laptop", size: 18).foregroundStyle(Palette.accentText)
  272              Text("Private mode until Monday").font(.geist(13, .semibold)).foregroundStyle(Palette.ink).lineLimit(1)
  275              HugeIcon("hi-mic", size: 18).foregroundStyle(Palette.muted)
  276              HStack(spacing: 3) {
  277                  ForEach(0..<8, id: \.self) { _ in
  278                      Capsule().fill(Palette.muted).frame(width: 3, height: 3)
  281              Text("Didn't catch that").font(.geist(13, .semibold)).foregroundStyle(Palette.ink)

#### PillAction (OverlayController.swift:322)
  328      var body: some View {
  329          Button(action: action) {
  330              HStack(spacing: 5) {
  331                  HugeIcon(icon, size: 13)
  332                  Text(label).font(.geist(12, .semibold))
  334              .foregroundStyle(primary ? Palette.onAccent : Palette.ink)
  335              .padding(.horizontal, 10)
  336              .frame(height: 28)
  337              .background(Capsule().fill(primary ? Palette.accent : Palette.pillSunken))
  338              .contentShape(Capsule())
  340          .buttonStyle(.pointer)

#### Waveform (OverlayController.swift:345)
  349      var body: some View {
  350          HStack(alignment: .center, spacing: 3) {
  351              ForEach(Array(levels.enumerated()), id: \.offset) { _, level in
  352                  Capsule()
  353                      .fill(Palette.accent)
  354                      .frame(width: 3, height: 4 + 20 * level)
  357          .frame(height: 24)
  358          .animation(.linear(duration: 0.08), value: levels)

#### Shimmer (OverlayController.swift:363)
  366      var body: some View {
  367          Capsule()
  368              .fill(Palette.pillSunken)
  369              .frame(width: 92, height: 6)
  370              .overlay(
  371                  GeometryReader { geo in
  372                      Capsule()
  373                          .fill(LinearGradient(colors: [.clear, Palette.accent, .clear], startPoint: .leading, endPoint: .trailing))
  374                          .frame(width: geo.size.width * 0.6)
  375                          .offset(x: phase * geo.size.width)
  378              .clipShape(Capsule())
  379              .onAppear {
  380                  withAnimation(.linear(duration: 1.1).repeatForever(autoreverses: false)) { phase = 1 }
