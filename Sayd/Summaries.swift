import AppKit
import SwiftUI

// AI summary, a Pro feature (decided 4 Nov 2026):
// 1. "Your week in brief" on Progress: what the week was about, its main topics,
//    and the things you said you'd do, which you can tick off.
// 2. "Summarize" on a long dictation in History: two or three bullet points.
// Both use the same AI as the writing styles (cloud when Fast is on, otherwise this Mac).
// Summaries are saved only on this Mac.

// MARK: - Model

struct WeekSummary: Codable, Equatable {
    var summary: String
    var topics: [String]
    var todos: [String]
    var done: Set<Int> = []
    var dictations: Int
    var madeInCloud: Bool
    var madeAt = Date()
}

@MainActor
enum Summaries {
    // Weekly summaries, keyed by the Monday of the week.
    static func key(for monday: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        return "weekSummary." + f.string(from: monday)
    }

    static func load(_ key: String) -> WeekSummary? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(WeekSummary.self, from: $0) }
    }

    static func save(_ summary: WeekSummary, key: String) {
        UserDefaults.standard.set(try? JSONEncoder().encode(summary), forKey: key)
    }

    // Note summaries, keyed by the dictation's id. Only the newest 200 are kept.
    private static let notesKey = "noteSummaries"

    static func note(_ id: UUID) -> [String]? {
        notes()[id.uuidString]?.bullets
    }

    static func saveNote(_ bullets: [String], for id: UUID) {
        var all = notes()
        all[id.uuidString] = StoredNote(bullets: bullets, date: Date())
        if all.count > 200 {
            for old in all.sorted(by: { $0.value.date < $1.value.date }).prefix(all.count - 200) {
                all[old.key] = nil
            }
        }
        UserDefaults.standard.set(try? JSONEncoder().encode(all), forKey: notesKey)
    }

    private struct StoredNote: Codable {
        var bullets: [String]
        var date: Date
    }

    private static func notes() -> [String: StoredNote] {
        UserDefaults.standard.data(forKey: notesKey)
            .flatMap { try? JSONDecoder().decode([String: StoredNote].self, from: $0) } ?? [:]
    }

    // MARK: Asking the AI

    private static let weekInstructions = """
    You summarise one week of a person's own dictated messages and notes, written to them in the second person ("You ...").
    Be specific: name the projects, people, places and apps that appear. Never invent anything that is not in the text.
    Plain English. No em dashes, no semicolons, no markdown, no headings, no bold.
    Reply in exactly this format and nothing else:
    SUMMARY: two or three sentences on what the week was mostly about.
    TOPICS: up to five short topics, separated by commas.
    TODO:
    - up to five things the person said they would do, need to do, or asked someone else to do, each starting with a verb
    If there are no to-dos, write TODO: none
    """

    private static let noteInstructions = """
    You summarise one dictated note or message for the person who said it.
    Reply with one to three short bullet points, each on its own line starting with "- ".
    Keep names, numbers and dates exactly as written. Never add anything that is not in the text.
    Plain English. No em dashes, no semicolons, no markdown, no headings.
    """

    static func makeWeek(_ entries: [HistoryEntry], state: AppState) async throws -> WeekSummary {
        let budget = state.aiWordBudget
        let perEntry = 140
        var lines: [String] = []
        var used = 0
        let day = DateFormatter()
        day.dateFormat = "EEE"
        // Newest first, so a busy week keeps its latest dictations, then put back in order.
        for entry in entries.sorted(by: { $0.date > $1.date }) {
            let words = entry.cleaned.split(whereSeparator: \.isWhitespace)
            guard words.count >= 3 else { continue }
            let text = words.prefix(perEntry).joined(separator: " ")
            let count = min(words.count, perEntry)
            if used + count > budget { break }
            used += count
            lines.append("[\(day.string(from: entry.date)), \(entry.appName ?? "an app")] \(text)")
        }
        let prompt = "Here are this week's dictations, one per line:\n\n" + lines.reversed().joined(separator: "\n")
        Telemetry.count("feature", "summary_week")
        let reply = try await state.askAI(instructions: weekInstructions, prompt: prompt,
                                          maxTokens: 900, timeout: state.aiRunsInCloud ? 25 : 40)
        var result = parseWeek(reply)
        result.dictations = entries.count
        result.madeInCloud = state.aiRunsInCloud
        return result
    }

    static func makeNote(_ entry: HistoryEntry, state: AppState) async throws -> [String] {
        let words = entry.cleaned.split(whereSeparator: \.isWhitespace)
        let text = words.prefix(state.aiWordBudget).joined(separator: " ")
        Telemetry.count("feature", "summary_note")
        let reply = try await state.askAI(instructions: noteInstructions, prompt: "<note>\n\(text)\n</note>",
                                          maxTokens: 500, timeout: state.aiRunsInCloud ? 15 : 25)
        let bullets = reply.split(whereSeparator: \.isNewline)
            .map { cleanLine(String($0)) }
            .filter { !$0.isEmpty }
        return Array((bullets.isEmpty ? [cleanLine(reply)] : bullets).prefix(3))
    }

    /// Reads the SUMMARY / TOPICS / TODO reply. Anything unexpected becomes the summary itself.
    static func parseWeek(_ reply: String) -> WeekSummary {
        var summary = ""
        var topics: [String] = []
        var todos: [String] = []
        var inTodos = false
        for raw in reply.split(whereSeparator: \.isNewline) {
            let line = raw.trimmingCharacters(in: .whitespaces)
            let upper = line.uppercased()
            if upper.hasPrefix("SUMMARY:") {
                summary = String(line.dropFirst(8)).trimmingCharacters(in: .whitespaces)
                inTodos = false
            } else if upper.hasPrefix("TOPICS:") {
                topics = line.dropFirst(7).split(separator: ",")
                    .map { cleanLine(String($0)) }
                    .filter { !$0.isEmpty && $0.lowercased() != "none" }
                inTodos = false
            } else if upper.hasPrefix("TODO") {
                inTodos = true
                let rest = line.split(separator: ":", maxSplits: 1).dropFirst().first.map(String.init) ?? ""
                let item = cleanLine(rest)
                if !item.isEmpty, item.lowercased() != "none" { todos.append(item) }
            } else if inTodos {
                let item = cleanLine(line)
                if !item.isEmpty, item.lowercased() != "none" { todos.append(item) }
            } else if summary.isEmpty == false && topics.isEmpty {
                summary += " " + line
            }
        }
        if summary.isEmpty { summary = cleanLine(reply) }
        return WeekSummary(summary: summary, topics: Array(topics.prefix(5)), todos: Array(todos.prefix(5)),
                           dictations: 0, madeInCloud: false)
    }

    /// Drops list markers, quotes and stray markdown, and starts with a capital letter.
    private static func cleanLine(_ text: String) -> String {
        var line = text.trimmingCharacters(in: .whitespaces)
        while let first = line.first, "-*•·".contains(first) {
            line.removeFirst()
            line = line.trimmingCharacters(in: .whitespaces)
        }
        // "1." or "2)" list numbers, but not numbers that belong to the text.
        if let range = line.range(of: #"^\d{1,2}[.)]\s+"#, options: .regularExpression) {
            line.removeSubrange(range)
        }
        line = line.replacingOccurrences(of: "**", with: "")
            .replacingOccurrences(of: "\u{2014}", with: ", ")
            .trimmingCharacters(in: CharacterSet(charactersIn: " \"'"))
        if let first = line.first { line = first.uppercased() + line.dropFirst() }
        return line
    }
}

