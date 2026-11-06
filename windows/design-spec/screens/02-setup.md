# Screen 02-setup

Purpose: first-run setup after sign-in. Phases: Account, Allow (on Windows only the microphone; there is no Accessibility step), talk key on the drawn keyboard (KeyboardPicker: record any key or combination, red dots on taken keys, free, catch or taken card), practice dictations (second practice shows Polish), Fast or Private choice, done.
Every step is centred vertically (SaydScroll centered). The Windows keyboard drawing must be a PC layout (Ctrl, Windows key, Alt) instead of the MacBook one, with the same look.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## SetupView.swift

#### SetupView (SetupView.swift:5)
   35      var body: some View {
   36          VStack(spacing: 0) {
   38              Divider().overlay(Palette.line)
   39              SaydScroll(centered: true) {
   41                      .frame(maxWidth: 680)
   42                      .padding(.vertical, 40)
   43                      .frame(maxWidth: .infinity)
   46              Divider().overlay(Palette.line)
   49          .background(Palette.bg)
   50          .foregroundStyle(Palette.ink)
   51          .font(.geist(13))
   52          .onAppear { enter(step) }
   73      private var topBar: some View {
   74          HStack(spacing: 0) {
   77              Image("Wordmark").resizable().scaledToFit().frame(height: 18)
   78              Spacer()
   79              HStack(spacing: 22) {
   80                  ForEach(phases.indices, id: \.self) { i in
   84                      VStack(alignment: .leading, spacing: 6) {
   85                          Text(phase.label)
   86                              .font(.geist(12, .semibold))
   87                              .foregroundStyle(active ? Palette.ink : (past ? Palette.accentText : Palette.muted))
   88                          HStack(spacing: 4) {
   89                              ForEach(phase.steps, id: \.self) { s in
   90                                  Capsule()
   91                                      .fill(s.rawValue <= step.rawValue ? Palette.accent : Palette.line)
   92                                      .frame(width: s == step ? 26 : 14, height: 4)
   98              Spacer()
   99              HStack(spacing: 8) {
  100                  Text(timeLeft).font(.geist(12)).foregroundStyle(Palette.muted)
  101                  Pill(icon: "hi-star", text: "\(xp) XP", iconColor: Palette.gold)
  103              .frame(width: 200, alignment: .trailing)
  105          .padding(.horizontal, 16)
  106          .frame(height: 52)
  107          .animation(.snappy(duration: 0.2), value: step)
  120      private var footer: some View {
  121          HStack(spacing: 10) {
  123                  Button("Back") { step = Step(rawValue: step.rawValue - 1) ?? .welcome }
  124                      .buttonStyle(SecondaryButton())
  126              Spacer()
  128                  Button("Skip for now") { advance() }
  129                      .buttonStyle(.pointer)
  130                      .font(.geist(13, .semibold))
  131                      .foregroundStyle(Palette.muted)
  132                      .padding(.horizontal, 8)
  134              Button(nextLabel) { next() }
  135                  .buttonStyle(PrimaryButton(color: blocked ? Palette.sunken : Palette.ink, text: blocked ? Palette.muted : Palette.bg))
  139          .padding(.horizontal, 28)
  140          .frame(height: 68)
  201      private var content: some View {
  232      private var welcome: some View {
  233          VStack(spacing: 30) {
  234              HStack(spacing: 0) {
  235                  Text("Talk. ")
  236                  Text("Sayd").foregroundStyle(Palette.accentText)
  237                  Text(" writes it.")
  239              .font(.serif(60))
  240              .tracking(-1.8)
  242              VStack(alignment: .leading, spacing: 14) {
  243                  SectionLabel(text: "You say")
  244                  DiffText(raw: "Um, so send it Friday, no wait, Monday, like first thing",
  246                      .font(.geist(17))
  247                  Divider().overlay(Palette.line)
  248                  SectionLabel(text: "Sayd writes")
  249                  Text("Send it Monday, first thing.").font(.geist(20, .medium))
  251              .padding(24)
  252              .frame(maxWidth: 520, alignment: .leading)
  253              .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
  254              .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
  256              HStack(spacing: 8) {
  257                  Pill(icon: "hi-flash", text: "About 90 seconds", iconColor: Palette.accentText)
  258                  Pill(icon: "hi-shield", text: "Audio never saved", iconColor: Palette.accentText)
  259                  Pill(icon: "hi-lock", text: "History stays on your Mac", iconColor: Palette.accentText)
  269      private var mic: some View {
  272          return VStack(spacing: 22) {
  273              HugeIcon(on ? "hi-wave" : (denied ? "hi-lock" : "hi-mic"), size: 44)
  274                  .foregroundStyle(on ? Palette.onAccent : (denied ? Palette.warnText : Palette.bg))
  275                  .frame(width: 120, height: 120)
  276                  .background(Circle().fill(on ? Palette.accent : (denied ? Palette.warnBg : Palette.ink)))
  277                  .padding(14)
  278                  .background(Circle().fill(on ? Palette.accentSoft : .clear))
  280              Text(on ? "Say hello. See the bars move?" : (denied ? "Sayd can't hear you yet" : "Sayd needs to hear you"))
  281                  .font(.serif(40))
  282                  .tracking(-1)
  283                  .multilineTextAlignment(.center)
  286                  VStack(spacing: 10) {
  288                      Label { Text(state.activeMicrophoneName) } icon: { HugeIcon("hi-mic", size: 14) }
  289                          .font(.geist(12))
  290                          .foregroundStyle(Palette.muted)
  293                  VStack(spacing: 12) {
  294                      Text("macOS blocked the mic. Switch on Sayd in Privacy and Security, Microphone.")
  295                          .font(.geist(13))
  296                          .foregroundStyle(Palette.warnText)
  297                          .multilineTextAlignment(.center)
  298                      Button("Open Settings") { Permissions.openMicrophoneSettings() }
  299                          .buttonStyle(PrimaryButton())
  302                  Button {
  305                      HStack(spacing: 7) { HugeIcon("hi-mic", size: 16); Text("Allow microphone") }
  307                  .buttonStyle(PrimaryButton())
  310              Text("Sayd only listens while you hold your key. Audio is never saved.")
  311                  .font(.geist(12))
  312                  .foregroundStyle(Palette.muted)
  316      private var accessibility: some View {
  318          return VStack(spacing: 22) {
  319              Text(on ? "Sayd can paste for you" : "Let Sayd type where you type")
  320                  .font(.serif(40))
  321                  .tracking(-1)
  322              Text("Accessibility lets Sayd hear your talk key in any app and paste your words where your cursor is.")
  323                  .font(.geist(13))
  324                  .foregroundStyle(Palette.muted)
  325                  .multilineTextAlignment(.center)
  326                  .frame(maxWidth: 460)
  329              VStack(alignment: .leading, spacing: 0) {
  330                  HStack(spacing: 6) {
  331                      Text("Privacy and Security").foregroundStyle(Palette.muted)
  332                      HugeIcon("hi-arrow", size: 12).foregroundStyle(Palette.muted)
  333                      Text("Accessibility").font(.geist(12, .semibold))
  335                  .font(.geist(12))
  336                  .padding(14)
  337                  Divider().overlay(Palette.line)
  338                  HStack(spacing: 10) {
  339                      Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 24, height: 24)
  340                      Text("Sayd").font(.geist(13, .semibold))
  341                      Spacer()
  343                          Text("Switch this on").font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
  345                      Capsule()
  346                          .fill(on ? Palette.accent : Palette.line)
  347                          .frame(width: 34, height: 20)
  348                          .overlay(alignment: on ? .trailing : .leading) {
  349                              Circle().fill(.white).frame(width: 16, height: 16).padding(2)
  352                  .padding(14)
  353                  .background(on ? Palette.accentSoft : (axOpened ? Palette.sunken : .clear))
  355              .frame(width: 400)
  356              .background(RoundedRectangle(cornerRadius: 14).fill(Palette.surface))
  357              .clipShape(RoundedRectangle(cornerRadius: 14))
  358              .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
  360              HStack(spacing: 8) {
  367                  Button {
  371                      HStack(spacing: 7) { HugeIcon("hi-settings", size: 16); Text("Open System Settings") }
  373                  .buttonStyle(PrimaryButton())
  375                      HStack(spacing: 8) {
  376                          ProgressView().controlSize(.small)
  377                          Text("Waiting for the switch. Sayd moves on by itself.").font(.geist(12)).foregroundStyle(Palette.muted)
  384      private func axStep(_ number: Int, _ text: String, done: Bool) -> some View {
  385          HStack(spacing: 8) {
  386              Group {
  387                  if done { HugeIcon("hi-check", size: 12) } else { Text("\(number)").font(.geist(11, .semibold)) }
  389              .foregroundStyle(done ? Palette.onAccent : Palette.muted)
  390              .frame(width: 20, height: 20)
  391              .background(Circle().fill(done ? Palette.accent : Palette.sunken))
  392              Text(text).font(.geist(12, .semibold)).foregroundStyle(done ? Palette.accentText : Palette.ink)
  394          .padding(.horizontal, 12)
  395          .frame(height: 34)
  396          .background(Capsule().fill(done ? Palette.accentSoft : Palette.surface))
  397          .overlay(Capsule().strokeBorder(Palette.line))
  400      private var key: some View {
  401          VStack(spacing: 24) {
  402              Text("Pick your talk key").font(.serif(40)).tracking(-1)
  404              Text("The green key is the one you hold to talk. Want another? Record any key or combination.")
  405                  .font(.geist(14))
  406                  .foregroundStyle(Palette.muted)
  407                  .multilineTextAlignment(.center)
  408                  .frame(maxWidth: 480)
  409                  .padding(.top, -12)
  411              KeyboardPicker(state: state, tested: $keyTested, unit: 34)
  413              HStack(spacing: 10) {
  419              HStack(spacing: 8) {
  420                  HugeIcon(keyTested ? "hi-check" : "hi-keyboard", size: 16)
  421                  Text(keyTested ? "Works. Nice." : "Press the green key once to test it")
  422                      .font(.geist(13, .semibold))
  424              .foregroundStyle(keyTested ? Palette.accentText : Palette.ink)
  425              .padding(.horizontal, 18)
  426              .frame(height: 42)
  427              .background(Capsule().fill(keyTested ? Palette.accentSoft : Palette.sunken))
  432      private func howTo(_ icon: String, _ text: String) -> some View {
  433          HStack(spacing: 8) {
  434              HugeIcon(icon, size: 15).foregroundStyle(Palette.accentText)
  435              Text(text).font(.geist(12, .semibold))
  437          .padding(.horizontal, 14)
  438          .frame(height: 36)
  439          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
  440          .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  443      private var engine: some View {
  444          VStack(spacing: 22) {
  445              Text("Fast or fully private?").font(.serif(40)).tracking(-1)
  446              HStack(alignment: .top, spacing: 14) {
  463                  Text("Cloud isn't connected on this Mac yet, so Sayd writes with Instant for now.")
  464                      .font(.geist(12))
  465                      .foregroundStyle(Palette.warnText)
  469                      .frame(maxWidth: 520)
  471              Text("Change it any time in Settings.").font(.geist(12)).foregroundStyle(Palette.muted)
  475      private func engineCard(cloud: Bool, name: String, icon: String, facts: [(String, String)]) -> some View {
  477          return Button { state.cloud.enabled = cloud } label: {
  478              VStack(alignment: .leading, spacing: 14) {
  479                  HStack {
  480                      HugeIcon(icon, size: 20)
  481                          .foregroundStyle(on ? Palette.accentText : Palette.ink)
  482                          .frame(width: 42, height: 42)
  483                          .background(RoundedRectangle(cornerRadius: 12).fill(on ? Palette.accentSoft : Palette.sunken))
  484                      Spacer()
  485                      if on { HugeIcon("hi-check", size: 18).foregroundStyle(Palette.accentText) }
  487                  Text(name).font(.serif(28))
  488                  VStack(alignment: .leading, spacing: 8) {
  489                      ForEach(facts.indices, id: \.self) { i in
  490                          HStack(spacing: 8) {
  491                              HugeIcon(facts[i].0, size: 14).foregroundStyle(Palette.muted)
  492                              Text(facts[i].1).font(.geist(12))
  497              .padding(8)
  500          .buttonStyle(.pointer)
  503      private func practice(result: PracticeResult?, badge: String, title: String, hint: String, script: String, win: String) -> some View {
  506          return VStack(spacing: 18) {
  507              Pill(icon: "hi-mic", text: badge, iconColor: Palette.accentText, background: Palette.accentSoft, foreground: Palette.accentText)
  508              Text(title).font(.serif(40)).tracking(-1)
  509              Text(hint).font(.geist(13)).foregroundStyle(Palette.muted)
  511              VStack(alignment: .leading, spacing: 14) {
  512                  Text(script).font(.geist(13, .medium)).foregroundStyle(Palette.muted)
  513                  Divider().overlay(Palette.line)
  515                      Text(result.text).font(.geist(18, .medium)).textSelection(.enabled)
  516                      VStack(alignment: .leading, spacing: 4) {
  517                          SectionLabel(text: "You said")
  518                          DiffText(raw: result.raw, cleaned: result.text).font(.geist(13))
  521                      Text(listening ? "Listening…" : (working ? "Writing…" : "Your words show up here."))
  522                          .font(.geist(18))
  523                          .foregroundStyle(Palette.muted)
  526              .padding(20)
  527              .frame(maxWidth: 560, minHeight: 150, alignment: .topLeading)
  528              .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  529              .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
  531              HStack(spacing: 14) {
  532                  Button { state.toggleDictation() } label: {
  533                      HugeIcon(listening ? "hi-pause" : "hi-mic", size: 22)
  534                          .foregroundStyle(Palette.bg)
  535                          .frame(width: 56, height: 56)
  536                          .background(Circle().fill(listening ? Palette.record : Palette.ink))
  537                          .contentShape(Circle())
  539                  .buttonStyle(.pointer)
  541                  HStack(spacing: 0) {
  542                      Text("Hold ")
  543                      Text(state.pushKey.short).font(.geist(13, .semibold)).foregroundStyle(Palette.accentText)
  544                      Text(listening ? " or click again to finish" : " or click the mic")
  546                  .font(.geist(13))
  547                  .foregroundStyle(Palette.muted)
  551                  Pill(icon: "hi-star", text: win, iconColor: Palette.gold)
  554                  Text("The speech model is still downloading. Give it a minute, or skip for now.")
  555                      .font(.geist(12))
  556                      .foregroundStyle(Palette.warnText)
  578      private var appsStep: some View {
  579          VStack(spacing: 22) {
  580              Text("Where do you write most?").font(.serif(40)).tracking(-1)
  581              LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 3), spacing: 12) {
  582                  ForEach(appGroups, id: \.name) { group in
  584                      Button {
  587                          VStack(alignment: .leading, spacing: 12) {
  588                              HStack {
  590                                      AppIconView(bundleID: first, name: group.name, size: 34)
  592                                      HugeIcon("hi-translate", size: 18)
  593                                          .foregroundStyle(on ? Palette.accentText : Palette.ink)
  594                                          .frame(width: 34, height: 34)
  595                                          .background(RoundedRectangle(cornerRadius: 9).fill(on ? Palette.accentSoft : Palette.sunken))
  597                                  Spacer()
  598                                  if on { HugeIcon("hi-check", size: 16).foregroundStyle(Palette.accentText) }
  600                              Text(group.name).font(.geist(14, .semibold))
  601                              HStack(spacing: 5) {
  602                                  HugeIcon(group.style.icon, size: 13)
  603                                  Text(group.bundleIDs.isEmpty ? "Default style" : group.style.shortTitle).font(.geist(12))
  605                              .foregroundStyle(on ? Palette.accentText : Palette.muted)
  607                          .padding(6)
  610                      .buttonStyle(.pointer)
  613              Text("Each app gets the style that fits it. You can change any of them in Settings, Writing styles.")
  614                  .font(.geist(12))
  615                  .foregroundStyle(Palette.muted)
  630      private var words: some View {
  631          VStack(spacing: 22) {
  632              Text("Names Sayd should know").font(.serif(40)).tracking(-1)
  633              Text("Your name, your company, people you message.").font(.geist(13)).foregroundStyle(Palette.muted)
  634              HStack(spacing: 8) {
  635                  HStack(spacing: 8) {
  636                      HugeIcon("hi-dictionary", size: 16).foregroundStyle(Palette.muted)
  637                      TextField("Type a name or word", text: $newWord)
  639                          .font(.geist(14))
  642                  .padding(.horizontal, 14)
  643                  .frame(height: 42)
  644                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
  645                  .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
  646                  Button("Add", action: addWord)
  647                      .buttonStyle(PrimaryButton())
  650              .frame(maxWidth: 460)
  653                  LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: 8)], spacing: 8) {
  654                      ForEach(state.dictionary) { entry in
  655                          HStack(spacing: 6) {
  656                              Text(entry.word).font(.geist(13, .semibold)).lineLimit(1)
  657                              Spacer(minLength: 0)
  658                              Button { state.removeWord(entry) } label: {
  659                                  HugeIcon("hi-close", size: 12).foregroundStyle(Palette.muted)
  661                              .buttonStyle(.pointer)
  663                          .padding(.horizontal, 12)
  664                          .frame(height: 34)
  665                          .background(Capsule().fill(Palette.accentSoft))
  668                  .frame(maxWidth: 560)
  670              Text("You can add more any time in Dictionary.").font(.geist(12)).foregroundStyle(Palette.muted)
  681      private var done: some View {
  682          VStack(spacing: 22) {
  683              HugeIcon("hi-check", size: 40)
  684                  .foregroundStyle(Palette.onAccent)
  685                  .frame(width: 96, height: 96)
  686                  .background(Circle().fill(Palette.accent))
  687                  .padding(12)
  688                  .background(Circle().fill(Palette.accentSoft))
  689              Text("You're set").font(.serif(48)).tracking(-1.2)
  690              HStack(spacing: 12) {
  695              .frame(maxWidth: 520)
  696              Text("Words a day. Hit it to grow your streak.").font(.geist(12)).foregroundStyle(Palette.muted)
  697              HStack(spacing: 12) {
  704      private func goalCard(_ words: Int, _ label: String, _ icon: String) -> some View {
  706          return Button { state.dailyGoal = words } label: {
  707              VStack(spacing: 6) {
  708                  HugeIcon(icon, size: 20).foregroundStyle(on ? Palette.fire : Palette.muted)
  709                  Text(words.formatted()).font(.serif(28))
  710                  Text(label).font(.geist(12)).foregroundStyle(Palette.muted)
  712              .padding(.vertical, 6)
  715          .buttonStyle(.pointer)
  718      private func tip(logo: Bool, _ text: String) -> some View {
  719          HStack(spacing: 10) {
  721                  Image(nsImage: SaydApp.menuBarLogo).resizable().scaledToFit().frame(height: 14).foregroundStyle(Palette.ink)
  723                  HugeIcon("hi-wave", size: 16).foregroundStyle(Palette.accentText)
  725              Text(text).font(.geist(12, .semibold))
  727          .padding(.horizontal, 14)
  728          .frame(height: 40)
  729          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
  730          .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))

#### MicTestBars (SetupView.swift:735)
  738      var body: some View {
  739          HStack(alignment: .center, spacing: 4) {
  740              ForEach(Array(meter.levels.enumerated()), id: \.offset) { _, level in
  741                  Capsule()
  742                      .fill(level > 0.05 ? Palette.accent : Palette.line)
  743                      .frame(width: 6, height: 6 + 44 * level)
  746          .frame(height: 52)
  747          .animation(.easeOut(duration: 0.08), value: meter.levels)

## KeyboardPicker.swift

#### KeyboardPicker (KeyboardPicker.swift:11)
   22      var body: some View {
   23          VStack(spacing: 16) {
   26                  .animation(.snappy(duration: 0.25), value: rec.phase)
   28          .onAppear(perform: listen)
   41      private var keyboard: some View {
   42          VStack(spacing: gap) {
   43              ForEach(Array(KeyNames.layout.enumerated()), id: \.offset) { index, row in
   44                  HStack(spacing: gap) {
   45                      ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
   51          .padding(12)
   52          .background(RoundedRectangle(cornerRadius: 18).fill(Palette.sunken))
   53          .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
   75      private func keyCell(_ cell: KeyNames.Cell, short: Bool) -> some View {
  101              Button {
  104                  VStack(alignment: cell.right ? .trailing : .leading, spacing: 1) {
  106                          Text(cell.glyph).font(.geist(cell.word.isEmpty ? unit * 0.34 : unit * 0.3, .semibold))
  107                              .foregroundStyle(l == .plain ? Palette.ink : ink)
  110                          if !cell.glyph.isEmpty { Spacer(minLength: 0) }
  111                          Text(cell.word).font(.geist(max(8, unit * 0.22), .medium))
  112                              .lineLimit(1).minimumScaleFactor(0.6)
  115                  .foregroundStyle(ink)
  116                  .padding(.horizontal, cell.word.isEmpty ? 2 : 5)
  117                  .padding(.vertical, short ? 2 : 5)
  118                  .frame(width: width(cell.units), height: h, alignment: alignment)
  119                  .background(RoundedRectangle(cornerRadius: 7).fill(fill))
  120                  .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(edge, lineWidth: down ? 1.5 : 1))
  121                  .overlay(alignment: .topTrailing) {
  123                          Circle().fill(Palette.warnText).frame(width: 6, height: 6).padding(4)
  124                              .transition(.scale.combined(with: .opacity))
  127                  .offset(y: down ? 2 : 0)
  128                  .shadow(color: .black.opacity(down ? 0 : 0.05), radius: 0, y: down ? 0 : 2)
  129                  .animation(.snappy(duration: 0.15), value: l)
  130                  .animation(.snappy(duration: 0.2), value: rec.taken)
  131                  .contentShape(Rectangle())
  133              .buttonStyle(.pointer)
  135              .help(code.map { KeyNames.sidedName($0) } ?? "")
  139      private func arrows(width w: CGFloat, height h: CGFloat) -> some View {
  142          func small(_ label: String, _ code: Int) -> some View {
  144              return Text(label)
  145                  .font(.geist(8))
  146                  .foregroundStyle(l == .bad ? Palette.warnText : (l == .plain ? Palette.muted : Palette.accentText))
  147                  .frame(width: kw, height: kh)
  148                  .background(RoundedRectangle(cornerRadius: 5).fill(l == .bad ? Palette.warnBg : (l == .plain ? Palette.surface : Palette.accentSoft)))
  149                  .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(l == .bad ? Palette.warnText : (l == .plain ? Palette.line : Palette.accent)))
  150                  .overlay(alignment: .topTrailing) {
  151                      if rec.taken.contains(code) { Circle().fill(Palette.warnText).frame(width: 4, height: 4).padding(2) }
  154          return HStack(alignment: .bottom, spacing: 4) {
  156              VStack(spacing: 4) { small("▲", 126); small("▼", 125) }
  159          .frame(width: w, height: h, alignment: .bottom)
  165      private var footer: some View {
  168              VStack(spacing: 8) {
  169                  HStack(spacing: 10) {
  170                      Text("Your talk key:").foregroundStyle(Palette.muted)
  172                      Button { rec.start(state: state) } label: {
  173                          Text("Record a new one").font(.geist(13, .semibold))
  174                              .padding(.horizontal, 14).frame(height: 32)
  175                              .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
  176                              .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  178                      .buttonStyle(.pointer)
  180                  .font(.geist(15, .semibold))
  181                  Text(state.pushKey.whereIs)
  182                      .font(.geist(13)).foregroundStyle(Palette.muted)
  183                      .multilineTextAlignment(.center).frame(maxWidth: 520)
  186              VStack(spacing: 10) {
  187                  HStack(spacing: 10) {
  189                      Text("Recording:").foregroundStyle(Palette.muted)
  191                          Text("press the key or keys you want").foregroundStyle(Palette.ink)
  195                              Text("+ add a key, or let go").foregroundStyle(Palette.muted).font(.geist(14, .medium))
  199                  .font(.geist(15, .semibold))
  200                  HStack(spacing: 16) {
  205                      Button("Cancel") { rec.cancel(state: state) }
  206                          .buttonStyle(.pointer).font(.geist(12, .semibold)).foregroundStyle(Palette.muted)
  208                  .font(.geist(12))
  209                  .foregroundStyle(Palette.muted)
  212              VStack(spacing: 12) {
  213                  HStack(spacing: 12) {
  214                      Image(systemName: verdict.isFree ? "checkmark" : "exclamationmark")
  215                          .font(.system(size: 11, weight: .bold))
  216                          .foregroundStyle(Palette.bg)
  217                          .frame(width: 22, height: 22)
  218                          .background(Circle().fill(verdict.isFree ? Palette.accent : Palette.warnText))
  219                      (Text(verdict.title(candidate)).font(.geist(13.5, .semibold)) + Text(" " + verdict.detail(candidate)).font(.geist(13.5)))
  220                          .fixedSize(horizontal: false, vertical: true)
  221                      Spacer(minLength: 0)
  223                  .foregroundStyle(verdict.isFree ? Palette.accentText : Palette.warnText)
  224                  .padding(.horizontal, 14).padding(.vertical, 12)
  225                  .frame(maxWidth: 540)
  226                  .background(RoundedRectangle(cornerRadius: 12).fill(verdict.isFree ? Palette.accentSoft : Palette.warnBg))
  228                  HStack(spacing: 8) {
  248      private func legend(_ color: Color, _ text: String) -> some View {
  249          HStack(spacing: 6) { Circle().fill(color).frame(width: 7, height: 7); Text(text) }
  252      private func smallButton(_ title: String, filled: Bool, quiet: Bool = false, action: @escaping () -> Void) -> some View {
  253          Button(action: action) {
  254              Text(title).font(.geist(13, .semibold))
  255                  .foregroundStyle(filled ? Palette.onAccent : (quiet ? Palette.muted : Palette.ink))
  256                  .padding(.horizontal, 14).frame(height: 34)
  257                  .background(RoundedRectangle(cornerRadius: 10).fill(filled ? Palette.accent : (quiet ? Color.clear : Palette.surface)))
  258                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(filled || quiet ? Color.clear : Palette.line))
  260          .buttonStyle(.pointer)

#### KeyChips (KeyboardPicker.swift:301)
  306      var body: some View {
  307          HStack(spacing: 6) {
  308              ForEach(Array(parts.enumerated()), id: \.offset) { index, part in
  309                  if index > 0 { Text("+").font(.geist(13)).foregroundStyle(Palette.muted) }
  310                  Text(part)
  311                      .font(.geist(13, .semibold))
  312                      .foregroundStyle(tone == .good ? Palette.accentText : Palette.warnText)
  313                      .padding(.horizontal, 10).frame(height: 30)
  314                      .background(RoundedRectangle(cornerRadius: 8).fill(tone == .good ? Palette.accentSoft : Palette.warnBg))
  315                      .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(tone == .good ? Palette.accent : Palette.warnText))

#### PulseDot (KeyboardPicker.swift:334)
  336      var body: some View {
  337          Circle().fill(Palette.accent).frame(width: 8, height: 8)
  338              .overlay(Circle().stroke(Palette.accent.opacity(on ? 0 : 0.5), lineWidth: on ? 8 : 0).scaleEffect(on ? 1.6 : 1))
  339              .onAppear { withAnimation(.easeOut(duration: 1.1).repeatForever(autoreverses: false)) { on = true } }

#### KeyRecorder (KeyboardPicker.swift:346)

#### KeyVerdict (KeyboardPicker.swift:430)

#### TalkKeyCheck (KeyboardPicker.swift:458)

#### KeyNames (KeyboardPicker.swift:706)
