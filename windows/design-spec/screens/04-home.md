# Screen 04-home

Purpose: the start screen: greeting, today's words and streak, recent dictations, tips. Content-heavy, so top-aligned.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## HomeScreen.swift

#### HomeScreen (HomeScreen.swift:4)
   11      var body: some View {
   12          VStack(spacing: 28) {
   14              HStack(alignment: .top, spacing: 12) {
   16                  VStack(spacing: 12) {
   17                      Group { if showRecap { recap } else { streakCard } }.rise(0.14)
   20                  .frame(width: 360)
   21                  .frame(maxHeight: .infinity)
   23              .fixedSize(horizontal: false, vertical: true)
   24              Spacer(minLength: 0)
   26          .frame(maxWidth: 1200)
   27          .frame(maxWidth: .infinity)
   28          .padding(.horizontal, 56)
   29          .padding(.top, 36)
   30          .padding(.bottom, 28)
   35      private var hero: some View {
   36          VStack(spacing: 16) {
   37              ZStack {
   39                      Circle().stroke(Palette.sunken, style: StrokeStyle(lineWidth: 8, lineCap: .round, dash: [2, 12]))
   41                      Ring(progress: stats.goalProgress)
   44                      .tip("Hold \(state.pushKey.short) in any app to talk")
   46              .frame(width: 168, height: 168)
   48              VStack(spacing: 6) {
   49                  Group {
   51                          Text("Day one. Say anything.")
   53                          HStack(spacing: 0) {
   54                              Text("Hold ")
   55                              Text(state.pushKey.short).foregroundStyle(Palette.accentText)
   56                              Text(" and talk")
   60                  .font(.serif(40))
   61                  .tracking(-1)
   62                  Text(state.history.isEmpty
   67                      .font(.geist(13))
   68                      .foregroundStyle(Palette.muted)
   69                      .contentTransition(.numericText())
   70                      .animation(.spring(duration: 0.5), value: stats.wordsToday)
   73              Segmented(options: WritingMode.allCases.map { (value: $0, label: $0.shortTitle, icon: Optional($0.icon)) }, selection: $state.writingMode)
   79      private var recent: some View {
   80          VStack(alignment: .leading, spacing: 4) {
   81              HStack {
   82                  Label { Text("Recent").font(.geist(13, .semibold)) } icon: { HugeIcon("hi-history", size: 16) }
   83                  Spacer()
   85                      Button { go(.history) } label: {
   86                          HStack(spacing: 4) {
   87                              Text("See all").font(.geist(12, .semibold))
   88                              HugeIcon("hi-arrow", size: 14)
   90                          .foregroundStyle(Palette.accentText)
   92                      .buttonStyle(.pointer)
   95              .padding(.horizontal, 12)
   96              .padding(.top, 8)
   97              .padding(.bottom, 4)
  102                  ForEach(state.history.prefix(7)) { entry in
  103                      HStack(spacing: 12) {
  104                          AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
  105                          Text(entry.cleaned.replacingOccurrences(of: "\n", with: " "))
  106                              .font(.geist(13))
  107                              .lineLimit(1)
  109                              .frame(maxWidth: .infinity, alignment: .leading)
  111                              HugeIcon(mode.icon, size: 15).foregroundStyle(Palette.accentText).tip(mode.title)
  113                          Text(entry.date.shortTime)
  114                              .font(.geist(12))
  115                              .foregroundStyle(Palette.muted)
  116                              .frame(width: 64, alignment: .trailing)
  117                          CopyIconButton(action: { state.copy(entry.cleaned) })
  119                      .padding(.horizontal, 12)
  120                      .padding(.vertical, 7)
  124              Spacer(minLength: 0)
  126          .padding(8)
  127          .frame(maxHeight: .infinity, alignment: .top)
  128          .padding(.bottom, 6)
  129          .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
  130          .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
  133      private var firstTries: some View {
  134          VStack(alignment: .leading, spacing: 10) {
  135              Text("Your dictations land here. Try one of these first:")
  136                  .font(.geist(13))
  137                  .foregroundStyle(Palette.muted)
  138              HStack(spacing: 10) {
  144          .padding(.horizontal, 12)
  147      private func tryCard(_ icon: String, _ title: String, _ text: String) -> some View {
  148          VStack(alignment: .leading, spacing: 8) {
  149              HugeIcon(icon, size: 16)
  150                  .foregroundStyle(Palette.accentText)
  151                  .frame(width: 30, height: 30)
  152                  .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
  153              Text(title).font(.geist(13, .semibold))
  154              Text(text).font(.geist(12)).foregroundStyle(Palette.muted).fixedSize(horizontal: false, vertical: true)
  156          .padding(14)
  157          .frame(maxWidth: .infinity, alignment: .leading)
  158          .background(RoundedRectangle(cornerRadius: 12).fill(Palette.bg))
  159          .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
  164      private var streakCard: some View {
  165          Card {
  166              VStack(alignment: .leading, spacing: 14) {
  167                  HStack {
  168                      Label { Text(stats.streak > 0 ? "\(stats.streak)-day streak" : "Start your streak").font(.geist(13, .semibold)) }
  169                          icon: { HugeIcon("hi-fire", size: 16).foregroundStyle(Palette.fire) }
  170                      Spacer()
  172                          Text("Best \(stats.bestStreak)").font(.geist(12)).foregroundStyle(Palette.muted)
  175                  HStack(spacing: 6) {
  176                      ForEach(Array(stats.week().enumerated()), id: \.offset) { i, day in
  180                          VStack(spacing: 5) {
  181                              RoundedRectangle(cornerRadius: 8)
  182                                  .fill(words > 0 ? Palette.accent : Palette.sunken)
  183                                  .frame(width: 30, height: 30)
  184                                  .overlay {
  186                                          HugeIcon("hi-check", size: 15).foregroundStyle(Palette.onAccent)
  188                                          HugeIcon("hi-fire", size: 15).foregroundStyle(Palette.fire)
  190                                          HugeIcon("hi-lock", size: 13).foregroundStyle(Palette.muted)
  193                              Text(["M", "T", "W", "T", "F", "S", "S"][i])
  194                                  .font(.geist(11, isToday ? .bold : .regular))
  195                                  .foregroundStyle(isToday ? Palette.ink : Palette.muted)
  197                          .frame(maxWidth: .infinity)
  200                  Divider().overlay(Palette.line)
  201                  HStack(spacing: 10) {
  202                      HugeIcon("hi-trophy", size: 18)
  203                          .foregroundStyle(Palette.accentText)
  204                          .frame(width: 36, height: 36)
  205                          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.accentSoft))
  206                      VStack(alignment: .leading, spacing: 5) {
  207                          Text("Hit your daily goal").font(.geist(12, .semibold))
  208                          ProgressView(value: stats.goalProgress).tint(Palette.accent)
  210                      Text("\(Int(stats.goalProgress * 100))%").font(.geist(12)).foregroundStyle(Palette.muted)
  218      private var weekCard: some View {
  221          return Card(fill: true) {
  222              VStack(alignment: .leading, spacing: 14) {
  223                  HStack {
  224                      Label { Text("This week").font(.geist(13, .semibold)) } icon: { HugeIcon("hi-chart", size: 16) }
  225                      Spacer()
  226                      Button { go(.progress) } label: {
  227                          HStack(spacing: 4) {
  228                              Text("Progress").font(.geist(12, .semibold))
  229                              HugeIcon("hi-arrow", size: 14)
  231                          .foregroundStyle(Palette.accentText)
  233                      .buttonStyle(.pointer)
  235                  HStack(spacing: 8) {
  241                      VStack(alignment: .leading, spacing: 8) {
  242                          Text("Where you talk most").font(.geist(11)).foregroundStyle(Palette.muted)
  243                          HStack(spacing: 12) {
  244                              ForEach(apps, id: \.name) { app in
  245                                  HStack(spacing: 6) {
  246                                      AppIconView(bundleID: app.bundleID, name: app.name, size: 22)
  247                                      Text("\(app.count)").font(.geist(12, .semibold))
  249                                  .tip(app.name)
  258      private func miniStat(_ value: String, _ label: String) -> some View {
  259          VStack(alignment: .leading, spacing: 2) {
  260              Text(value).font(.geist(16, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
  261              Text(label).font(.geist(11)).foregroundStyle(Palette.muted).lineLimit(1)
  263          .padding(.horizontal, 10)
  264          .padding(.vertical, 8)
  265          .frame(maxWidth: .infinity, alignment: .leading)
  266          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
  293      private var recap: some View {
  296          return VStack(alignment: .leading, spacing: 12) {
  297              HStack {
  298                  Pill(icon: "hi-calendar", text: "Your week", iconColor: .white, background: .white.opacity(0.12), foreground: .white)
  299                  Spacer()
  300                  Button { recapHiddenWeek = weekKey } label: {
  301                      HugeIcon("hi-close", size: 15).foregroundStyle(.white.opacity(0.7))
  303                  .buttonStyle(.pointer)
  304                  .tip("Hide until next Monday")
  306              VStack(alignment: .leading, spacing: 4) {
  307                  Text("You saved \(Self.duration(last.savedMinutes))").font(.serif(30)).tracking(-0.6)
  308                  Text("\(last.words.formatted()) words last week").font(.geist(12)).opacity(0.8)
  310              HStack(alignment: .bottom, spacing: 5) {
  311                  ForEach(Array(last.daily.enumerated()), id: \.offset) { _, words in
  312                      RoundedRectangle(cornerRadius: 4)
  313                          .fill(words >= state.dailyGoal ? Color(nsColor: NSColor(hex: 0x4ADE80)) : .white.opacity(0.25))
  314                          .frame(height: max(4, 60 * CGFloat(words) / CGFloat(maxDay)))
  315                          .frame(maxWidth: .infinity)
  318              .frame(height: 60, alignment: .bottom)
  319              Button { go(.progress) } label: {
  320                  HStack(spacing: 6) { Text("See your week"); HugeIcon("hi-arrow", size: 14) }
  321                      .frame(maxWidth: .infinity)
  323              .buttonStyle(PrimaryButton(color: Color(nsColor: NSColor(hex: 0x4ADE80)), text: Color(nsColor: NSColor(hex: 0x08130C))))
  325          .foregroundStyle(.white)
  326          .padding(18)
  327          .background(RoundedRectangle(cornerRadius: 16).fill(Palette.hero))

#### MicHero (HomeScreen.swift:338)
  343      var body: some View {
  344          ZStack {
  346                  Circle()
  347                      .stroke(Palette.record.opacity(0.55), lineWidth: 3)
  348                      .frame(width: 124, height: 124)
  349                      .scaleEffect(pulse ? 1.3 : 1)
  350                      .opacity(pulse ? 0 : 1)
  351                      .onAppear {
  353                          withAnimation(.easeOut(duration: 1.2).repeatForever(autoreverses: false)) { pulse = true }
  356              Circle()
  357                  .fill(listening ? Palette.record : Palette.ink)
  358                  .frame(width: 124, height: 124)
  359                  .shadow(color: .black.opacity(hovering ? 0.26 : 0.18), radius: hovering ? 20 : 15, y: hovering ? 14 : 10)
  360                  .overlay(HugeIcon("hi-mic", size: 40).foregroundStyle(Palette.bg))
  361                  .scaleEffect(hovering ? 1.04 : 1)
  363          .animation(.spring(duration: 0.35, bounce: 0.3), value: hovering)
  364          .animation(.snappy(duration: 0.25), value: listening)
  365          .onHover { hovering = $0 }