// MARK: - Progress: your week in brief

struct WeekSummaryCard: View {
    @ObservedObject var state: AppState
    let entries: [HistoryEntry]
    let monday: Date
    let isThisWeek: Bool
    var weeksAgo = 0

    @State private var summary: WeekSummary?
    @State private var working = false
    @State private var error: String?

    private var key: String { Summaries.key(for: monday) }
    private var enough: Bool { entries.count >= 3 }
    private var isPro: Bool { Account.shared.isPro }

    var body: some View {
        Card(padding: 20) {
            VStack(alignment: .leading, spacing: 14) {
                header
                if !isPro {
                    locked
                } else if working {
                    loading
                } else if let summary {
                    result(summary)
                } else if let error {
                    failed(error)
                } else if !enough {
                    note(isThisWeek ? "Dictate a few more times this week, then Sayd can sum it up."
                                    : "Not enough dictations that week to sum up.")
                } else {
                    start
                }
            }
            .animation(.spring(duration: 0.4, bounce: 0.15), value: summary)
            .animation(.spring(duration: 0.4, bounce: 0.15), value: working)
        }
        .onAppear(perform: reload)
        .onChange(of: monday) { _, _ in reload() }
    }

    private func reload() {
        summary = Summaries.load(key)
        error = nil
        working = false
    }

