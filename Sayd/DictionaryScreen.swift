import SwiftUI

/// Dictionary: names, brands and words Sayd should always spell right.
struct DictionaryScreen: View {
    @ObservedObject var state: AppState
    @State private var word = ""
    @State private var heardAs = ""
    @State private var query = ""
    @FocusState private var wordFocused: Bool

    private var shown: [DictionaryEntry] {
        let list = query.isEmpty ? state.dictionary : state.dictionary.filter {
            $0.word.localizedCaseInsensitiveContains(query) || $0.heardAs.contains { $0.localizedCaseInsensitiveContains(query) }
        }
        return list.sorted { usage($0) > usage($1) }
    }

    /// How many past dictations used this word.
    private func usage(_ entry: DictionaryEntry) -> Int {
        state.history.filter { $0.cleaned.localizedCaseInsensitiveContains(entry.word) }.count
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(alignment: .lastTextBaseline) {
                Text("Dictionary").font(.serif(34)).tracking(-0.8)
                Spacer()
                Pill(icon: "hi-dictionary", text: "\(state.dictionary.count) words", iconColor: Palette.accentText)
            }

            HStack(spacing: 8) {
                field(icon: "hi-dictionary", prompt: "Add a name, brand or word", text: $word)
                    .focused($wordFocused)
                field(icon: "hi-mic", prompt: "Sounds like (optional)", text: $heardAs)
                    .frame(width: 260)
                Button("Add", action: add)
                    .buttonStyle(PrimaryButton())
                    .disabled(word.trimmingCharacters(in: .whitespaces).isEmpty)
                    .keyboardShortcut(.defaultAction)
            }

            if state.dictionary.isEmpty {
                empty
            } else {
                HStack {
                    HStack(spacing: 8) {
                        HugeIcon("hi-search", size: 15).foregroundStyle(Palette.muted)
                        TextField("Find a word", text: $query).textFieldStyle(.plain).font(.geist(13))
                    }
                    .padding(.horizontal, 10)
                    .frame(width: 240, height: 32)
                    .background(RoundedRectangle(cornerRadius: 9).fill(Palette.sunken))
                    Spacer()
                    Label { Text("Most used first").font(.geist(12)) } icon: { HugeIcon("hi-chart", size: 14) }
                        .foregroundStyle(Palette.muted)
                }
                SaydScroll {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
                        ForEach(Array(shown.enumerated()), id: \.element.id) { index, entry in
                            card(entry).hoverLift().rise(min(Double(index), 12) * 0.03)
                        }
                    }
                    .padding(.bottom, 24)
                }
            }
        }
        .padding(.top, 28)
        .padding(.horizontal, 40)
    }

    private func field(icon: String, prompt: String, text: Binding<String>) -> some View {
        HStack(spacing: 8) {
            HugeIcon(icon, size: 16).foregroundStyle(Palette.muted)
            TextField(prompt, text: text)
                .textFieldStyle(.plain)
                .font(.geist(14))
                .onSubmit(add)
        }
        .padding(.horizontal, 14)
        .frame(height: 42)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
    }

    private func card(_ entry: DictionaryEntry) -> some View {
        let uses = usage(entry)
        let most = max(shown.map(usage).max() ?? 1, 1)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Text(String(entry.word.prefix(1)).uppercased())
                    .font(.serif(17))
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 32, height: 32)
                    .background(RoundedRectangle(cornerRadius: 9).fill(Palette.accentSoft))
                VStack(alignment: .leading, spacing: 1) {
                    Text(entry.word).font(.geist(14, .semibold)).lineLimit(1)
                    Text(entry.heardAs.isEmpty ? "Always spelled this way" : "Fixes " + entry.heardAs.joined(separator: ", "))
                        .font(.geist(11))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                Button { state.removeWord(entry) } label: {
                    HugeIcon("hi-close", size: 13).foregroundStyle(Palette.muted)
                }
                .buttonStyle(.pointer)
                .tip("Remove \(entry.word)")
            }
            HStack(spacing: 8) {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Palette.sunken)
                        Capsule().fill(Palette.accent).frame(width: max(4, geo.size.width * CGFloat(uses) / CGFloat(most)))
                    }
                }
                .frame(height: 5)
                Text("\(uses)×").font(.geist(11)).foregroundStyle(Palette.muted).frame(width: 30, alignment: .trailing)
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 14).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(Palette.line))
    }

    private var empty: some View {
        VStack(spacing: 14) {
            HugeIcon("hi-dictionary", size: 40)
                .foregroundStyle(Palette.accentText)
                .frame(width: 96, height: 96)
                .background(Circle().fill(Palette.accentSoft))
            Text("Teach Sayd your words").font(.serif(30))
            Text("Add names, brands and terms. Type the word the way it should look, and how speech gets it wrong if you know.")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 420)
            Button("Add your first word") { wordFocused = true }
                .buttonStyle(PrimaryButton(color: Palette.ink, text: Palette.bg))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(RoundedRectangle(cornerRadius: 20).strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
        .padding(.bottom, 24)
    }

    private func add() {
        guard !word.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        state.addWord(word, heardAs: heardAs)
        word = ""
        heardAs = ""
        wordFocused = true
    }
}
