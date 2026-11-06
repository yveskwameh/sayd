# Screen 13-search

Purpose: the search palette over the main window for dictations and settings.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## SearchPalette.swift

#### SearchPalette (SearchPalette.swift:4)
   61      var body: some View {
   62          ZStack(alignment: .top) {
   64                  .ignoresSafeArea()
   65                  .onTapGesture(perform: close)
   66              VStack(spacing: 0) {
   67                  HStack(spacing: 12) {
   68                      HugeIcon("hi-search", size: 18).foregroundStyle(Palette.muted)
   69                      TextField("Search what you said, or type a command", text: $query)
   71                          .font(.geist(17))
   74                      Text("Esc")
   75                          .font(.geist(11, .semibold))
   76                          .foregroundStyle(Palette.muted)
   77                          .padding(.horizontal, 7).padding(.vertical, 3)
   78                          .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Palette.line))
   80                  .padding(.horizontal, 18)
   81                  .frame(height: 56)
   82                  Divider().overlay(Palette.line)
   84                  VStack(alignment: .leading, spacing: 2) {
   88                          Text("Nothing found. Try another word.")
   89                              .font(.geist(13)).foregroundStyle(Palette.muted)
   90                              .padding(18)
   93                  .padding(8)
   95                  HStack(spacing: 16) {
   96                      HStack(spacing: 4) { HugeIcon("hi-up", size: 12); HugeIcon("hi-down", size: 12); Text("Move") }
   97                      Text("Return to open")
   98                      Spacer()
   99                      HStack(spacing: 5) { HugeIcon("hi-mic", size: 12); Text("Results copy to your clipboard") }
  101                  .font(.geist(11))
  102                  .foregroundStyle(Palette.muted)
  103                  .padding(.horizontal, 18)
  104                  .frame(height: 38)
  105                  .background(Palette.bg)
  107              .frame(width: 640)
  108              .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
  109              .clipShape(RoundedRectangle(cornerRadius: 18))
  110              .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
  111              .shadow(color: .black.opacity(0.25), radius: 40, y: 20)
  112              .padding(.top, 96)
  114          .onAppear { focused = true }
  121      private func group(_ title: String, _ items: [Item], offset: Int) -> some View {
  122          VStack(alignment: .leading, spacing: 2) {
  123              SectionLabel(text: title).padding(.horizontal, 10).padding(.top, 8).padding(.bottom, 4)
  124              ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
  126                  Button { run(offset + i) } label: {
  127                      HStack(spacing: 12) {
  129                              AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
  131                              HugeIcon(icon, size: 16)
  132                                  .foregroundStyle(on ? Palette.onAccent : Palette.ink)
  133                                  .frame(width: 30, height: 30)
  134                                  .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.accent : Palette.sunken))
  136                          VStack(alignment: .leading, spacing: 1) {
  137                              Text(item.title).font(.geist(13)).lineLimit(1)
  138                              Text(item.meta).font(.geist(11)).foregroundStyle(Palette.muted)
  140                          Spacer()
  141                          ForEach(item.keys, id: \.self) { key in
  142                              Text(key).font(.geist(11, .semibold)).foregroundStyle(Palette.muted)
  143                                  .frame(minWidth: 22, minHeight: 22)
  144                                  .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Palette.line))
  147                      .padding(.horizontal, 10).padding(.vertical, 8)
  148                      .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : .clear))
  149                      .contentShape(Rectangle())
  151                  .buttonStyle(.pointer)
  152                  .onHover { if $0 { selection = offset + i } }
