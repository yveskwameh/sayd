# Screen 07-dictionary

Purpose: the user's own words and spellings that Whisper and the writing styles should use.

Generated layout skeleton from the Mac app (screens.py). Line numbers point at the Swift source; follow it element by element.

## DictionaryScreen.swift

#### DictionaryScreen (DictionaryScreen.swift:4)
   23      var body: some View {
   24          VStack(alignment: .leading, spacing: 20) {
   25              HStack(alignment: .lastTextBaseline) {
   26                  Text("Dictionary").font(.serif(34)).tracking(-0.8)
   27                  Spacer()
   28                  Pill(icon: "hi-dictionary", text: "\(state.dictionary.count) words", iconColor: Palette.accentText)
   31              HStack(spacing: 8) {
   35                      .frame(width: 260)
   36                  Button("Add", action: add)
   37                      .buttonStyle(PrimaryButton())
   45                  HStack {
   46                      HStack(spacing: 8) {
   47                          HugeIcon("hi-search", size: 15).foregroundStyle(Palette.muted)
   48                          TextField("Find a word", text: $query).textFieldStyle(.plain).font(.geist(13))
   50                      .padding(.horizontal, 10)
   51                      .frame(width: 240, height: 32)
   52                      .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
   53                      Spacer()
   54                      Label { Text("Most used first").font(.geist(12)) } icon: { HugeIcon("hi-chart", size: 14) }
   55                          .foregroundStyle(Palette.muted)
   57                  SaydScroll {
   58                      LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
   59                          ForEach(Array(shown.enumerated()), id: \.element.id) { index, entry in
   63                      .padding(.bottom, 24)
   67          .padding(.top, 28)
   68          .padding(.horizontal, 40)
   71      private func field(icon: String, prompt: String, text: Binding<String>) -> some View {
   72          HStack(spacing: 8) {
   73              HugeIcon(icon, size: 16).foregroundStyle(Palette.muted)
   74              TextField(prompt, text: text)
   76                  .font(.geist(14))
   79          .padding(.horizontal, 14)
   80          .frame(height: 42)
   81          .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
   82          .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
   85      private func card(_ entry: DictionaryEntry) -> some View {
   88          return VStack(alignment: .leading, spacing: 10) {
   89              HStack(spacing: 10) {
   90                  Text(String(entry.word.prefix(1)).uppercased())
   91                      .font(.serif(17))
   92                      .foregroundStyle(Palette.accentText)
   93                      .frame(width: 32, height: 32)
   94                      .background(RoundedRectangle(cornerRadius: 9).fill(Palette.accentSoft))
   95                  VStack(alignment: .leading, spacing: 1) {
   96                      Text(entry.word).font(.geist(14, .semibold)).lineLimit(1)
   97                      Text(entry.heardAs.isEmpty ? "Always spelled this way" : "Fixes " + entry.heardAs.joined(separator: ", "))
   98                          .font(.geist(11))
   99                          .foregroundStyle(Palette.muted)
  100                          .lineLimit(1)
  102                  Spacer(minLength: 0)
  103                  Button { state.removeWord(entry) } label: {
  104                      HugeIcon("hi-close", size: 13).foregroundStyle(Palette.muted)
  106                  .buttonStyle(.pointer)
  107                  .tip("Remove \(entry.word)")
  109              HStack(spacing: 8) {
  110                  GeometryReader { geo in
  111                      ZStack(alignment: .leading) {
  112                          Capsule().fill(Palette.sunken)
  113                          Capsule().fill(Palette.accent).frame(width: max(4, geo.size.width * CGFloat(uses) / CGFloat(most)))
  116                  .frame(height: 5)
  117                  Text("\(uses)×").font(.geist(11)).foregroundStyle(Palette.muted).frame(width: 30, alignment: .trailing)
  120          .padding(14)
  121          .background(RoundedRectangle(cornerRadius: 14).fill(Palette.surface))
  122          .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
  125      private var empty: some View {
  126          VStack(spacing: 14) {
  127              HugeIcon("hi-dictionary", size: 40)
  128                  .foregroundStyle(Palette.accentText)
  129                  .frame(width: 96, height: 96)
  130                  .background(Circle().fill(Palette.accentSoft))
  131              Text("Teach Sayd your words").font(.serif(30))
  132              Text("Add names, brands and terms. Type the word the way it should look, and how speech gets it wrong if you know.")
  133                  .font(.geist(13))
  134                  .foregroundStyle(Palette.muted)
  135                  .multilineTextAlignment(.center)
  136                  .frame(maxWidth: 420)
  137              Button("Add your first word") { wordFocused = true }
  138                  .buttonStyle(PrimaryButton(color: Palette.ink, text: Palette.bg))
  140          .frame(maxWidth: .infinity, maxHeight: .infinity)
  141          .background(RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
  142          .padding(.bottom, 24)