    private var header: some View {
        HStack(spacing: 10) {
            HugeIcon("hi-note", size: 16)
                .foregroundStyle(Palette.accentText)
                .frame(width: 28, height: 28)
                .background(RoundedRectangle(cornerRadius: 8).fill(Palette.accentSoft))
            Text(isThisWeek ? "Your week in brief" : "That week in brief").font(.geist(14, .semibold))
            ProBadge()
            Spacer()
            if isPro, let summary, !working {
                if entries.count > summary.dictations {
                    Text("\(entries.count - summary.dictations) new since")
                        .font(.geist(12))
                        .foregroundStyle(Palette.muted)
                }
                Button { copy(summary) } label: {
                    HStack(spacing: 6) { HugeIcon("hi-copy", size: 14); Text("Copy") }
                }
                .buttonStyle(SecondaryButton())
                Button { state.share(.brief, weeksAgo: weeksAgo) } label: {
                    HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Share") }
                }
                .buttonStyle(SecondaryButton())
                .tip("Share it as an image. Your to-dos stay off unless you add them")
                Button { make() } label: {
                    HStack(spacing: 6) { HugeIcon("hi-refresh", size: 14); Text("Refresh") }
                }
                .buttonStyle(SecondaryButton())
                .tip("Write it again with your latest dictations")
            }
        }
    }

