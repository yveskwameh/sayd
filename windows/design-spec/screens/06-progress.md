# Screen 06-progress

Purpose: weekly recap on the deep green hero panel, streaks, XP and levels (gold is for celebrations), charts, and "Your week in brief" (Pro AI summary with topics and ticked to-dos).

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## ProgressScreen.swift

#### ProgressScreen (ProgressScreen.swift:4)
    9      var body: some View {
   13          SaydScroll {
   14              VStack(spacing: 14) {
   15                  HStack(alignment: .top, spacing: 14) {
   16                      Group { if firstWeek { firstWeekCard } else { recap(week) } }.hoverLift().rise(0)
   25                  HStack(alignment: .top, spacing: 14) {
   31              .padding(.horizontal, 28)
   32              .padding(.vertical, 22)
   38      private func recap(_ week: Stats.Week) -> some View {
   41          return VStack(alignment: .leading, spacing: 16) {
   42              HStack {
   43                  HStack(spacing: 4) {
   45                      Text(range).font(.geist(13, .semibold)).padding(.horizontal, 8)
   47                          .opacity(weeksAgo == 0 ? 0.4 : 1)
   50                  Spacer()
   51                  Button {
   56                      HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Share your week").font(.geist(12, .semibold)) }
   57                          .padding(.horizontal, 12)
   58                          .frame(height: 30)
   59                          .background(Capsule().fill(.white.opacity(0.14)))
   61                  .buttonStyle(.pointer)
   62                  .tip("Only your numbers are shared, never what you said")
   64              VStack(alignment: .leading, spacing: 4) {
   65                  Text(weeksAgo == 0 ? "This week, by talking instead of typing" : "That week, by talking instead of typing")
   66                      .font(.geist(13)).opacity(0.8)
   67                  Text("You saved \(HomeScreen.duration(week.savedMinutes))").font(.serif(50)).tracking(-1.5)
   69              HStack(spacing: 10) {
   76          .foregroundStyle(.white)
   77          .padding(24)
   78          .frame(maxWidth: .infinity, alignment: .leading)
   79          .background(RoundedRectangle(cornerRadius: 20).fill(Palette.hero))
   82      private func heroButton(_ icon: String, flipped: Bool = false, action: @escaping () -> Void) -> some View {
   83          Button(action: action) {
   84              HugeIcon(icon, size: 15)
   85                  .rotationEffect(.degrees(flipped ? 180 : 0))
   86                  .frame(width: 28, height: 28)
   87                  .background(RoundedRectangle(cornerRadius: 8).fill(.white.opacity(0.12)))
   88                  .contentShape(Rectangle())
   90          .buttonStyle(.pointer)
   93      private func heroStat(_ icon: String, _ value: String, _ label: String) -> some View {
   94          VStack(alignment: .leading, spacing: 3) {
   95              HStack(spacing: 6) { HugeIcon(icon, size: 15); Text(value).font(.geist(19, .semibold)) }
   96              Text(label).font(.geist(11)).opacity(0.8)
   98          .padding(.horizontal, 12)
   99          .padding(.vertical, 10)
  100          .frame(maxWidth: .infinity, alignment: .leading)
  101          .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.12)))
  104      private var firstWeekCard: some View {
  105          VStack(alignment: .leading, spacing: 14) {
  106              HugeIcon("hi-calendar", size: 22)
  107                  .frame(width: 44, height: 44)
  108                  .background(RoundedRectangle(cornerRadius: 12).fill(.white.opacity(0.12)))
  109              Text("Your first recap is on Monday").font(.serif(40)).tracking(-1)
  110              Text("Talk on three days this week to unlock your speaking coach.").font(.geist(13)).opacity(0.8)
  112          .foregroundStyle(.white)
  113          .padding(24)
  114          .frame(maxWidth: .infinity, minHeight: 220, alignment: .leading)
  115          .background(RoundedRectangle(cornerRadius: 20).fill(Palette.hero))
  120      private var level: some View {
  121          Card(padding: 20) {
  122              VStack(spacing: 12) {
  123                  ZStack {
  124                      Ring(progress: stats.levelProgress, color: Palette.gold, lineWidth: 9)
  125                      VStack(spacing: 0) {
  126                          HugeIcon("hi-crown", size: 24).foregroundStyle(Palette.gold)
  127                          Text("\(stats.level)").font(.serif(32))
  130                  .frame(width: 120, height: 120)
  131                  Text(stats.levelTitle).font(.geist(15, .semibold))
  132                  Text("\(stats.xpToNext.formatted()) XP to Level \(stats.level + 1)").font(.geist(12)).foregroundStyle(Palette.muted)
  134              .frame(maxWidth: .infinity)
  140      private func coach(_ week: Stats.Week, _ last: Stats.Week) -> some View {
  142          return Card {
  143              VStack(alignment: .leading, spacing: 14) {
  144                  HStack {
  145                      Label { Text("Speaking coach").font(.geist(14, .semibold)) } icon: {
  146                          HugeIcon("hi-speed", size: 16)
  147                              .foregroundStyle(Palette.accentText)
  148                              .frame(width: 28, height: 28)
  149                              .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
  151                      Spacer()
  152                      Text("Compared with the week before").font(.geist(12)).foregroundStyle(Palette.muted)
  154                  HStack(spacing: 10) {
  166                  HStack(spacing: 12) {
  167                      HugeIcon("hi-idea", size: 18).foregroundStyle(Palette.gold)
  169                          Text("You say \"\(top.word)\" the most. Try a short pause instead. Sayd removes it either way.").font(.geist(13))
  171                          Text("Barely any fillers this week. Keep it up.").font(.geist(13))
  173                      Spacer()
  174                      ForEach(fillers, id: \.word) { filler in
  175                          Text("\(filler.word) \(filler.count)")
  176                              .font(.geist(12, .semibold))
  177                              .padding(.horizontal, 8).padding(.vertical, 4)
  178                              .background(Capsule().fill(Palette.surface))
  179                              .overlay(Capsule().strokeBorder(Palette.line))
  182                  .padding(.horizontal, 14).padding(.vertical, 12)
  183                  .background(RoundedRectangle(cornerRadius: 14).fill(Palette.sunken))
  197          VStack(alignment: .leading, spacing: 8) {
  198              Text(label).font(.geist(12)).foregroundStyle(Palette.muted)
  199              HStack(alignment: .firstTextBaseline, spacing: 6) {
  200                  Text(value).font(.serif(32))
  201                  Text(unit).font(.geist(12)).foregroundStyle(Palette.muted)
  203              GeometryReader { geo in
  204                  ZStack(alignment: .leading) {
  205                      Capsule().fill(Palette.sunken).frame(height: 6)
  206                      Capsule().fill(Palette.accentSoft)
  207                          .frame(width: geo.size.width * (zone.upperBound - zone.lowerBound), height: 6)
  208                          .offset(x: geo.size.width * zone.lowerBound)
  209                      Circle().fill(Palette.accent).frame(width: 12, height: 12)
  210                          .overlay(Circle().strokeBorder(Palette.surface, lineWidth: 2))
  211                          .offset(x: geo.size.width * position - 6)
  214              .frame(height: 12)
  215              HStack(spacing: 5) {
  216                  HugeIcon(delta.1, size: 14)
  217                  Text(delta.0).font(.geist(12, .semibold))
  219              .foregroundStyle(delta.2 ? Palette.accentText : Palette.warnText)
  221          .padding(14)
  222          .frame(maxWidth: .infinity, alignment: .leading)
  223          .background(RoundedRectangle(cornerRadius: 14).fill(Palette.bg))
  224          .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
  229      private func wordsADay(_ week: Stats.Week) -> some View {
  231          return Card {
  232              VStack(alignment: .leading, spacing: 12) {
  233                  HStack {
  234                      Label { Text("Words a day").font(.geist(14, .semibold)) } icon: { HugeIcon("hi-chart", size: 16) }
  235                      Spacer()
  236                      Text("Goal \(state.dailyGoal.formatted())").font(.geist(12)).foregroundStyle(Palette.muted)
  238                  GeometryReader { geo in
  240                      ZStack(alignment: .bottomLeading) {
  241                          Rectangle()
  242                              .fill(Palette.line)
  243                              .frame(height: 2)
  244                              .offset(y: -22 - chart * CGFloat(state.dailyGoal) / CGFloat(top))
  245                          HStack(alignment: .bottom, spacing: 8) {
  246                              ForEach(Array(week.daily.enumerated()), id: \.offset) { i, words in
  247                                  VStack(spacing: 6) {
  248                                      RoundedRectangle(cornerRadius: 6)
  249                                          .fill(words >= state.dailyGoal ? Palette.accent : (words > 0 ? Palette.accentSoft : Palette.sunken))
  250                                          .frame(height: max(3, chart * CGFloat(words) / CGFloat(top)))
  251                                          .tip("\(words.formatted()) words")
  252                                      Text(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i])
  253                                          .font(.geist(11)).foregroundStyle(Palette.muted).frame(height: 16)
  255                                  .frame(maxWidth: .infinity)
  260                  .frame(height: 190)
  267      private var badges: some View {
  268          HStack(spacing: 10) {
  269              Text("Badges").font(.geist(12, .semibold)).foregroundStyle(Palette.muted).frame(width: 60, alignment: .leading)
  270              ForEach(stats.badges) { badge in
  271                  HStack(spacing: 8) {
  272                      HugeIcon(badge.icon, size: 15)
  273                          .foregroundStyle(badge.earned ? Palette.accentText : Palette.muted)
  274                          .frame(width: 26, height: 26)
  275                          .background(Circle().fill(badge.earned ? Palette.accentSoft : Palette.sunken))
  276                      Text(badge.title).font(.geist(12, .semibold))
  278                  .padding(.leading, 7).padding(.trailing, 12).padding(.vertical, 7)
  279                  .background(Capsule().fill(badge.earned ? Palette.surface : .clear))
  280                  .overlay(Capsule().strokeBorder(Palette.line))
  281                  .opacity(badge.earned ? 1 : 0.55)
  283              Spacer()

## Summaries.swift

#### WeekSummary (Summaries.swift:13)

#### Summaries (Summaries.swift:24)

#### WeekSummaryCard (Summaries.swift:181)
  195      var body: some View {
  196          Card(padding: 20) {
  197              VStack(alignment: .leading, spacing: 14) {
  214              .animation(.spring(duration: 0.4, bounce: 0.15), value: summary)
  215              .animation(.spring(duration: 0.4, bounce: 0.15), value: working)
  217          .onAppear(perform: reload)
  227      private var header: some View {
  228          HStack(spacing: 10) {
  229              HugeIcon("hi-note", size: 16)
  230                  .foregroundStyle(Palette.accentText)
  231                  .frame(width: 28, height: 28)
  232                  .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
  233              Text(isThisWeek ? "Your week in brief" : "That week in brief").font(.geist(14, .semibold))
  234              ProBadge()
  235              Spacer()
  238                      Text("\(entries.count - summary.dictations) new since")
  239                          .font(.geist(12))
  240                          .foregroundStyle(Palette.muted)
  242                  Button { copy(summary) } label: {
  243                      HStack(spacing: 6) { HugeIcon("hi-copy", size: 14); Text("Copy") }
  245                  .buttonStyle(SecondaryButton())
  246                  Button { make() } label: {
  247                      HStack(spacing: 6) { HugeIcon("hi-refresh", size: 14); Text("Refresh") }
  249                  .buttonStyle(SecondaryButton())
  250                  .tip("Write it again with your latest dictations")
  255      private var locked: some View {
  256          HStack(spacing: 14) {
  257              Text("Pro reads your week and sums it up: what it was about, the main topics, and the things you said you'd do.")
  258                  .font(.geist(13))
  259                  .foregroundStyle(Palette.muted)
  260                  .fixedSize(horizontal: false, vertical: true)
  261              Spacer(minLength: 12)
  262              Button("See Pro") { state.openSettings(.account) }
  263                  .buttonStyle(SecondaryButton())
  267      private var start: some View {
  268          HStack(spacing: 14) {
  269              Text("\(entries.count) dictations \(isThisWeek ? "so far this week" : "that week"). Sayd reads them and writes a short summary with your to-dos.")
  270                  .font(.geist(13))
  271                  .foregroundStyle(Palette.muted)
  272                  .fixedSize(horizontal: false, vertical: true)
  273              Spacer(minLength: 12)
  274              Button { make() } label: {
  275                  HStack(spacing: 6) { HugeIcon("hi-sparkles", size: 14); Text(isThisWeek ? "Sum up my week" : "Sum up that week") }
  277              .buttonStyle(PrimaryButton())
  282      private var loading: some View {
  283          HStack(spacing: 10) {
  284              Spinner(color: Palette.accentText)
  285              Text("Reading \(entries.count) dictations").font(.geist(13)).foregroundStyle(Palette.muted)
  287          .frame(height: 36)
  290      private func failed(_ message: String) -> some View {
  291          HStack(spacing: 10) {
  292              HugeIcon("hi-info", size: 15).foregroundStyle(Palette.warnText)
  293              Text(message).font(.geist(13)).foregroundStyle(Palette.muted)
  294              Spacer()
  295              Button("Try again") { make() }.buttonStyle(SecondaryButton())
  299      private func note(_ text: String) -> some View {
  300          Text(text).font(.geist(13)).foregroundStyle(Palette.muted)
  303      private func result(_ s: WeekSummary) -> some View {
  304          VStack(alignment: .leading, spacing: 14) {
  305              Text(s.summary)
  306                  .font(.geist(15))
  307                  .lineSpacing(4)
  309                  .fixedSize(horizontal: false, vertical: true)
  311                  HStack(spacing: 6) {
  312                      ForEach(s.topics, id: \.self) { topic in
  313                          Text(topic)
  314                              .font(.geist(12, .semibold))
  315                              .lineLimit(1)
  316                              .padding(.horizontal, 10)
  317                              .frame(height: 26)
  318                              .background(Capsule().fill(Palette.sunken))
  323                  VStack(alignment: .leading, spacing: 2) {
  324                      SectionLabel(text: "You said you'd").padding(.bottom, 4)
  325                      ForEach(Array(s.todos.enumerated()), id: \.offset) { index, todo in
  330              Text(s.madeInCloud ? "Written by your cloud model. Only the text was sent, and nothing was kept."
  332                  .font(.geist(11.5))
  333                  .foregroundStyle(Palette.muted)
  337      private func todoRow(_ index: Int, _ text: String, done: Bool) -> some View {
  338          Button {
  341              withAnimation(.snappy(duration: 0.2)) { summary = current }
  344              HStack(alignment: .top, spacing: 10) {
  345                  ZStack {
  346                      RoundedRectangle(cornerRadius: 6)
  347                          .strokeBorder(done ? Palette.accent : Palette.line, lineWidth: 1.5)
  348                          .background(RoundedRectangle(cornerRadius: 6).fill(done ? Palette.accent : .clear))
  349                      if done { HugeIcon("hi-check", size: 11).foregroundStyle(Palette.onAccent) }
  351                  .frame(width: 18, height: 18)
  352                  .padding(.top, 1)
  353                  Text(text)
  354                      .font(.geist(13))
  355                      .strikethrough(done)
  356                      .foregroundStyle(done ? Palette.muted : Palette.ink)
  357                      .multilineTextAlignment(.leading)
  358                      .fixedSize(horizontal: false, vertical: true)
  359                  Spacer(minLength: 0)
  361              .padding(.vertical, 5)
  362              .contentShape(Rectangle())
  364          .buttonStyle(.pointer)

#### NoteSummaryView (Summaries.swift:398)
  409      var body: some View {
  410          Group {
  412                  VStack(alignment: .leading, spacing: 8) {
  413                      HStack(spacing: 6) {
  414                          HugeIcon("hi-sparkles", size: 13).foregroundStyle(Palette.accentText)
  415                          Text("In short").font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
  417                      ForEach(bullets, id: \.self) { bullet in
  418                          HStack(alignment: .top, spacing: 8) {
  419                              Circle().fill(Palette.accent).frame(width: 5, height: 5).padding(.top, 7)
  420                              Text(bullet)
  421                                  .font(.geist(13))
  423                                  .fixedSize(horizontal: false, vertical: true)
  427                  .padding(14)
  428                  .frame(maxWidth: .infinity, alignment: .leading)
  429                  .background(RoundedRectangle(cornerRadius: 14).fill(Palette.accentSoft.opacity(0.5)))
  430                  .transition(.opacity.combined(with: .offset(y: 6)))
  432                  HStack(spacing: 10) {
  433                      Button {
  436                          HStack(spacing: 7) {
  437                              if working { Spinner(size: 14, color: Palette.accentText) } else { HugeIcon("hi-sparkles", size: 15) }
  438                              Text(working ? "Summarizing" : "Summarize")
  441                      .buttonStyle(SecondaryButton())
  443                      if !Account.shared.isPro { ProBadge() }
  445                          Text("Couldn't summarize this time.").font(.geist(12)).foregroundStyle(Palette.warnText)
  447                      Spacer()
  451          .animation(.spring(duration: 0.35, bounce: 0.15), value: bullets)
  452          .onAppear { bullets = Summaries.note(entry.id) }
