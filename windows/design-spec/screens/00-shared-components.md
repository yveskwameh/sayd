# Screen 00-shared-components

Purpose: the building blocks every screen uses. Rebuild these first on Windows, then the screens are assembled from them.
Parts: Card, Pill, Segmented, Ring, PrimaryButton, SecondaryButton, SectionLabel, DiffText, CopyIconButton, HoverRow, SaydScroll (centered option for screens with little content), Toast, ConfirmDialog, ProBadge (small 19 pt, large 26 pt, green), SaydDropdown, SaydSwitch, SaydFieldStyle, TipBubble, AppPicker, and the motion modifiers Springy (press 0.94, hover 1.03), HoverLift (1.012), Rise (fade in from 22 pt below, staggered).
Rules: no stock Windows controls on show, no native modals, dropdowns, switches or tooltips; every height change animates.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## Components.swift

#### WritingMode (Components.swift:5)

#### Card (Components.swift:19)
   24      var body: some View {
   26              .padding(padding)
   27              .frame(maxWidth: .infinity, maxHeight: fill ? .infinity : nil, alignment: .topLeading)
   28              .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
   29              .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))

#### Pill (Components.swift:35)
   42      var body: some View {
   43          HStack(spacing: 5) {
   44              HugeIcon(icon, size: 15).foregroundStyle(iconColor)
   45              Text(text)
   46                  .font(.geist(12, .semibold))
   47                  .contentTransition(.numericText())
   48                  .animation(.spring(duration: 0.4, bounce: 0.3), value: text)
   50          .foregroundStyle(foreground)
   51          .padding(.horizontal, 9)
   52          .padding(.vertical, 5)
   53          .background(Capsule().fill(background))

#### AppIconView (Components.swift:58)
   63      var body: some View {
   65              Image(nsImage: image).resizable().interpolation(.high).frame(width: size, height: size)
   67              RoundedRectangle(cornerRadius: size * 0.24)
   68                  .fill(Palette.sunken)
   69                  .frame(width: size, height: size)
   70                  .overlay(HugeIcon("hi-laptop", size: size * 0.55).foregroundStyle(Palette.muted))

#### Segmented (Components.swift:76)
   81      var body: some View {
   82          HStack(spacing: 4) {
   83              ForEach(options.indices, id: \.self) { i in
   86                  Button {
   87                      withAnimation(.snappy(duration: 0.25)) { selection = option.value }
   89                      HStack(spacing: 6) {
   90                          if let icon = option.icon { HugeIcon(icon, size: 15) }
   91                          if !option.label.isEmpty { Text(option.label).font(.geist(12, .semibold)) }
   93                      .foregroundStyle(on ? Palette.ink : Palette.muted)
   94                      .padding(.horizontal, 10)
   95                      .frame(height: 30)
   96                      .background {
   98                              RoundedRectangle(cornerRadius: 8)
   99                                  .fill(Palette.surface)
  100                                  .shadow(color: .black.opacity(0.1), radius: 1, y: 1)
  101                                  .matchedGeometryEffect(id: "selected", in: slider)
  104                      .contentShape(Rectangle())
  106                  .buttonStyle(.pointer)
  107                  .tip(option.label)
  110          .padding(3)
  111          .background(RoundedRectangle(cornerRadius: 10).fill(Palette.sunken))

#### Ring (Components.swift:116)
  122      var body: some View {
  123          ZStack {
  124              Circle().stroke(Palette.sunken, lineWidth: lineWidth)
  125              Circle()
  127                  .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
  128                  .rotationEffect(.degrees(-90))
  131          .onAppear {
  132              withAnimation(.spring(duration: 0.9, bounce: 0.15).delay(0.1)) { shown = progress }
  135              withAnimation(.spring(duration: 0.6, bounce: 0.15)) { shown = new }

#### PrimaryButton (Components.swift:141)
  144      func makeBody(configuration: Configuration) -> some View {
  146              .font(.geist(13, .semibold))
  147              .foregroundStyle(text)
  148              .padding(.horizontal, 16)
  149              .frame(height: 36)
  150              .background(RoundedRectangle(cornerRadius: 10).fill(color))
  151              .modifier(Springy(pressed: configuration.isPressed, lift: true))

#### SecondaryButton (Components.swift:155)
  156      func makeBody(configuration: Configuration) -> some View {
  158              .font(.geist(13, .semibold))
  159              .foregroundStyle(Palette.ink)
  160              .padding(.horizontal, 14)
  161              .frame(height: 36)
  162              .background(RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.line))
  163              .contentShape(Rectangle())
  164              .modifier(Springy(pressed: configuration.isPressed, lift: true))

#### SectionLabel (Components.swift:169)
  171      var body: some View {
  172          Text(text.uppercased())
  173              .font(.geist(11, .semibold))
  174              .tracking(0.6)
  175              .foregroundStyle(Palette.muted)

#### DiffText (Components.swift:180)
  184      var body: some View {
  196          return Text(result)

#### Date (Components.swift:200)

#### PointerButtonStyle (Components.swift:207)
  208      func makeBody(configuration: Configuration) -> some View {
  210              .modifier(Springy(pressed: configuration.isPressed, lift: false))

#### Springy (Components.swift:216)
  221      func body(content: Content) -> some View {
  223              .scaleEffect(pressed ? 0.94 : (lift && hovering ? 1.03 : 1))
  224              .shadow(color: .black.opacity(lift && hovering ? 0.14 : 0), radius: 10, y: 5)
  225              .opacity(pressed ? 0.85 : 1)
  226              .animation(.spring(duration: 0.3, bounce: 0.45), value: pressed)
  227              .animation(.spring(duration: 0.3, bounce: 0.35), value: hovering)
  228              .onHover { hovering = $0 }

#### HoverLift (Components.swift:234)
  236      func body(content: Content) -> some View {
  238              .scaleEffect(hovering ? 1.012 : 1)
  239              .shadow(color: .black.opacity(hovering ? 0.10 : 0), radius: 18, y: 10)
  240              .animation(.spring(duration: 0.35, bounce: 0.3), value: hovering)
  241              .onHover { hovering = $0 }

#### Rise (Components.swift:246)
  249      func body(content: Content) -> some View {
  251              .opacity(shown ? 1 : 0)
  252              .offset(y: shown ? 0 : 22)
  253              .scaleEffect(shown ? 1 : 0.97)
  254              .onAppear {
  255                  withAnimation(.spring(duration: 0.55, bounce: 0.28).delay(delay)) { shown = true }

#### View (Components.swift:260)
  261      func hoverLift() -> some View { modifier(HoverLift()) }
  262      func rise(_ delay: Double = 0) -> some View { modifier(Rise(delay: delay)) }

#### CopyIconButton (Components.swift:266)
  271      var body: some View {
  272          Button {
  274              withAnimation(.spring(duration: 0.35, bounce: 0.5)) { copied = true }
  276                  withAnimation(.spring(duration: 0.3)) { copied = false }
  279              HugeIcon(copied ? "hi-check" : "hi-copy", size: size)
  280                  .foregroundStyle(copied ? Palette.accentText : Palette.muted)
  281                  .scaleEffect(copied ? 1.2 : 1)
  282                  .frame(width: 28, height: 28)
  283                  .background(Circle().fill(copied ? Palette.accentSoft : .clear))
  284                  .contentTransition(.opacity)
  286          .buttonStyle(.pointer)
  287          .tip(copied ? "Copied" : "Copy")

#### HoverRow (Components.swift:292)
  296      func body(content: Content) -> some View {
  298              .offset(x: hovering ? 4 : 0)
  299              .background(RoundedRectangle(cornerRadius: cornerRadius).fill(hovering ? Palette.sunken : .clear))
  300              .onHover { over in
  301                  withAnimation(.spring(duration: 0.28, bounce: 0.35)) { hovering = over }

#### View (Components.swift:306)
  307      func hoverRow(cornerRadius: CGFloat = 12) -> some View { modifier(HoverRow(cornerRadius: cornerRadius)) }

#### ButtonStyle (Components.swift:310)

#### SaydScroll (Components.swift:316)
  333      var body: some View {
  335              GeometryReader { geo in scroll(minHeight: geo.size.height) }
  341      private func scroll(minHeight: CGFloat?) -> some View {
  342          ScrollView {
  344                  .padding(.trailing, lane)
  345                  .frame(maxWidth: minHeight == nil ? nil : .infinity, minHeight: minHeight)
  356          .overlay(alignment: .topTrailing) { bar }
  360      private var bar: some View {
  367              Capsule()
  368                  .fill(Palette.muted.opacity(active ? 0.6 : 0.28))
  369                  .frame(width: active ? 7 : 5, height: thumb)
  370                  .frame(width: lane, height: thumb)
  371                  .contentShape(Rectangle())
  372                  .offset(y: 4 + (track - thumb) * progress)
  373                  .onHover { hovering = $0 }
  374                  .gesture(
  384                  .animation(.easeOut(duration: 0.15), value: active)

#### Toast (Components.swift:390)
  392      var body: some View {
  393          HStack(spacing: 8) {
  394              HugeIcon("hi-check", size: 15).foregroundStyle(Palette.accent)
  395              Text(text).font(.geist(13, .semibold))
  397          .foregroundStyle(Palette.bg)
  398          .padding(.horizontal, 16)
  399          .frame(height: 40)
  400          .background(Capsule().fill(Palette.ink))
  401          .shadow(color: .black.opacity(0.18), radius: 14, y: 8)

#### ConfirmDialog (Components.swift:410)
  416      var body: some View {
  417          ZStack {
  419                  .ignoresSafeArea()
  420                  .contentShape(Rectangle())
  421                  .onTapGesture { dismiss() }
  423              VStack(spacing: 18) {
  424                  HugeIcon(request.icon, size: 26)
  425                      .foregroundStyle(request.destructive ? Palette.record : Palette.accentText)
  426                      .frame(width: 60, height: 60)
  427                      .background(Circle().fill(request.destructive ? Palette.record.opacity(0.12) : Palette.accentSoft))
  428                      .scaleEffect(shown ? 1 : 0.4)
  429                      .rotationEffect(.degrees(shown ? 0 : -25))
  431                  VStack(spacing: 8) {
  432                      Text(request.title)
  433                          .font(.serif(28))
  434                          .tracking(-0.5)
  435                          .multilineTextAlignment(.center)
  436                      Text(request.message)
  437                          .font(.geist(13))
  438                          .foregroundStyle(Palette.muted)
  439                          .multilineTextAlignment(.center)
  440                          .fixedSize(horizontal: false, vertical: true)
  443                  HStack(spacing: 10) {
  444                      Button { dismiss() } label: {
  445                          Text("Cancel").frame(maxWidth: .infinity)
  447                      .buttonStyle(SecondaryButton())
  448                      Button { confirm() } label: {
  449                          HStack(spacing: 7) {
  450                              if request.destructive { HugeIcon(request.icon, size: 15) }
  451                              Text(request.confirmTitle)
  453                          .frame(maxWidth: .infinity)
  455                      .buttonStyle(PrimaryButton(color: request.destructive ? Palette.record : Palette.accent,
  458                  .padding(.top, 4)
  460                  HStack(spacing: 14) {
  465              .padding(28)
  466              .frame(width: 400)
  467              .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
  468              .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
  469              .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
  470              .scaleEffect(shown ? 1 : 0.88)
  471              .offset(y: shown ? 0 : 24)
  472              .opacity(shown ? 1 : 0)
  479          .onAppear {
  481              withAnimation(.spring(duration: 0.42, bounce: 0.32)) { shown = true }
  485      private func hint(_ key: String, _ label: String) -> some View {
  486          HStack(spacing: 5) {
  487              Text(key)
  488                  .font(.geist(10, .semibold))
  489                  .padding(.horizontal, 5)
  490                  .frame(height: 18)
  491                  .overlay(RoundedRectangle(cornerRadius: 5).strokeBorder(Palette.line))
  492              Text(label).font(.geist(11))
  494          .foregroundStyle(Palette.muted)
  498          withAnimation(.easeIn(duration: 0.14)) { shown = false }
  504          withAnimation(.easeIn(duration: 0.14)) { shown = false }

#### ProBadge (Components.swift:516)
  519      var body: some View {
  520          HStack(spacing: large ? 5 : 3) {
  521              HugeIcon("hi-sparkles", size: large ? 13 : 10)
  522              Text("Pro").font(.geist(large ? 13 : 10.5, .semibold))
  524          .foregroundStyle(Palette.accentText)
  525          .padding(.horizontal, large ? 11 : 7)
  526          .frame(height: large ? 26 : 19)
  527          .background(Capsule().fill(Palette.accentSoft))

## Controls.swift

#### SaydSpace (Controls.swift:8)

#### DropdownOption (Controls.swift:14)

#### DropdownRequest (Controls.swift:21)

#### TipRequest (Controls.swift:29)

#### EnvironmentValues (Controls.swift:34)

#### SaydDropdown (Controls.swift:40)
   50      var body: some View {
   51          Button {
   54              HStack(spacing: 7) {
   55                  if let icon { HugeIcon(icon, size: 14).foregroundStyle(Palette.accentText) }
   56                  Text(label).font(.geist(13, .semibold)).lineLimit(1)
   57                  HugeIcon("hi-down", size: 13).foregroundStyle(Palette.muted)
   59              .padding(.horizontal, 12)
   60              .frame(height: 32)
   61              .background(RoundedRectangle(cornerRadius: 9).fill(Palette.surface))
   62              .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Palette.line))
   63              .contentShape(Rectangle())
   65          .buttonStyle(.pointer)
   66          .fixedSize()

#### DropdownList (Controls.swift:76)
   83      var body: some View {
   84          VStack(alignment: .leading, spacing: 2) {
   85              ForEach(request.options) { option in
   88                  Button {
   92                      HStack(spacing: 10) {
   94                              HugeIcon(icon, size: 15)
   95                                  .foregroundStyle(hot ? Palette.onAccent : (on ? Palette.accentText : Palette.muted))
   96                                  .frame(width: 18)
   98                          VStack(alignment: .leading, spacing: 1) {
   99                              Text(option.title).font(.geist(13, on ? .semibold : .medium))
  101                                  Text(subtitle)
  102                                      .font(.geist(11))
  103                                      .foregroundStyle(hot ? Palette.onAccent.opacity(0.8) : Palette.muted)
  104                                      .lineLimit(1)
  107                          Spacer(minLength: 8)
  108                          if on { HugeIcon("hi-check", size: 14).foregroundStyle(hot ? Palette.onAccent : Palette.accentText) }
  110                      .foregroundStyle(hot ? Palette.onAccent : Palette.ink)
  111                      .padding(.horizontal, 10)
  112                      .frame(minHeight: option.subtitle == nil ? 32 : 42)
  113                      .background(RoundedRectangle(cornerRadius: 8).fill(hot ? Palette.accent : .clear))
  114                      .contentShape(Rectangle())
  116                  .buttonStyle(.pointer)
  117                  .onHover { over in
  118                      withAnimation(.easeOut(duration: 0.1)) { hovered = over ? option.id : (hovered == option.id ? nil : hovered) }
  122          .padding(6)
  123          .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
  124          .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
  125          .shadow(color: .black.opacity(0.22), radius: 22, y: 12)
  126          .scaleEffect(shown ? 1 : 0.94, anchor: .top)
  127          .opacity(shown ? 1 : 0)
  128          .offset(y: shown ? 0 : -6)
  133          .onAppear {
  135              withAnimation(.spring(duration: 0.3, bounce: 0.3)) { shown = true }

#### SaydSwitch (Controls.swift:148)
  152      var body: some View {
  153          Button {
  154              withAnimation(.spring(duration: 0.32, bounce: 0.35)) { isOn.toggle() }
  156              Capsule()
  157                  .fill(isOn ? Palette.accent : Palette.line)
  158                  .frame(width: 40, height: 24)
  159                  .overlay(alignment: isOn ? .trailing : .leading) {
  160                      Capsule()
  161                          .fill(.white)
  162                          .frame(width: pressed ? 24 : 20, height: 20)
  163                          .shadow(color: .black.opacity(0.18), radius: 2, y: 1)
  164                          .padding(2)
  166                  .contentShape(Capsule())
  168          .buttonStyle(SwitchPress(pressed: $pressed))
  174          func makeBody(configuration: Configuration) -> some View {
  178                      withAnimation(.spring(duration: 0.25)) { pressed = new }

#### SaydFieldStyle (Controls.swift:187)
  189      func body(content: Content) -> some View {
  192              .font(.geist(13))
  194              .padding(.horizontal, 12)
  195              .frame(height: 34)
  196              .background(RoundedRectangle(cornerRadius: 9).fill(Palette.bg))
  197              .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(focused ? Palette.accent : Palette.line, lineWidth: focused ? 2 : 1))
  198              .animation(.easeOut(duration: 0.15), value: focused)

#### View (Controls.swift:202)
  203      func saydField() -> some View { modifier(SaydFieldStyle()) }

#### TipModifier (Controls.swift:209)
  215      func body(content: Content) -> some View {
  222              .onHover { over in

#### View (Controls.swift:240)
  241      func tip(_ text: String) -> some View { modifier(TipModifier(text: text)) }

#### TipBubble (Controls.swift:244)
  247      var body: some View {
  248          Text(text)
  249              .font(.geist(12, .medium))
  250              .foregroundStyle(Palette.bg)
  251              .padding(.horizontal, 10)
  252              .padding(.vertical, 6)
  253              .background(Capsule().fill(Palette.ink))
  254              .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
  255              .fixedSize()
  256              .scaleEffect(shown ? 1 : 0.85)
  257              .opacity(shown ? 1 : 0)
  258              .onAppear { withAnimation(.spring(duration: 0.25, bounce: 0.35)) { shown = true } }

#### FloatingLayer (Controls.swift:265)
  269      func body(content: Content) -> some View {
  279              .overlay {
  280                  GeometryReader { geo in
  281                      ZStack(alignment: .topLeading) {
  284                                  .contentShape(Rectangle())
  285                                  .onTapGesture { self.dropdown = nil }
  290                                  .frame(width: width)
  291                                  .offset(x: min(max(12, dropdown.anchor.minX), geo.size.width - width - 12),

#### View (Controls.swift:309)
  310      func floatingLayer() -> some View { modifier(FloatingLayer()) }

#### AppPicker (Controls.swift:316)
  334      var body: some View {
  335          ZStack {
  337                  .ignoresSafeArea()
  338                  .contentShape(Rectangle())
  339                  .onTapGesture { dismiss() }
  341              VStack(spacing: 0) {
  342                  HStack {
  343                      VStack(alignment: .leading, spacing: 2) {
  344                          Text("Add an app").font(.serif(26)).tracking(-0.5)
  345                          Text("Pick an app to give it its own writing style.").font(.geist(12)).foregroundStyle(Palette.muted)
  347                      Spacer()
  348                      Button { dismiss() } label: {
  349                          HugeIcon("hi-close", size: 16)
  350                              .foregroundStyle(Palette.muted)
  351                              .frame(width: 30, height: 30)
  352                              .background(Circle().fill(Palette.sunken))
  354                      .buttonStyle(.pointer)
  356                  .padding(20)
  358                  HStack(spacing: 8) {
  359                      HugeIcon("hi-search", size: 15).foregroundStyle(Palette.muted)
  360                      TextField("Search apps", text: $query)
  362                          .font(.geist(14))
  365                  .padding(.horizontal, 12)
  366                  .frame(height: 38)
  367                  .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
  368                  .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(searchFocused ? Palette.accent : Palette.line, lineWidth: searchFocused ? 2 : 1))
  369                  .padding(.horizontal, 20)
  370                  .padding(.bottom, 12)
  372                  Divider().overlay(Palette.line)
  374                  SaydScroll {
  375                      LazyVStack(spacing: 2) {
  376                          ForEach(shownApps) { app in
  378                              Button {
  383                                  HStack(spacing: 12) {
  384                                      AppIconView(bundleID: app.id, name: app.name, size: 30)
  385                                      Text(app.name).font(.geist(13, .medium))
  386                                      Spacer()
  390                                          HugeIcon("hi-plus", size: 15).foregroundStyle(Palette.accentText)
  393                                  .padding(.horizontal, 10)
  394                                  .padding(.vertical, 6)
  396                                  .contentShape(Rectangle())
  398                              .buttonStyle(.pointer)
  401                              Text(apps.isEmpty ? "Finding your apps…" : "No app called \"\(query)\"")
  402                                  .font(.geist(13))
  403                                  .foregroundStyle(Palette.muted)
  404                                  .padding(30)
  407                      .padding(10)
  410              .frame(width: 460, height: 520)
  411              .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
  412              .clipShape(RoundedRectangle(cornerRadius: 24))
  413              .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
  414              .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
  415              .scaleEffect(shown ? 1 : 0.9)
  416              .offset(y: shown ? 0 : 24)
  417              .opacity(shown ? 1 : 0)
  420          .onAppear {
  422              withAnimation(.spring(duration: 0.42, bounce: 0.3)) { shown = true }
  431          withAnimation(.easeIn(duration: 0.14)) { shown = false }

## Theme.swift

#### Palette (Theme.swift:9)

#### NSColor (Theme.swift:47)

#### Typeface (Theme.swift:61)

#### Font (Theme.swift:72)

#### AppearanceMode (Theme.swift:94)

#### HugeIcon (Theme.swift:133)
  142      var body: some View {
  143          Image(name)
  145              .resizable()
  146              .scaledToFit()
  147              .frame(width: size, height: size)