    private var locked: some View {
        HStack(spacing: 14) {
            Text("Pro reads your week and sums it up: what it was about, the main topics, and the things you said you'd do.")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 12)
            Button("See Pro") { state.openSettings(.account) }
                .buttonStyle(SecondaryButton())
        }
    }

    private var start: some View {
        HStack(spacing: 14) {
            Text("\(entries.count) dictations \(isThisWeek ? "so far this week" : "that week"). Sayd reads them and writes a short summary with your to-dos.")
                .font(.geist(13))
                .foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 12)
            Button { make() } label: {
                HStack(spacing: 6) { HugeIcon("hi-sparkles", size: 14); Text(isThisWeek ? "Sum up my week" : "Sum up that week") }
            }
            .buttonStyle(PrimaryButton())
            .disabled(!state.aiAvailable)
        }
    }

    private var loading: some View {
        HStack(spacing: 10) {
            Spinner(color: Palette.accentText)
            Text("Reading \(entries.count) dictations").font(.geist(13)).foregroundStyle(Palette.muted)
        }
        .frame(height: 36)
    }

    private func failed(_ message: String) -> some View {
        HStack(spacing: 10) {
            HugeIcon("hi-info", size: 15).foregroundStyle(Palette.warnText)
            Text(message).font(.geist(13)).foregroundStyle(Palette.muted)
            Spacer()
            Button("Try again") { make() }.buttonStyle(SecondaryButton())
        }
    }

    private func note(_ text: String) -> some View {
        Text(text).font(.geist(13)).foregroundStyle(Palette.muted)
    }

    private func result(_ s: WeekSummary) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(s.summary)
                .font(.geist(15))
                .lineSpacing(4)
                .textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
            if !s.topics.isEmpty {
                HStack(spacing: 6) {
                    ForEach(s.topics, id: \.self) { topic in
                        Text(topic)
                            .font(.geist(12, .semibold))
                            .lineLimit(1)
                            .padding(.horizontal, 10)
                            .frame(height: 26)
                            .background(Capsule().fill(Palette.sunken))
                    }
                }
            }
            if !s.todos.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    SectionLabel(text: "You said you'd").padding(.bottom, 4)
                    ForEach(Array(s.todos.enumerated()), id: \.offset) { index, todo in
                        todoRow(index, todo, done: s.done.contains(index))
                    }
                }
            }
            Text(s.madeInCloud ? "Written by your cloud model. Only the text was sent, and nothing was kept."
                               : "Written on this Mac. Nothing left your Mac.")
                .font(.geist(11.5))
                .foregroundStyle(Palette.muted)
        }
    }

    private func todoRow(_ index: Int, _ text: String, done: Bool) -> some View {
        Button {
            guard var current = summary else { return }
            if current.done.contains(index) { current.done.remove(index) } else { current.done.insert(index) }
            withAnimation(.snappy(duration: 0.2)) { summary = current }
            Summaries.save(current, key: key)
        } label: {
            HStack(alignment: .top, spacing: 10) {
                ZStack {
                    RoundedRectangle(cornerRadius: 6)
                        .strokeBorder(done ? Palette.accent : Palette.line, lineWidth: 1.5)
                        .background(RoundedRectangle(cornerRadius: 6).fill(done ? Palette.accent : .clear))
                    if done { HugeIcon("hi-check", size: 11).foregroundStyle(Palette.onAccent) }
                }
                .frame(width: 18, height: 18)
                .padding(.top, 1)
                Text(text)
                    .font(.geist(13))
                    .strikethrough(done)
                    .foregroundStyle(done ? Palette.muted : Palette.ink)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.vertical, 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }

    private func make() {
        guard !working else { return }
        working = true
        error = nil
        Task {
            do {
                var made = try await Summaries.makeWeek(entries, state: state)
                if let old = summary, old.todos == made.todos { made.done = old.done }
                Summaries.save(made, key: key)
                summary = made
            } catch {
                debugLog("Sayd summary: week summary failed:", error)
                self.error = state.aiAvailable
                    ? "Couldn't write the summary this time."
                    : "Summaries need an AI model. Set one up in AI and privacy."
            }
            working = false
        }
    }

    private func copy(_ s: WeekSummary) {
        var text = s.summary
        if !s.topics.isEmpty { text += "\n\nTopics: " + s.topics.joined(separator: ", ") }
        if !s.todos.isEmpty { text += "\n\nTo do:\n" + s.todos.map { "- " + $0 }.joined(separator: "\n") }
        state.copy(text)
        state.flash("Summary copied")
    }
}

// MARK: - History: summarise one long dictation

struct NoteSummaryView: View {
    @ObservedObject var state: AppState
    let entry: HistoryEntry

    @State private var bullets: [String]?
    @State private var working = false
    @State private var failed = false

    /// Short dictations don't need a summary.
    static func worthIt(_ entry: HistoryEntry) -> Bool { Stats.words(entry.cleaned) >= 60 }

    var body: some View {
        Group {
            if let bullets {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        HugeIcon("hi-sparkles", size: 13).foregroundStyle(Palette.accentText)
                        Text("In short").font(.geist(12, .semibold)).foregroundStyle(Palette.accentText)
                    }
                    ForEach(bullets, id: \.self) { bullet in
                        HStack(alignment: .top, spacing: 8) {
                            Circle().fill(Palette.accent).frame(width: 5, height: 5).padding(.top, 7)
                            Text(bullet)
                                .font(.geist(13))
                                .textSelection(.enabled)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14).fill(Palette.accentSoft.opacity(0.5)))
                .transition(.opacity.combined(with: .offset(y: 6)))
            } else {
                HStack(spacing: 10) {
                    Button {
                        if Account.shared.isPro { make() } else { state.openSettings(.account) }
                    } label: {
                        HStack(spacing: 7) {
                            if working { Spinner(size: 14, color: Palette.accentText) } else { HugeIcon("hi-sparkles", size: 15) }
                            Text(working ? "Summarizing" : "Summarize")
                        }
                    }
                    .buttonStyle(SecondaryButton())
                    .disabled(working)
                    if !Account.shared.isPro { ProBadge() }
                    if failed {
                        Text("Couldn't summarize this time.").font(.geist(12)).foregroundStyle(Palette.warnText)
                    }
                    Spacer()
                }
            }
        }
        .animation(.spring(duration: 0.35, bounce: 0.15), value: bullets)
        .onAppear { bullets = Summaries.note(entry.id) }
        .onChange(of: entry.id) { _, id in
            bullets = Summaries.note(id)
            working = false
            failed = false
        }
    }

    private func make() {
        working = true
        failed = false
        let id = entry.id
        Task {
            do {
                let made = try await Summaries.makeNote(entry, state: state)
                Summaries.saveNote(made, for: id)
                if entry.id == id { bullets = made }
            } catch {
                debugLog("Sayd summary: note summary failed:", error)
                failed = true
            }
            working = false
        }
    }
}
