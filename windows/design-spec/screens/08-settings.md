# Screen 08-settings

Purpose: Settings panes: General (While you talk: lower, mute, pause, nothing; only when using speakers; safe music level), Shortcuts (KeyboardPicker), Writing styles (Instant, Polish, Structure, Pidgin to English, your own style settings; Pro notes), AI and privacy (Fast or Private, speech engine, history), Plan and account (account card, weekly cloud word meter, Pro card monthly or yearly with the guarantee line, founding card, Manage billing, Delete account, Version row with the 7 taps), Developer (admins only).

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## SettingsScreen.swift

#### SettingsScreen (SettingsScreen.swift:8)
   72      var body: some View {
   73          HStack(spacing: 0) {
   75              Divider().overlay(Palette.line)
   76              SaydScroll {
   77                  VStack(alignment: .leading, spacing: 20) {
   78                      VStack(alignment: .leading, spacing: 4) {
   79                          Text(pane.title).font(.serif(34)).tracking(-0.8)
   80                          Text(pane.subtitle).font(.geist(13)).foregroundStyle(Palette.muted)
   85                  .frame(maxWidth: 760, alignment: .leading)
   86                  .padding(.horizontal, 40)
   87                  .padding(.vertical, 28)
   88                  .frame(maxWidth: .infinity, alignment: .center)
   90                  .transition(.opacity.combined(with: .offset(y: 10)))
   94          .onAppear(perform: takePaneRequest)
  106      private var sidebar: some View {
  107          VStack(alignment: .leading, spacing: 2) {
  108              SectionLabel(text: "Settings").padding(.horizontal, 10).padding(.bottom, 6)
  109              ForEach(Pane.allCases.filter { $0 != .developer || (developerMode && accountState.isAdmin) }) { item in
  111                  Button {
  112                      withAnimation(.snappy(duration: 0.25)) { pane = item }
  114                      HStack(spacing: 10) {
  115                          HugeIcon(item.icon, size: 16).foregroundStyle(on ? Palette.accentText : Palette.muted)
  116                          Text(item.title)
  117                              .font(.geist(13, on ? .semibold : .medium))
  118                              .foregroundStyle(on ? Palette.ink : Palette.muted)
  119                          Spacer()
  121                      .padding(.horizontal, 10)
  122                      .frame(height: 34)
  123                      .background {
  125                              RoundedRectangle(cornerRadius: 9)
  126                                  .fill(Palette.sunken)
  127                                  .matchedGeometryEffect(id: "pane", in: paneSlider)
  130                      .contentShape(Rectangle())
  132                  .buttonStyle(.pointer)
  134              Spacer()
  135              Text("Sayd \(AppInfo.version), by Yves Kwameh")
  136                  .font(.geist(11))
  137                  .foregroundStyle(Palette.muted)
  138                  .padding(.horizontal, 10)
  140          .padding(.horizontal, 14)
  141          .padding(.vertical, 24)
  142          .frame(width: 230)
  146      private var content: some View {
  161      private var general: some View {
  162          VStack(alignment: .leading, spacing: 20) {
  207                      Segmented(options: [500, 1500, 3000].map { (value: $0, label: $0.formatted(), icon: String?.none) },
  209                          .fixedSize()
  216                          Button("Allow") { state.requestMicrophone() }.buttonStyle(PrimaryButton())
  223                          Button("Allow") { state.requestAccessibility() }.buttonStyle(PrimaryButton())
  230      private func whileTalkingRow(_ mode: WhileTalking, icon: String, title: String, sub: String) -> some View {
  232          return Button {
  233              withAnimation(.snappy(duration: 0.2)) { whileTalking = mode.rawValue }
  236                  .contentShape(Rectangle())
  238          .buttonStyle(.pointer)
  248      private var appearancePane: some View {
  249          VStack(alignment: .leading, spacing: 20) {
  251                  HStack(spacing: 12) {
  252                      ForEach([AppearanceMode.light, .dark, .system]) { mode in themeCard(mode) }
  254                  .padding(16)
  257                  HStack(spacing: 12) {
  258                      ForEach(PillSpot.allCases) { spot in spotCard(spot) }
  260                  .padding(16)
  265      private func themeCard(_ mode: AppearanceMode) -> some View {
  267          return Button {
  271              VStack(alignment: .leading, spacing: 10) {
  272                  HStack(spacing: 0) {
  276                  .frame(height: 84)
  277                  .clipShape(RoundedRectangle(cornerRadius: 10))
  278                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  279                  HStack(spacing: 6) {
  280                      HugeIcon(mode.icon, size: 15)
  281                      Text(mode.title).font(.geist(13, .semibold))
  282                      Spacer()
  283                      if on { HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accentText) }
  288          .buttonStyle(.pointer)
  291      private func miniWindow(dark: Bool) -> some View {
  296          return ZStack(alignment: .topLeading) {
  298              VStack(alignment: .leading, spacing: 6) {
  299                  Capsule().fill(ink.opacity(0.8)).frame(width: 34, height: 5)
  300                  RoundedRectangle(cornerRadius: 5).fill(card).frame(height: 26)
  301                  HStack(spacing: 4) {
  302                      Capsule().fill(accent).frame(width: 20, height: 5)
  303                      Capsule().fill(ink.opacity(0.3)).frame(width: 28, height: 5)
  306              .padding(10)
  308          .frame(maxWidth: .infinity)
  311      private func spotCard(_ spot: PillSpot) -> some View {
  313          return Button { state.pillSpot = spot } label: {
  314              VStack(alignment: .leading, spacing: 10) {
  315                  ZStack(alignment: spot == .top ? .top : .bottom) {
  316                      RoundedRectangle(cornerRadius: 10).fill(Palette.sunken)
  317                      Capsule()
  318                          .fill(Palette.ink)
  319                          .frame(width: 44, height: 12)
  320                          .padding(spot == .top ? .top : .bottom, 10)
  321                          .offset(x: spot == .cursor ? 26 : 0, y: spot == .cursor ? -22 : 0)
  323                  .frame(height: 84)
  324                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  325                  HStack {
  326                      Text(spot.title).font(.geist(13, .semibold))
  327                      Spacer()
  328                      if on { HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accentText) }
  333          .buttonStyle(.pointer)
  338      private var shortcuts: some View {
  339          VStack(alignment: .leading, spacing: 20) {
  348                  KeyboardPicker(state: state, unit: 38)
  349                      .padding(16)
  350                      .frame(maxWidth: .infinity)
  354                      HStack(spacing: 4) { KeyCap(text: state.pushKey.short); KeyCap(text: "×2") }
  363                      HStack(spacing: 4) { KeyCap(text: "⌃"); KeyCap(text: "⌥"); KeyCap(text: "V") }
  368                      HStack(spacing: 4) { KeyCap(text: "⌃"); KeyCap(text: "⌥"); KeyCap(text: "1 to 4") }
  373                      HStack(spacing: 4) { KeyCap(text: "⌘"); KeyCap(text: "K") }
  376                      HStack(spacing: 4) { KeyCap(text: "⌘"); KeyCap(text: ",") }
  384      private var microphone: some View {
  385          VStack(alignment: .leading, spacing: 20) {
  389                  ForEach(state.microphones) { mic in
  395              HStack(spacing: 6) {
  396                  HugeIcon("hi-check", size: 14).foregroundStyle(Palette.accentText)
  397                  Text("Using \(state.activeMicrophoneName) now").font(.geist(12)).foregroundStyle(Palette.muted)
  399              .padding(.leading, 4)
  403      private func micRow(uid: String, name: String, sub: String, last: Bool) -> some View {
  405          return Button { state.selectedMicrophoneUID = uid } label: {
  409              .contentShape(Rectangle())
  411          .buttonStyle(.pointer)
  416      private var styles: some View {
  417          VStack(alignment: .leading, spacing: 20) {
  419                  VStack(alignment: .leading, spacing: 10) {
  420                      Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) },
  422                          .fixedSize()
  423                      Text(state.writingMode.summary).font(.geist(12)).foregroundStyle(Palette.muted)
  427                          Text("This style needs an AI model. Set one up in AI and privacy. Until then Sayd uses Instant.")
  428                              .font(.geist(12))
  429                              .foregroundStyle(Palette.warnText)
  432                  .padding(16)
  433                  .frame(maxWidth: .infinity, alignment: .leading)
  437                  ForEach(styledApps, id: \.self) { bundleID in
  440                  Button(action: addApp) {
  441                      HStack(spacing: 10) {
  442                          HugeIcon("hi-plus", size: 16)
  443                              .frame(width: 28, height: 28)
  444                              .background(RoundedRectangle(cornerRadius: 8).fill(Palette.sunken))
  445                          Text("Add an app").font(.geist(13, .semibold))
  446                          Spacer()
  448                      .foregroundStyle(Palette.accentText)
  449                      .padding(.horizontal, 16)
  450                      .padding(.vertical, 12)
  451                      .contentShape(Rectangle())
  453                  .buttonStyle(.pointer)
  457                  HStack(spacing: 8) {
  458                      ProBadge()
  459                      Text("Your own style settings below (tone, length, lists, sign-off) apply with Pro.")
  460                          .font(.geist(12))
  461                          .foregroundStyle(Palette.muted)
  463                  .padding(.leading, 4)
  464                  .padding(.bottom, -8)
  484      private func appRow(_ bundleID: String) -> some View {
  487          return VStack(spacing: 0) {
  488              HStack(spacing: 12) {
  489                  AppIconView(bundleID: bundleID, name: name, size: 28)
  490                  VStack(alignment: .leading, spacing: 2) {
  491                      Text(name).font(.geist(13, .semibold))
  492                      Text(custom == nil ? "Uses your default style"
  494                          .font(.geist(12))
  495                          .foregroundStyle(Palette.muted)
  496                          .lineLimit(1)
  498                  Spacer(minLength: 12)
  499                  SaydDropdown(
  511              .padding(.horizontal, 16)
  512              .padding(.vertical, 10)
  513              Divider().overlay(Palette.line).padding(.leading, 16)
  523      private var ai: some View {
  524          VStack(alignment: .leading, spacing: 20) {
  527                      Segmented(options: [(value: SpeechChoice.whisper, label: "Whisper", icon: String?.none),
  530                          .fixedSize()
  533              SectionLabel(text: "Polishing your words").padding(.leading, 4).padding(.bottom, -12)
  534              HStack(spacing: 12) {
  554                      Segmented(options: [(value: 0, label: "Off", icon: String?.none),
  559                          .fixedSize()
  562                      Button("Clear") {
  571                          .buttonStyle(SecondaryButton())
  575              HStack(alignment: .top, spacing: 8) {
  576                  HugeIcon("hi-lock", size: 14).foregroundStyle(Palette.muted)
  577                  Text("Your history and dictionary never leave this Mac. With Fast on, only the text of each dictation is sent to the cloud model to be polished.")
  578                      .font(.geist(12))
  579                      .foregroundStyle(Palette.muted)
  580                      .fixedSize(horizontal: false, vertical: true)
  582              .padding(.leading, 4)
  624      private func engineCard(cloud: Bool) -> some View {
  636          return Button { state.cloud.enabled = cloud } label: {
  637              VStack(alignment: .leading, spacing: 12) {
  638                  HStack {
  639                      HugeIcon(cloud ? "hi-cloud" : "hi-laptop", size: 18)
  640                          .foregroundStyle(on ? Palette.accentText : Palette.ink)
  641                          .frame(width: 36, height: 36)
  642                          .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : Palette.sunken))
  643                      Spacer()
  644                      if on { HugeIcon("hi-check", size: 16).foregroundStyle(Palette.accentText) }
  646                  VStack(alignment: .leading, spacing: 2) {
  647                      Text(cloud ? "Fast" : "Private").font(.geist(15, .semibold))
  648                      Text(cloud ? "Polished in the cloud" : "Polished on this Mac").font(.geist(12)).foregroundStyle(Palette.muted)
  650                  HStack(spacing: 6) {
  651                      HugeIcon(cloud ? "hi-flash" : "hi-lock", size: 13)
  652                      Text(status).lineLimit(1)
  654                  .font(.geist(12, .medium))
  655                  .foregroundStyle(Palette.muted)
  657              .padding(6)
  660          .buttonStyle(.pointer)
  687                  withAnimation(.snappy(duration: 0.25)) { developerMode = false }
  734                      withAnimation(.snappy(duration: 0.25)) { developerMode = true }
  743      private var developer: some View {
  744          VStack(alignment: .leading, spacing: 20) {
  746              Text("Whisper uses the Groq key. Keys stay in this Mac's Keychain and never ship with the app.")
  747                  .font(.geist(12))
  748                  .foregroundStyle(Palette.muted)
  749                  .padding(.leading, 4)
  750                  .padding(.top, -12)
  755                      Button("Play") { state.previewCelebrations() }
  756                          .buttonStyle(SecondaryButton())
  759                      Button("Start") { setupDone = false }
  760                          .buttonStyle(SecondaryButton())
  768                      Button("Hide") {
  769                          withAnimation(.snappy(duration: 0.25)) {
  774                      .buttonStyle(SecondaryButton())
  782      private var account: some View {
  783          VStack(alignment: .leading, spacing: 20) {
  786                  .task { await accountState.refresh() }
  790                      .contentShape(Rectangle())
  791                      .onTapGesture(perform: tapVersion)
  793                      Button("Write") {
  798                      .buttonStyle(SecondaryButton())
  806                          Button(action: askToDeleteAccount) {
  807                              HStack(spacing: 6) {
  808                                  if deletingAccount { Spinner() }
  809                                  Text("Delete")
  812                          .buttonStyle(SecondaryButton())
  819              HStack(spacing: 16) {
  820                  Image("Wordmark").resizable().scaledToFit().frame(height: 22)
  821                  Rectangle().fill(Palette.line).frame(width: 1, height: 36)
  822                  VStack(alignment: .leading, spacing: 3) {
  823                      Text("Designed and built by Yves Kwameh").font(.geist(13, .semibold))
  824                      Text("Builder of Sayd").font(.geist(12)).foregroundStyle(Palette.muted)
  826                  Spacer()
  827                  Button {
  830                      HStack(spacing: 6) {
  831                          Text("yveskwameh.com")
  832                          HugeIcon("hi-arrow", size: 13).rotationEffect(.degrees(-45))
  835                  .buttonStyle(SecondaryButton())
  836                  .tip("Opens Yves's website")
  838              .padding(18)
  839              .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  840              .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))

#### AppInfo (SettingsScreen.swift:848)

#### AppNames (SettingsScreen.swift:858)

#### SettingsGroup (SettingsScreen.swift:872)
  876      var body: some View {
  877          VStack(alignment: .leading, spacing: 8) {
  878              if let title { SectionLabel(text: title).padding(.leading, 4) }
  879              VStack(spacing: 0) { content }
  880                  .frame(maxWidth: .infinity, alignment: .leading)
  881                  .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  882                  .clipShape(RoundedRectangle(cornerRadius: 16))
  883                  .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))

#### SettingRow (SettingsScreen.swift:889)
  896      var body: some View {
  897          VStack(spacing: 0) {
  898              HStack(spacing: 12) {
  900                      HugeIcon(icon, size: 16)
  901                          .foregroundStyle(Palette.ink)
  902                          .frame(width: 32, height: 32)
  903                          .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
  905                  VStack(alignment: .leading, spacing: 2) {
  906                      Text(title).font(.geist(13, .semibold))
  908                          Text(sub)
  909                              .font(.geist(12))
  910                              .foregroundStyle(Palette.muted)
  911                              .fixedSize(horizontal: false, vertical: true)
  914                  Spacer(minLength: 12)
  917              .padding(.horizontal, 16)
  918              .padding(.vertical, 12)
  919              if divider { Divider().overlay(Palette.line).padding(.leading, 16) }

#### SwitchToggle (SettingsScreen.swift:924)
  926      var body: some View {
  927          SaydSwitch(isOn: $isOn)

#### KeyCap (SettingsScreen.swift:931)
  933      var body: some View {
  934          Text(text)
  935              .font(.geist(12, .semibold))
  936              .padding(.horizontal, 7)
  937              .frame(minWidth: 26, minHeight: 26)
  938              .background(RoundedRectangle(cornerRadius: 7).fill(Palette.bg))
  939              .overlay(RoundedRectangle(cornerRadius: 7).strokeBorder(Palette.line))

#### StatusTag (SettingsScreen.swift:943)
  945      var body: some View {
  946          HStack(spacing: 5) {
  947              HugeIcon("hi-check", size: 13)
  948              Text(text).font(.geist(12, .semibold))
  950          .foregroundStyle(Palette.accentText)
  951          .padding(.horizontal, 9)
  952          .frame(height: 26)
  953          .background(Capsule().fill(Palette.accentSoft))

#### Radio (SettingsScreen.swift:957)
  959      var body: some View {
  960          ZStack {
  961              Circle().strokeBorder(on ? Palette.accent : Palette.line, lineWidth: 2)
  962              if on { Circle().fill(Palette.accent).frame(width: 8, height: 8) }
  964          .frame(width: 18, height: 18)

#### View (SettingsScreen.swift:968)
  970      func choiceCard(on: Bool) -> some View {
  972              .padding(10)
  973              .frame(maxWidth: .infinity, alignment: .leading)
  974              .background(RoundedRectangle(cornerRadius: 14).fill(on ? Palette.accentSoft.opacity(0.45) : Palette.surface))
  975              .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(on ? Palette.accent : Palette.line, lineWidth: on ? 2 : 1))
  976              .contentShape(Rectangle())

#### CloudSettings (SettingsScreen.swift:983)
  988      var body: some View {
  991                  SaydDropdown(
 1000                  HStack(spacing: 8) {
 1001                      TextField("", text: $modelInput, prompt: Text(cloud.provider.defaultModel))
 1003                          .frame(width: 210)
 1004                      Button("Save") { cloud.setModel(modelInput, for: cloud.provider) }
 1005                          .buttonStyle(SecondaryButton())
 1011                      Button("Remove key") { cloud.removeKey(for: cloud.provider) }
 1012                          .buttonStyle(SecondaryButton())
 1014                      HStack(spacing: 8) {
 1015                          SecureField("Paste your key", text: $keyInput)
 1017                              .frame(width: 190)
 1018                          Button("Save") {
 1022                          .buttonStyle(SecondaryButton())
 1025                              .font(.geist(12, .semibold))
 1032                  Button("Test") { Task { await cloud.test() } }
 1033                      .buttonStyle(SecondaryButton())
 1037          .onAppear { modelInput = cloud.model(for: cloud.provider) }

#### QwenSizePicker (SettingsScreen.swift:1046)
 1048      var body: some View {
 1049          SaydDropdown(

#### QwenStatusRow (SettingsScreen.swift:1060)
 1064      var body: some View {
 1068                  ProgressView(value: fraction).tint(Palette.accent).frame(width: 140)
 1070                  ProgressView().controlSize(.small)
 1074                  Button("Try again") { state.downloadQwen() }.buttonStyle(SecondaryButton())
 1076                  Button(qwen.isDownloaded ? "Load now" : "Download") { state.downloadQwen() }
 1077                      .buttonStyle(PrimaryButton())

#### OutputKindRow (SettingsScreen.swift:1097)
 1102      var body: some View {
 1107                  Segmented(options: [(value: OutputDevice.Kind.speakers, label: "Speakers", icon: String?.none),
 1113                      .fixedSize()
 1116          .onAppear(perform: refresh)

## StyleTuning.swift

#### StyleTuning (StyleTuning.swift:5)

#### StyleEditor (StyleTuning.swift:79)
   88      var body: some View {
   89          VStack(alignment: .leading, spacing: 20) {
   91                  VStack(alignment: .leading, spacing: 10) {
   92                      Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) },
   94                          .fixedSize()
   95                      Text(editing == .instant
   98                          .font(.geist(12))
   99                          .foregroundStyle(Palette.muted)
  101                  .padding(16)
  102                  .frame(maxWidth: .infinity, alignment: .leading)
  120                  .transition(.opacity.combined(with: .offset(y: 8)))
  126          .animation(.spring(duration: 0.35, bounce: 0.2), value: editing)
  137      private var tuner: some View {
  140                  Segmented(options: StyleTuning.Tone.allCases.map { (value: $0, label: $0.title, icon: String?.none) }, selection: $tuning.tone)
  141                      .fixedSize()
  144                  Segmented(options: StyleTuning.Length.allCases.map { (value: $0, label: $0.title, icon: String?.none) }, selection: $tuning.length)
  145                      .fixedSize()
  154                  TextField("", text: $tuning.signOff, prompt: Text("Best, Yves"))
  156                      .frame(width: 200)
  158              VStack(alignment: .leading, spacing: 8) {
  159                  HStack(spacing: 12) {
  160                      HugeIcon("hi-brush", size: 16)
  161                          .frame(width: 32, height: 32)
  162                          .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
  163                      VStack(alignment: .leading, spacing: 2) {
  164                          Text("Your own instructions").font(.geist(13, .semibold))
  165                          Text("Anything else, in your words. For example: use British spelling, never say \"just\".")
  166                              .font(.geist(12))
  167                              .foregroundStyle(Palette.muted)
  170                  TextField("", text: $tuning.extra, prompt: Text("Write the way you would brief a colleague"), axis: .vertical)
  171                      .lineLimit(3...6)
  173                      .font(.geist(13))
  174                      .padding(12)
  175                      .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
  176                      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  177                  HStack {
  178                      Spacer()
  179                      Button("Reset \(editing.shortTitle)") {
  180                          withAnimation(.spring(duration: 0.3)) { tuning = StyleTuning.standard(for: editing) }
  183                      .buttonStyle(SecondaryButton())
  187              .padding(16)
  191      private var tryIt: some View {
  193              VStack(alignment: .leading, spacing: 12) {
  194                  Text("Type or paste something the way you'd say it, then see what \(editing.title) writes with your settings.")
  195                      .font(.geist(12))
  196                      .foregroundStyle(Palette.muted)
  197                  TextField("", text: $sample, axis: .vertical)
  198                      .lineLimit(2...5)
  200                      .font(.geist(13))
  201                      .padding(12)
  202                      .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
  203                      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  204                  HStack {
  205                      Button {
  208                          HStack(spacing: 7) {
  209                              if trying { ProgressView().controlSize(.small).tint(Palette.onAccent) } else { HugeIcon("hi-sparkles", size: 15) }
  210                              Text(trying ? "Writing…" : "Try it")
  213                      .buttonStyle(PrimaryButton())
  215                      Spacer()
  217                          Text("Set up an AI model in AI and privacy first.").font(.geist(12)).foregroundStyle(Palette.warnText)
  221                      VStack(alignment: .leading, spacing: 6) {
  222                          SectionLabel(text: "\(editing.title) writes")
  223                          Text(result)
  224                              .font(.geist(15))
  225                              .lineSpacing(4)
  227                              .frame(maxWidth: .infinity, alignment: .leading)
  228                              .padding(14)
  229                              .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft.opacity(0.5)))
  231                      .transition(.opacity.combined(with: .offset(y: 8)))
  233                      Text("That didn't work. Check your AI model in AI and privacy, then try again.")
  234                          .font(.geist(12))
  235                          .foregroundStyle(Palette.warnText)
  238              .padding(16)
  239              .frame(maxWidth: .infinity, alignment: .leading)
  241          .animation(.spring(duration: 0.35, bounce: 0.2), value: result)

## AccountViews.swift (PlanAccountPane,AccountTestMode,TestEmailsRow,ProStyleNote,GuaranteeLine)

#### PlanAccountPane (AccountViews.swift:599)
  611      var body: some View {
  612          VStack(alignment: .leading, spacing: 14) {
  625      private func card<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
  627              .padding(18)
  628              .frame(maxWidth: .infinity, alignment: .leading)
  629              .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  630              .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
  633      private var yourPlanTag: some View {
  634          Text("Your plan")
  635              .font(.geist(11, .semibold))
  636              .foregroundStyle(Palette.muted)
  637              .padding(.horizontal, 8)
  638              .frame(height: 22)
  639              .overlay(Capsule().strokeBorder(Palette.line))
  644      private var accountCard: some View {
  645          HStack(spacing: 14) {
  647                  Avatar(initials: user.initials)
  651                      VStack(alignment: .leading, spacing: 2) {
  652                          HStack(spacing: 8) {
  653                              Text(user.name).font(.geist(14, .semibold))
  654                              Button("Edit") {
  660                              .buttonStyle(.pointer)
  661                              .font(.geist(12, .semibold))
  662                              .foregroundStyle(Palette.accentText)
  664                          Text(user.signedInLine).font(.geist(12)).foregroundStyle(Palette.muted)
  667                  Spacer()
  669                  Button {
  678                      HStack(spacing: 6) {
  679                          HugeIcon("hi-logout", size: 14)
  680                          Text("Sign out")
  683                  .buttonStyle(SecondaryButton())
  686                  Avatar(initials: "?")
  687                  Text("Not signed in").font(.geist(14, .semibold))
  688                  Spacer()
  691          .padding(.horizontal, 16)
  692          .padding(.vertical, 14)
  693          .frame(maxWidth: .infinity, alignment: .leading)
  694          .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  695          .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
  713      private var nameEditor: some View {
  714          VStack(alignment: .leading, spacing: 6) {
  715              HStack(spacing: 8) {
  716                  TextField("", text: $draftName, prompt: Text(verbatim: "Full name").foregroundColor(Palette.muted))
  718                      .font(.geist(14, .semibold))
  723                      .padding(.horizontal, 10)
  724                      .frame(height: 34)
  725                      .background(RoundedRectangle(cornerRadius: 9).fill(Palette.surface))
  726                      .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Palette.accent, lineWidth: 2))
  727                      .frame(maxWidth: 260)
  728                  Button(action: saveDraftName) {
  729                      HStack(spacing: 6) {
  730                          if savingName { Spinner() }
  731                          Text("Save")
  734                  .buttonStyle(SecondaryButton())
  736                  Button("Cancel") { editingName = false }
  737                      .buttonStyle(.pointer)
  738                      .font(.geist(12.5, .semibold))
  739                      .foregroundStyle(Palette.muted)
  742                  Text(nameError).font(.geist(12)).foregroundStyle(Palette.warnText)
  764      private var freePlanCard: some View {
  766              VStack(alignment: .leading, spacing: 0) {
  767                  HStack(spacing: 8) {
  768                      Text("Sayd Free").font(.serif(24))
  771                  Text("Resets every Monday").font(.geist(12)).foregroundStyle(Palette.muted).padding(.top, 4)
  773                  VStack(alignment: .leading, spacing: 10) {
  774                      HStack {
  775                          Text(meterLine).font(.geist(13))
  776                          Spacer()
  777                          Text(account.limitReached ? "Back on Monday" : "\(account.cloudLeft.grouped) left")
  778                              .font(.geist(13))
  779                              .foregroundStyle(Palette.muted)
  783                      HStack(spacing: 8) {
  784                          HugeIcon("hi-laptop", size: 15)
  785                          Text(account.limitReached
  788                              .font(.geist(12.5))
  789                              .fixedSize(horizontal: false, vertical: true)
  791                      .foregroundStyle(Palette.muted)
  792                      .padding(.top, 2)
  794                  .padding(14)
  795                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
  796                  .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
  797                  .padding(.top, 16)
  798                  .padding(.bottom, 14)
  811      private var upgradeCard: some View {
  813              VStack(alignment: .leading, spacing: 0) {
  814                  HStack(spacing: 8) {
  815                      Text("Sayd").font(.serif(24))
  816                      ProBadge(large: true)
  817                      Spacer()
  820                  HStack(alignment: .firstTextBaseline, spacing: 6) {
  821                      Text(billing == .monthly ? Pricing.monthlyPrice : Pricing.yearlyPrice).font(.serif(40))
  822                          .contentTransition(.numericText())
  823                      Text(billing == .monthly ? "a month" : "a year, which is \(Pricing.yearlyPerMonth) a month")
  824                          .font(.geist(13))
  825                          .foregroundStyle(Palette.muted)
  827                  .animation(.snappy(duration: 0.25), value: billing)
  828                  .padding(.vertical, 14)
  830                  Button {
  833                      HStack(spacing: 8) {
  834                          if paying == .monthly || paying == .yearly { Spinner(color: Palette.onAccent) }
  835                          Text("Upgrade to Pro")
  838                  .buttonStyle(BigButton(kind: .green))
  840                  GuaranteeLine()
  841                      .frame(maxWidth: .infinity)
  842                      .padding(.top, 12)
  843                  Text("Checkout opens in your browser. Our payment partner handles the payment securely.")
  844                      .font(.geist(11.5))
  845                      .foregroundStyle(Palette.muted)
  846                      .frame(maxWidth: .infinity)
  847                      .padding(.top, 6)
  852      private var billingSwitch: some View {
  853          HStack(spacing: 0) {
  857          .padding(3)
  858          .background(Capsule().fill(Palette.sunken))
  863      private func billingOption(_ value: Account.Billing, _ label: String, note: String?) -> some View {
  865          return Button {
  866              withAnimation(.snappy(duration: 0.25)) { billing = value }
  868              HStack(spacing: 4) {
  869                  Text(label).foregroundStyle(on ? Palette.ink : Palette.muted)
  870                  if let note { Text(note).foregroundStyle(Palette.accentText) }
  872              .font(.geist(12, .semibold))
  873              .padding(.horizontal, 12)
  874              .frame(height: 28)
  875              .background {
  877                      Capsule().fill(Palette.surface)
  878                          .shadow(color: .black.opacity(0.08), radius: 1, y: 1)
  879                          .matchedGeometryEffect(id: "billing", in: billingSlider)
  882              .contentShape(Capsule())
  884          .buttonStyle(.pointer)
  887      private var foundingCard: some View {
  889              HStack(spacing: 14) {
  890                  HugeIcon("hi-crown", size: 20)
  891                      .foregroundStyle(Palette.accentText)
  892                      .frame(width: 40, height: 40)
  893                      .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft))
  894                  VStack(alignment: .leading, spacing: 3) {
  895                      Text("Founding member").font(.geist(13, .semibold))
  896                      Text("Pro for life for a one-time \(Pricing.foundingPrice). Only the first \(Pricing.foundingPlaces) people.")
  897                          .font(.geist(12.5))
  898                          .foregroundStyle(Palette.muted)
  899                          .fixedSize(horizontal: false, vertical: true)
  900                      GuaranteeLine().padding(.top, 3)
  902                  Spacer(minLength: 12)
  903                  Button {
  906                      HStack(spacing: 6) {
  907                          if paying == .founder { Spinner() }
  908                          Text("Become a founder")
  911                  .buttonStyle(SecondaryButton())
  919      private var proPlanCard: some View {
  921              VStack(alignment: .leading, spacing: 0) {
  922                  HStack(spacing: 8) {
  923                      Text("Sayd").font(.serif(24))
  924                      ProBadge(large: true)
  926                      Spacer()
  928                          Button {
  934                              Text("Manage billing")
  936                          .buttonStyle(SecondaryButton())
  939                  Text(proSubline).font(.geist(12)).foregroundStyle(Palette.muted).padding(.top, 4)
  945                  VStack(alignment: .leading, spacing: 10) {
  946                      HStack {
  947                          Text({
  952                          Spacer()
  953                          Text("Unlimited").font(.geist(13)).foregroundStyle(Palette.muted)
  957                  .padding(14)
  958                  .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
  959                  .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
  960                  .padding(.top, 16)
  961                  .padding(.bottom, 14)
  979      private func endingNotice(_ ends: Date) -> some View {
  980          HStack(alignment: .center, spacing: 12) {
  981              VStack(alignment: .leading, spacing: 2) {
  982                  Text("Pro ends on \(ends.longDate)").font(.geist(13, .semibold))
  983                  Text("You keep everything in Pro until then. After that, Sayd switches to Free.")
  984                      .font(.geist(12.5))
  985                      .foregroundStyle(Palette.muted)
  986                      .fixedSize(horizontal: false, vertical: true)
  988              Spacer(minLength: 12)
  989              Button {
 1002                  HStack(spacing: 6) {
 1003                      if resuming { Spinner() }
 1004                      Text("Keep Pro")
 1007              .buttonStyle(SecondaryButton())
 1010          .padding(14)
 1011          .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft.opacity(0.55)))
 1012          .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
 1013          .padding(.top, 14)
 1016      private var thanksCard: some View {
 1018              HStack(spacing: 14) {
 1019                  HugeIcon("hi-sparkles", size: 20)
 1020                      .foregroundStyle(Palette.accentText)
 1021                      .frame(width: 40, height: 40)
 1022                      .background(RoundedRectangle(cornerRadius: 12).fill(Palette.accentSoft))
 1023                  VStack(alignment: .leading, spacing: 3) {
 1024                      Text("Thank you for backing Sayd").font(.geist(13, .semibold))
 1025                      Text("Pro keeps Sayd independent and helps build the Windows app.")
 1026                          .font(.geist(12.5))
 1027                          .foregroundStyle(Palette.muted)
 1029                  Spacer()

#### AccountTestMode (AccountViews.swift:1037)
 1040      var body: some View {
 1044                  Segmented(options: [(value: Account.Plan.free, label: "Free", icon: String?.none),
 1048                      .fixedSize()
 1053                  HStack(spacing: 8) {
 1054                      Button("Use up") { account.useUpWeek() }.buttonStyle(SecondaryButton())
 1055                      Button("Reset") { account.resetWeek() }.buttonStyle(SecondaryButton())

#### TestEmailsRow (AccountViews.swift:1063)
 1069      var body: some View {
 1074                  Button {
 1077                      HStack(spacing: 6) {
 1078                          if sending { Spinner() }
 1079                          Text(sending ? "Sending" : "Send")
 1082                  .buttonStyle(SecondaryButton())

#### ProStyleNote (AccountViews.swift:1233)
 1237      var body: some View {
 1238          HStack(spacing: 8) {
 1239              ProBadge()
 1240              Text("\(mode.shortTitle) is part of Pro. On Free, Sayd writes with Instant.")
 1241                  .font(.geist(12))
 1242                  .foregroundStyle(Palette.muted)
 1243                  .fixedSize(horizontal: false, vertical: true)
 1244              Spacer(minLength: 8)
 1245              Button("See Pro") { state.openSettings(.account) }
 1246                  .buttonStyle(SecondaryButton())

#### GuaranteeLine (AccountViews.swift:1252)
 1256      var body: some View {
 1257          HStack(spacing: compact ? 4 : 5) {
 1258              HugeIcon("hi-shield", size: compact ? 11 : 12)
 1259              Text(Pricing.guaranteeText)
 1260                  .lineLimit(1)
 1263          .font(.geist(compact ? 11 : 11.5))
 1264          .foregroundStyle(Palette.muted)
