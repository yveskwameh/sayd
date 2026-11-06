# Screen 05-history

Purpose: every past dictation, searchable, with copy, the before and after (DiffText), and Summarize (Pro, 60 words or more) giving one to three bullets.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## HistoryScreen.swift

#### HistoryScreen (HistoryScreen.swift:4)
   36      var body: some View {
   37          HStack(spacing: 0) {
   39              Divider().overlay(Palette.line)
   46      private var list: some View {
   49          return VStack(alignment: .leading, spacing: 18) {
   50              HStack(alignment: .lastTextBaseline) {
   51                  Text("History").font(.serif(34)).tracking(-0.8)
   52                  Spacer()
   53                  Pill(icon: "hi-wave", text: "\(week.words.formatted()) words this week", iconColor: Palette.accentText,
   55                  Pill(icon: "hi-flash", text: "\(HomeScreen.duration(week.savedMinutes)) saved", iconColor: Palette.gold)
   58              HStack(spacing: 8) {
   59                  HStack(spacing: 8) {
   60                      HugeIcon("hi-search", size: 16).foregroundStyle(Palette.muted)
   61                      TextField("Search what you said", text: $query)
   63                          .font(.geist(13))
   65                          Button { query = "" } label: { HugeIcon("hi-close", size: 14).foregroundStyle(Palette.muted) }
   66                              .buttonStyle(.pointer)
   69                  .padding(.horizontal, 12)
   70                  .frame(height: 36)
   71                  .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
   72                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
   74                  HStack(spacing: 4) {
   75                      filterButton(nil, label: "All") { HugeIcon("hi-history", size: 15) }
   76                      ForEach(topApps, id: \.name) { app in
   77                          filterButton(app.name, label: "") { AppIconView(bundleID: app.bundleID, name: app.name, size: 18) }
   80                  .padding(3)
   81                  .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))
   87                  SaydScroll {
   88                      LazyVStack(alignment: .leading, spacing: 2) {
   89                          ForEach(groups, id: \.label) { group in
   90                              SectionLabel(text: group.label).padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
   91                              ForEach(Array(group.entries.enumerated()), id: \.element.id) { index, entry in
   96                      .padding(.bottom, 20)
  100          .padding(.top, 28)
  101          .padding(.horizontal, 32)
  104      private func filterButton<Icon: View>(_ app: String?, label: String, @ViewBuilder icon: () -> Icon) -> some View {
  106          return Button { appFilter = app } label: {
  107              HStack(spacing: 6) {
  109                  if !label.isEmpty { Text(label).font(.geist(12, .semibold)) }
  111              .foregroundStyle(on ? Palette.ink : Palette.muted)
  112              .padding(.horizontal, 9)
  113              .frame(height: 30)
  114              .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.surface : .clear))
  115              .contentShape(Rectangle())
  117          .buttonStyle(.pointer)
  118          .tip(app ?? "All apps")
  138      private func row(_ entry: HistoryEntry) -> some View {
  140          return Button { selectedID = entry.id; showRaw = false } label: {
  141              HStack(spacing: 12) {
  142                  AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
  143                  Text(entry.cleaned.replacingOccurrences(of: "\n", with: " "))
  144                      .font(.geist(13))
  145                      .lineLimit(1)
  146                      .frame(maxWidth: .infinity, alignment: .leading)
  148                      HugeIcon(mode.icon, size: 15).foregroundStyle(Palette.accentText).tip(mode.title)
  150                  Text(entry.date.shortTime)
  151                      .font(.geist(12))
  152                      .foregroundStyle(Palette.muted)
  153                      .frame(width: 64, alignment: .trailing)
  155              .padding(10)
  157              .background(RoundedRectangle(cornerRadius: 12).fill(on ? Palette.surface : .clear))
  158              .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? Palette.accent : .clear))
  159              .contentShape(Rectangle())
  161          .buttonStyle(.pointer)
  164      private var empty: some View {
  165          VStack(spacing: 14) {
  166              HugeIcon(query.isEmpty ? "hi-history" : "hi-search", size: 40)
  167                  .foregroundStyle(Palette.accentText)
  168                  .frame(width: 96, height: 96)
  169                  .background(Circle().fill(Palette.accentSoft))
  170              Text(query.isEmpty ? "Nothing said yet" : "No match for that").font(.serif(30))
  171              Text(query.isEmpty
  174                  .font(.geist(13))
  175                  .foregroundStyle(Palette.muted)
  176                  .multilineTextAlignment(.center)
  177                  .frame(maxWidth: 380)
  179                  Button("Clear search") { query = ""; appFilter = nil }.buttonStyle(PrimaryButton(color: Palette.ink, text: Palette.bg))
  182          .frame(maxWidth: .infinity, maxHeight: .infinity)
  183          .background(RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
  184          .padding(.bottom, 24)
  190      private var detail: some View {
  192              VStack(alignment: .leading, spacing: 16) {
  193                  HStack(spacing: 10) {
  194                      AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 34)
  195                      VStack(alignment: .leading, spacing: 2) {
  196                          Text(entry.appName ?? "Unknown app").font(.geist(14, .semibold))
  197                          Text(when(entry)).font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(1)
  199                      Spacer()
  201                          Pill(icon: mode.icon, text: mode.shortTitle, iconColor: Palette.accentText,
  206                  Segmented(options: [(value: false, label: "Sayd", icon: Optional("hi-sparkles")),
  209                      .fixedSize()
  211                  SaydScroll {
  212                      Group {
  214                              DiffText(raw: entry.raw, cleaned: entry.cleaned)
  216                              Text(entry.cleaned)
  219                      .font(.geist(15))
  220                      .lineSpacing(5)
  222                      .frame(maxWidth: .infinity, alignment: .leading)
  223                      .padding(18)
  225                  .background(RoundedRectangle(cornerRadius: 14).fill(Palette.bg))
  226                  .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
  232                  HStack(spacing: 8) {
  238                  HStack(spacing: 8) {
  239                      Button { copied("clean", entry.cleaned) } label: {
  240                          HStack(spacing: 7) {
  241                              HugeIcon(justCopied == "clean" ? "hi-check" : "hi-copy", size: 16)
  242                                  .scaleEffect(justCopied == "clean" ? 1.2 : 1)
  243                              Text(justCopied == "clean" ? "Copied" : "Copy")
  244                                  .contentTransition(.interpolate)
  246                          .frame(maxWidth: .infinity)
  248                      .buttonStyle(PrimaryButton())
  249                      Button { copied("raw", entry.raw) } label: {
  250                          HStack(spacing: 7) {
  251                              HugeIcon(justCopied == "raw" ? "hi-check" : "hi-mic", size: 16)
  252                                  .scaleEffect(justCopied == "raw" ? 1.2 : 1)
  253                              Text(justCopied == "raw" ? "Copied" : "Copy original")
  256                      .buttonStyle(SecondaryButton())
  257                      Button { askDelete(entry) } label: {
  258                          HugeIcon("hi-trash", size: 16).foregroundStyle(Palette.warnText)
  260                      .buttonStyle(SecondaryButton())
  261                      .tip("Delete")
  264              .padding(28)
  265              .frame(maxHeight: .infinity, alignment: .top)
  266              .background(Palette.surface)
  284          withAnimation(.spring(duration: 0.35, bounce: 0.5)) { justCopied = tag }
  286              if justCopied == tag { withAnimation(.spring(duration: 0.3)) { justCopied = nil } }
  290      private func stat(_ icon: String, _ value: String, _ label: String, _ color: Color) -> some View {
  291          VStack(alignment: .leading, spacing: 4) {
  292              HStack(spacing: 6) {
  293                  HugeIcon(icon, size: 15).foregroundStyle(color)
  294                  Text(value).font(.geist(17, .semibold))
  296              Text(label).font(.geist(11)).foregroundStyle(Palette.muted)
  298          .padding(.horizontal, 12)
  299          .padding(.vertical, 10)
  300          .frame(maxWidth: .infinity, alignment: .leading)
  301          .background(RoundedRectangle(cornerRadius: 12).fill(Palette.sunken))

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
