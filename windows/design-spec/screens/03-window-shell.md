# Screen 03-window-shell

Purpose: the main window: sidebar with Home, History, Progress, Dictionary, Settings, the content area, the sign-in gate and the limit sheet. Minimum 1000 x 680.
Windows note: the title bar is extended into the content so it matches the Mac's unified window; the caption buttons stay Windows' own on the right.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## MainWindow.swift

#### MainWindow (MainWindow.swift:5)
   34      var body: some View {
   35          Group {
   43                  .frame(minWidth: 1000, minHeight: 680)
   49          .background(WindowChrome(headerHeight: 52))
   53      private var mainContent: some View {
   55          return ZStack {
   56              VStack(spacing: 0) {
   58                  Divider().overlay(Palette.line)
   59                  Group {
   68                  .frame(maxWidth: .infinity, maxHeight: .infinity)
   70                  .transition(AnyTransition.asymmetric(
   75                  .animation(.spring(duration: 0.45, bounce: 0.2), value: state.page)
   79                      .transition(.opacity)
   82          .background(Palette.bg)
   83          .foregroundStyle(Palette.ink)
   84          .font(.geist(13))
   85          .frame(minWidth: 1000, minHeight: 680)
   86          .animation(.snappy(duration: 0.18), value: searching)
   87          .overlay(alignment: .bottom) {
   89                  Toast(text: toast)
   90                      .padding(.bottom, 28)
   91                      .transition(.move(edge: .bottom).combined(with: .opacity))
   94          .animation(.snappy(duration: 0.22), value: state.toast)
   95          .overlay {
   97                  ConfirmDialog(request: request) { state.confirm = nil }
   98                      .transition(.opacity)
  101          .animation(.easeOut(duration: 0.18), value: state.confirm?.id)
  102          .overlay {
  105                      .transition(.opacity)
  108                      .transition(.opacity)
  111          .overlay(alignment: .topTrailing) {
  114                      .padding(.top, 66)
  115                      .padding(.trailing, 20)
  118          .overlay {
  121                      .transition(.opacity)
  124          .animation(.easeOut(duration: 0.18), value: account.limitSheetShowing)
  125          .onAppear {
  132          .overlay {
  135                      .transition(.opacity)
  138          .animation(.easeOut(duration: 0.18), value: state.pickingApp)
  139          .background(
  141              ZStack {
  142                  Button("") { searching.toggle() }
  144                  Button("") { state.page = .settings }
  147              .opacity(0)
  151      private func header(_ stats: Stats) -> some View {
  152          HStack {
  155              Spacer()
  156              HStack(spacing: 4) {
  157                  ForEach(Page.tabs) { tab in
  158                      Button {
  159                          withAnimation(.spring(duration: 0.4, bounce: 0.3)) { state.page = tab }
  161                          HStack(spacing: 7) {
  162                              HugeIcon(tab.icon, size: 16)
  163                              Text(tab.rawValue).font(.geist(13, .medium))
  165                          .foregroundStyle(state.page == tab ? Palette.ink : Palette.muted)
  166                          .padding(.horizontal, 12)
  167                          .frame(height: 32)
  168                          .background {
  170                                  RoundedRectangle(cornerRadius: 9)
  171                                      .fill(Palette.sunken)
  172                                      .matchedGeometryEffect(id: "tab", in: tabSlider)
  175                          .contentShape(Rectangle())
  177                      .buttonStyle(.pointer)
  180              Spacer()
  181              HStack(spacing: 6) {
  182                  Pill(icon: "hi-fire", text: "\(stats.streak)", iconColor: Palette.fire)
  183                      .tip("Day streak")
  184                  Pill(icon: "hi-crown", text: "Lv \(stats.level)", iconColor: Palette.gold)
  185                      .tip(stats.levelTitle)
  189              .frame(width: 260, alignment: .trailing)
  191          .padding(.horizontal, 16)
  192          .frame(height: 52)
  195      private func headerButton(_ icon: String, help: String, on: Bool = false, action: @escaping () -> Void) -> some View {
  196          Button(action: action) {
  197              HugeIcon(icon, size: 18)
  198                  .foregroundStyle(on ? Palette.ink : Palette.muted)
  199                  .frame(width: 32, height: 32)
  200                  .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.sunken : .clear))
  201                  .contentShape(Rectangle())
  203          .buttonStyle(.pointer)
  204          .tip(help)

#### WindowChrome (MainWindow.swift:210)

#### ChromeView (MainWindow.swift:225)
