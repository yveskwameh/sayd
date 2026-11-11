import AppKit
import SwiftUI

/// Dictionary: names, brands and words Sayd should always spell right.
struct DictionaryScreen: View {
    @ObservedObject var state: AppState
    @State private var word = ""
    @State private var heardAs = ""
    @State private var query = ""
    @FocusState private var wordFocused: Bool
    /// How many past dictations used each word (lowercased), counted off the main thread whenever History or the
    /// Dictionary changes. Counting inside the sort read the whole history thousands of times per redraw and froze
    /// the window (Sentry SAYD-MAC-4, 11 Nov 2026).
    @State private var uses: [String: Int] = [:]

    private var shown: [DictionaryEntry] {
        let list = query.isEmpty ? state.dictionary : state.dictionary.filter {
            $0.word.localizedCaseInsensitiveContains(query) || $0.heardAs.contains { $0.localizedCaseInsensitiveContains(query) }
        }
        return list.sorted { (uses[$0.word.lowercased()] ?? 0) > (uses[$1.word.lowercased()] ?? 0) }
    }

    /// Changes when a dictation or a word is added or removed.
    private var usageKey: String {
        "\(state.history.count)-\(state.history.first?.id.uuidString ?? "")-\(state.dictionary.map(\.word).joined(separator: "|"))"
    }

    private func countUses() async {
        let texts = state.history.map(\.cleaned)
        let words = Set(state.dictionary.map { $0.word.lowercased() })
        let counted = await Task.detached(priority: .utility) { () -> [String: Int] in
            var result: [String: Int] = [:]
            for word in words where !word.isEmpty {
                result[word] = texts.reduce(0) { $0 + ($1.range(of: word, options: [.caseInsensitive, .diacriticInsensitive]) == nil ? 0 : 1) }
            }
            return result
        }.value
        uses = counted
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack(alignment: .lastTextBaseline) {
                Text("Dictionary").font(.serif(34)).tracking(-0.8)
                Spacer()
                if Account.shared.isPro {
                    HStack(spacing: 8) {
                        Text("Learn my words").font(.geist(13, .medium)).foregroundStyle(Palette.muted)
                        SaydSwitch(isOn: $state.learningWords)
                    }
                    .tip("Sayd adds names and words you use often, from your dictations on this Mac")
                    .padding(.trailing, 6)
                }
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

            if !state.foundWords.isEmpty && !(Account.shared.isPro && state.learningWords) {
                FoundWordsCard(state: state)
                    .transition(.opacity.combined(with: .offset(y: -6)))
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
        .onAppear { state.learnWords(force: true) }
        .task(id: usageKey) { await countUses() }
        .animation(.spring(duration: 0.4, bounce: 0.15), value: state.foundWords)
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
        let uses = self.uses[entry.word.lowercased()] ?? 0
        let most = max(self.uses.values.max() ?? 1, 1)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Text(String(entry.word.prefix(1)).uppercased())
                    .font(.serif(17))
                    .foregroundStyle(Palette.accentText)
                    .frame(width: 32, height: 32)
                    .background(RoundedRectangle(cornerRadius: 9).fill(Palette.accentSoft))
                VStack(alignment: .leading, spacing: 1) {
                    Text(entry.word).font(.geist(14, .semibold)).lineLimit(1)
                    Text(entry.heardAs.isEmpty ? (entry.learned == true ? "Learned from your dictations" : "Always spelled this way")
                                               : "Fixes " + entry.heardAs.joined(separator: ", "))
                        .font(.geist(11))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
                if entry.learned == true {
                    HugeIcon("hi-sparkles", size: 13).foregroundStyle(Palette.accentText).tip("Sayd learned this word")
                }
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


/// What Sayd found in your dictations. Free: the words with the Pro chip and See Pro.
/// Pro with learning switched off: tap a word to add it, or turn learning on.
private struct FoundWordsCard: View {
    @ObservedObject var state: AppState
    private var isPro: Bool { Account.shared.isPro }

    var body: some View {
        HStack(alignment: .center, spacing: 16) {
            HugeIcon("hi-sparkles", size: 18)
                .foregroundStyle(Palette.accentText)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 11).fill(Palette.accentSoft))
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Text(title).font(.geist(14, .semibold))
                    if !isPro { ProBadge() }
                }
                Text(isPro ? "Tap a word to add it, or let Sayd add words like these by itself."
                           : "With Pro, your Dictionary fills itself with the names and words you use, so they're always spelled right.")
                    .font(.geist(12.5))
                    .foregroundStyle(Palette.muted)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 6) {
                    ForEach(state.foundWords.prefix(6)) { found in chip(found) }
                    if state.foundWords.count > 6 {
                        Text("+\(state.foundWords.count - 6) more").font(.geist(12)).foregroundStyle(Palette.muted)
                    }
                }
            }
            Spacer(minLength: 12)
            Button(isPro ? "Turn on learning" : "See Pro") {
                if isPro { state.learningWords = true } else { state.openSettings(.account) }
            }
            .buttonStyle(SecondaryButton())
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
    }

    private var title: String {
        let count = state.foundWords.count
        return count == 1 ? "Sayd found a word you use often" : "Sayd found \(count) words you use often"
    }

    @ViewBuilder
    private func chip(_ found: WordLearner.Found) -> some View {
        let label = HStack(spacing: 5) {
            if isPro { HugeIcon("hi-plus", size: 11) }
            Text(found.word).font(.geist(12, .semibold)).lineLimit(1)
            Text("\(found.uses)×").font(.geist(11)).foregroundStyle(Palette.muted)
        }
        .padding(.horizontal, 10)
        .frame(height: 26)
        .background(Capsule().fill(Palette.sunken))
        if isPro {
            Button { state.addWord(found.word, heardAs: ""); state.foundWords.removeAll { $0.id == found.id } } label: { label }
                .buttonStyle(.pointer)
                .tip("Add \(found.word)")
        } else {
            label
        }
    }
}


// The Dictionary fills itself (Pro, Yves 9 Nov 2026): Sayd reads your past dictations on this Mac, finds the names,
// brands and words you use often that a spell checker doesn't know (or that are written in a special way, like
// "iPhone" or "B2B"), and adds them to your Dictionary so they're always spelled right and the AI knows them.
// Nothing leaves this Mac. A word you remove is never learned again.
// Free users see what Sayd found, with the Pro chip.

@MainActor
enum WordLearner {
    /// A word has to show up in this many dictations, on at least this many days, before Sayd learns it.
    nonisolated static let minDictations = 3
    nonisolated static let minDays = 2
    /// At most this many new words in one go, so the Dictionary never fills with a surprise.
    static let maxPerPass = 5

