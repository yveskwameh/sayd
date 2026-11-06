# Screen 12-celebrations

Purpose: full-window moments: streaks, levels, ProWelcomeModal (option B, Set in type band where filler words fade and kept words drop in, feature rows, Try Polish now, Start talking), founder version, confetti, CelebrationToast, ShareCard.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## Celebrations.swift

#### Celebration (Celebrations.swift:5)

#### CelebrationCheck (Celebrations.swift:55)

#### CelebrationModal (Celebrations.swift:112)
  120      var body: some View {
  121          ZStack {
  123                  .ignoresSafeArea()
  124                  .contentShape(Rectangle())
  125                  .onTapGesture { dismiss() }
  127              Confetti()
  130              VStack(spacing: 18) {
  132                      .scaleEffect(badgePop ? 1 : 0.3)
  133                      .rotationEffect(.degrees(badgePop ? 0 : -30))
  135                  Button { dismiss() } label: {
  136                      Text("Keep going").frame(maxWidth: .infinity)
  138                  .buttonStyle(PrimaryButton())
  141              .padding(32)
  142              .frame(width: 420)
  143              .background(RoundedRectangle(cornerRadius: 28).fill(Palette.surface))
  144              .overlay(RoundedRectangle(cornerRadius: 28).strokeBorder(Palette.line))
  145              .shadow(color: .black.opacity(0.35), radius: 50, y: 30)
  146              .scaleEffect(shown ? 1 : 0.8)
  147              .offset(y: shown ? 0 : 40)
  148              .opacity(shown ? 1 : 0)
  154          .onAppear {
  156              withAnimation(.spring(duration: 0.5, bounce: 0.3)) { shown = true }
  157              withAnimation(.spring(duration: 0.7, bounce: 0.55).delay(0.15)) { badgePop = true }
  162      private var hero: some View {
  165              ZStack {
  166                  Circle().fill(Palette.gold.opacity(0.14)).frame(width: 128, height: 128)
  167                  Ring(progress: 1, color: Palette.gold, lineWidth: 8).frame(width: 112, height: 112)
  168                  VStack(spacing: 0) {
  169                      HugeIcon("hi-crown", size: 22).foregroundStyle(Palette.gold)
  170                      Text("\(level)").font(.serif(46))
  174              HugeIcon("hi-fire", size: 52)
  175                  .foregroundStyle(Palette.fire)
  176                  .frame(width: 120, height: 120)
  177                  .background(Circle().fill(Palette.fire.opacity(0.14)))
  182      private var content: some View {
  185              VStack(spacing: 8) {
  186                  SectionLabel(text: "Level up")
  187                  Text(title).font(.serif(36)).tracking(-0.8)
  188                  Text("You reached Level \(level). \(stats.xpToNext.formatted()) XP to Level \(level + 1).")
  189                      .font(.geist(13))
  190                      .foregroundStyle(Palette.muted)
  191                      .multilineTextAlignment(.center)
  194              VStack(spacing: 12) {
  195                  SectionLabel(text: "Streak")
  196                  Text("\(days) days in a row").font(.serif(36)).tracking(-0.8)
  197                  HStack(spacing: 6) {
  198                      ForEach(0..<7, id: \.self) { i in
  200                          HugeIcon(last ? "hi-fire" : "hi-check", size: 14)
  201                              .foregroundStyle(.white)
  202                              .frame(width: 32, height: 32)
  203                              .background(RoundedRectangle(cornerRadius: 9).fill(last ? Palette.fire : Palette.accent))
  204                              .scaleEffect(badgePop ? 1 : 0.2)
  205                              .animation(.spring(duration: 0.45, bounce: 0.5).delay(0.25 + Double(i) * 0.06), value: badgePop)
  208                  Text(days >= 7 ? "You've talked every day for \(days) days. Keep it going tomorrow." : "You've talked \(days) days running. Keep it going tomorrow.")
  209                      .font(.geist(13))
  210                      .foregroundStyle(Palette.muted)
  211                      .multilineTextAlignment(.center)
  219          withAnimation(.easeIn(duration: 0.16)) { shown = false }

#### Confetti (Celebrations.swift:225)
  229      var body: some View {
  230          GeometryReader { geo in
  231              ForEach(0..<46, id: \.self) { i in
  235                  RoundedRectangle(cornerRadius: i % 4 == 0 ? 6 : 2)
  236                      .fill(colors[i % colors.count])
  237                      .frame(width: tall ? 6 : 10, height: tall ? 14 : 6)
  238                      .rotationEffect(.degrees(fall ? Double(i * 47 % 720) + 360 : Double(i * 37)))
  240                      .opacity(fall ? 0.9 : 1)
  241                      .animation(.easeIn(duration: 1.6 + Double(i % 5) * 0.25).delay(Double(i % 9) * 0.04), value: fall)
  244          .onAppear { fall = true }

#### CelebrationToast (Celebrations.swift:251)
  257      var body: some View {
  258          HStack(spacing: 14) {
  259              HugeIcon(celebration.icon, size: 20)
  260                  .foregroundStyle(.white)
  261                  .frame(width: 44, height: 44)
  262                  .background(Circle().fill(isGoal ? Palette.accent : Palette.gold))
  263                  .scaleEffect(iconPop ? 1 : 0.3)
  264                  .rotationEffect(.degrees(iconPop ? 0 : -40))
  265              VStack(alignment: .leading, spacing: 2) {
  266                  Text(kicker).font(.geist(10, .semibold)).tracking(0.6).foregroundStyle(isGoal ? Palette.accentText : Palette.gold)
  267                  Text(title).font(.geist(15, .semibold))
  268                  Text(text).font(.geist(12)).foregroundStyle(Palette.muted).lineLimit(2)
  270              Spacer(minLength: 0)
  272          .padding(14)
  273          .frame(width: 340)
  274          .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
  275          .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
  276          .shadow(color: .black.opacity(0.22), radius: 24, y: 12)
  277          .offset(x: shown ? 0 : 380)
  278          .contentShape(Rectangle())
  279          .onTapGesture { dismiss() }
  281          .onAppear {
  282              withAnimation(.spring(duration: 0.5, bounce: 0.3)) { shown = true }
  283              withAnimation(.spring(duration: 0.6, bounce: 0.55).delay(0.2)) { iconPop = true }
  318          withAnimation(.easeIn(duration: 0.2)) { shown = false }

#### ShareCard (Celebrations.swift:326)
  331      var body: some View {
  332          VStack(alignment: .leading, spacing: 20) {
  333              HStack {
  334                  Image("Wordmark").resizable().scaledToFit().frame(height: 20)
  335                  Text("·  My week").font(.geist(14, .medium)).foregroundStyle(Color(nsColor: NSColor(hex: 0x4F5F56)))
  336                  Spacer()
  338              Text("I saved \(HomeScreen.duration(week.savedMinutes)) by talking")
  339                  .font(.serif(44))
  340                  .tracking(-1.2)
  341                  .foregroundStyle(Color(nsColor: NSColor(hex: 0x0F1A14)))
  342              HStack(spacing: 10) {
  349          .padding(32)
  350          .frame(width: 640)
  351          .background(Color(nsColor: NSColor(hex: 0xF7FAF7)))
  355      private func stat(_ value: String, _ label: String) -> some View {
  356          VStack(alignment: .leading, spacing: 3) {
  357              Text(value).font(.geist(20, .semibold)).foregroundStyle(Color(nsColor: NSColor(hex: 0x0F1A14)))
  358              Text(label).font(.geist(12)).foregroundStyle(Color(nsColor: NSColor(hex: 0x4F5F56)))
  360          .padding(14)
  361          .frame(maxWidth: .infinity, alignment: .leading)
  362          .background(RoundedRectangle(cornerRadius: 14).fill(Color(nsColor: NSColor(hex: 0xDDF3E5))))

#### ProWelcomeModal (Celebrations.swift:397)
  418      var body: some View {
  419          ZStack {
  421                  .ignoresSafeArea()
  422                  .contentShape(Rectangle())
  423                  .onTapGesture { dismiss(then: close) }
  425              Confetti()
  428              VStack(spacing: 0) {
  430                  VStack(alignment: .leading, spacing: 0) {
  431                      HStack(spacing: 8) {
  432                          ProBadge()
  434                              Text("Founding member No. \(seat)")
  435                                  .font(.geist(12, .medium))
  436                                  .foregroundStyle(Palette.muted)
  439                      Text(founder ? "You're a founding member" : "Welcome to Pro")
  440                          .font(.serif(30))
  441                          .tracking(-0.8)
  442                          .padding(.top, 12)
  443                      Text(founder ? "Pro is yours for life. Thank you for backing Sayd from the start."
  445                          .font(.geist(13))
  446                          .foregroundStyle(Palette.muted)
  447                          .fixedSize(horizontal: false, vertical: true)
  448                          .padding(.top, 8)
  449                      VStack(alignment: .leading, spacing: 10) {
  450                          ForEach(features, id: \.1) { icon, text in
  451                              HStack(spacing: 12) {
  452                                  HugeIcon(icon, size: 15)
  453                                      .foregroundStyle(Palette.accentText)
  454                                      .frame(width: 30, height: 30)
  455                                      .background(RoundedRectangle(cornerRadius: 9).fill(Palette.accentSoft))
  456                                  Text(text).font(.geist(13, .medium))
  460                      .padding(.top, 18)
  461                      HStack(spacing: 10) {
  462                          Button { dismiss(then: tryPolish) } label: {
  463                              Text("Try Polish now").frame(maxWidth: .infinity)
  465                          .buttonStyle(SecondaryButton())
  466                          Button { dismiss(then: close) } label: {
  467                              Text("Start talking").frame(maxWidth: .infinity)
  469                          .buttonStyle(PrimaryButton())
  472                      .padding(.top, 22)
  474                  .padding(.horizontal, 28)
  475                  .padding(.top, 24)
  476                  .padding(.bottom, 26)
  478              .frame(width: 440)
  479              .background(Palette.surface)
  480              .clipShape(RoundedRectangle(cornerRadius: 24))
  481              .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
  482              .shadow(color: .black.opacity(0.35), radius: 50, y: 30)
  483              .scaleEffect(shown ? 1 : 0.9)
  484              .offset(y: shown ? 0 : 30)
  485              .opacity(shown ? 1 : 0)
  491          .onAppear {
  493              withAnimation(.spring(duration: 0.5, bounce: 0.25)) { shown = true }
  494              withAnimation(.spring(duration: 0.6, bounce: 0.35).delay(0.25)) { set = true }
  499      private var band: some View {
  500          HStack(spacing: 10) {
  501              ForEach(Array(words.enumerated()), id: \.offset) { index, item in
  504                      Text(word)
  505                          .font(.serif(28))
  506                          .tracking(-0.6)
  507                          .foregroundStyle(Palette.ink)
  508                          .padding(.horizontal, 12)
  509                          .padding(.vertical, 7)
  510                          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.surface))
  511                          .offset(y: set ? 0 : -18)
  512                          .opacity(set ? 1 : 0)
  513                          .animation(.spring(duration: 0.5, bounce: 0.4).delay(0.25 + Double(index) * 0.07), value: set)
  515                      Text(word)
  516                          .font(.serif(22))
  517                          .foregroundStyle(Palette.accentText)
  518                          .opacity(set ? 0.35 : 0.8)
  519                          .rotationEffect(.degrees(word == "so" ? 6 : -5))
  520                          .animation(.easeOut(duration: 0.6).delay(0.2), value: set)
  524          .frame(maxWidth: .infinity)
  525          .frame(height: 150)
  526          .background(Palette.accentSoft)
  530          withAnimation(.easeIn(duration: 0.16)) { shown = false }