    struct Found: Identifiable, Hashable {
        var word: String
        var uses: Int
        var id: String { word.lowercased() }
    }

    /// Learning is on unless the person switches it off on the Dictionary page.
    static var isOn: Bool {
        get { UserDefaults.standard.object(forKey: "learnWords") as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: "learnWords") }
    }

    /// Words removed from the Dictionary (lowercased). Sayd never learns these again.
    static var dismissed: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: "learnDismissed") ?? []) }
        set { UserDefaults.standard.set(Array(newValue).sorted(), forKey: "learnDismissed") }
    }

    static func dismiss(_ word: String) {
        var all = dismissed
        all.insert(word.lowercased())
        dismissed = all
    }

    /// Unknown words that are normal speech, not names: Pidgin words and sounds. Pidgin dictations are skipped too.
    private static let ignore: Set<String> = [
        "abeg", "wetin", "dey", "una", "wahala", "sabi", "sef", "abi", "sha", "jare", "oya", "comot", "pikin", "ehn",
        "ehen", "dem", "wey", "shey", "nawa", "omo", "chai", "haba", "kuku", "biko", "ngwa", "gbam", "ehh", "ahn",
        "hmm", "mmm", "uhm", "umm", "erm", "uhh", "ahh", "ohh", "okk", "yeah", "yep", "nope", "gonna", "wanna", "gotta",
        "kinda", "sorta", "lemme", "gimme", "dunno", "ain't", "y'all",
    ]


    private struct Tally {
        var dictations = 0
        var days = Set<Date>()
        var forms: [String: Int] = [:]
        var midForms: [String: Int] = [:]
    }

    /// The words Sayd would learn, most used first. Reads up to the newest 2,000 dictations from the last 120 days.
    /// The counting runs off the main thread and the spelling check uses the spell checker's own background request,
    /// so the window never waits for either (Sentry SAYD-MAC-6, 11 Nov 2026: the old version froze the Dictionary page).
    static func candidates(history: [HistoryEntry], dictionary: [DictionaryEntry]) async -> [Found] {
        let known = Set(dictionary.map { $0.word.lowercased() } + dictionary.flatMap { $0.heardAs.map { $0.lowercased() } })
        let skip = dismissed.union(known).union(ignore)
        let since = Date().addingTimeInterval(-120 * 86_400)
        let texts = history.prefix(2_000).filter { $0.date >= since && $0.mode != .pidgin }.map { ($0.cleaned, $0.date) }
        let pool = await Task.detached(priority: .utility) { tally(texts, skip: skip) }.value
        let unknown = await misspelled(pool.map(\.word))
        return pool.filter { special($0.word) || unknown.contains($0.word) }
            .sorted { $0.uses == $1.uses ? $0.word < $1.word : $0.uses > $1.uses }
    }

    /// Words seen often enough, in the spelling used mid-sentence. Pure counting, safe on any thread.
    nonisolated private static func tally(_ texts: [(String, Date)], skip: Set<String>) -> [Found] {
        // Words in the dictations that could be names: letters and digits, with ' or - inside.
        guard let token = try? NSRegularExpression(pattern: #"[\p{L}][\p{L}\p{N}'’-]*[\p{L}\p{N}]"#) else { return [] }
        let calendar = Calendar.current
        var tallies: [String: Tally] = [:]

        for (cleaned, date) in texts {
            let text = cleaned as NSString
            var seen = Set<String>()
            for match in token.matches(in: cleaned, range: NSRange(location: 0, length: text.length)) {
                let form = text.substring(with: match.range)
                guard form.count >= 3, !partOfAddress(text, match.range) else { continue }
                let key = form.lowercased()
                guard !skip.contains(key) else { continue }
                var tally = tallies[key] ?? Tally()
                tally.forms[form, default: 0] += 1
                if !startsSentence(text, at: match.range.location) { tally.midForms[form, default: 0] += 1 }
                if seen.insert(key).inserted {
                    tally.dictations += 1
                    tally.days.insert(calendar.startOfDay(for: date))
                }
                tallies[key] = tally
            }
        }

        var found: [Found] = []
        for (_, tally) in tallies where tally.dictations >= minDictations && tally.days.count >= minDays {
            // The spelling used in the middle of sentences, where a capital letter means a name.
            let pool = tally.midForms.isEmpty ? tally.forms : tally.midForms
            guard let form = pool.max(by: { $0.value == $1.value ? $0.key > $1.key : $0.value < $1.value })?.key else { continue }
            found.append(Found(word: form, uses: tally.dictations))
        }
        return found
    }

    /// The words the English spell checker doesn't know. Uses the spell checker's background request, so the main
    /// thread never waits for the spelling service.
    private static func misspelled(_ words: [String]) async -> Set<String> {
        guard !words.isEmpty else { return [] }
        let text = words.joined(separator: "\n")
        // Where each word starts, to match a misspelling back to its word.
        var starts: [Int] = []
        var offset = 0
        for word in words { starts.append(offset); offset += (word as NSString).length + 1 }
        let length = (text as NSString).length
        return await withCheckedContinuation { continuation in
            let options: [NSSpellChecker.OptionKey: Any] = [.orthography: NSOrthography.defaultOrthography(forLanguage: "en")]
            NSSpellChecker.shared.requestChecking(
                of: text, range: NSRange(location: 0, length: length),
                types: NSTextCheckingResult.CheckingType.spelling.rawValue, options: options, inSpellDocumentWithTag: 0
            ) { _, results, _, _ in
                var out = Set<String>()
                for result in results where result.resultType == .spelling {
                    // The last word starting at or before the misspelling.
                    var low = 0, high = starts.count - 1
                    while low < high {
                        let mid = (low + high + 1) / 2
                        if starts[mid] <= result.range.location { low = mid } else { high = mid - 1 }
                    }
                    out.insert(words[low])
                }
                continuation.resume(returning: out)
            }
        }
    }

    /// "iPhone", "B2B", "McDonald": capitals or digits inside a word mean it's written a special way.
    private static func special(_ word: String) -> Bool {
        let rest = word.dropFirst()
        return rest.contains(where: \.isUppercase) && rest.contains(where: \.isLowercase)
            || (word.contains(where: \.isNumber) && word.contains(where: \.isLetter))
    }

    /// True at the start of the text, a line or a sentence, where every word starts with a capital letter.
    nonisolated private static func startsSentence(_ text: NSString, at location: Int) -> Bool {
        var index = location - 1
        while index >= 0 {
            let char = text.character(at: index)
            if let scalar = Unicode.Scalar(char), CharacterSet.whitespaces.contains(scalar) || char == 0x22 || char == 0x201C || char == 0x28 {
                index -= 1
                continue
            }
            // . ! ? : new line, or a list marker at the start of a line.
            return [0x2E, 0x21, 0x3F, 0x3A, 0x0A, 0x0D, 0x2D, 0x2022].contains(char)
        }
        return true
    }

    /// Skips the pieces of web and email addresses ("getsayd.xyz", "hello@getsayd.xyz").
    nonisolated private static func partOfAddress(_ text: NSString, _ range: NSRange) -> Bool {
        let before = range.location > 0 ? text.character(at: range.location - 1) : 0
        let end = range.location + range.length
        let after = end < text.length ? text.character(at: end) : 0
        let afterNext = end + 1 < text.length ? text.character(at: end + 1) : 0
        if before == 0x40 || after == 0x40 || before == 0x2F || after == 0x2F { return true }
        if after == 0x2E, let scalar = Unicode.Scalar(afterNext), CharacterSet.letters.contains(scalar) { return true }
        if before == 0x2E, range.location >= 2, let scalar = Unicode.Scalar(text.character(at: range.location - 2)),
           CharacterSet.letters.contains(scalar) { return true }
        return false
    }
}
