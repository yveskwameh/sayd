import Foundation

/// One dictation, from recording to finished text, in the same order as the Mac, Windows and Android (Dictation.kt):
/// Whisper through Sayd's server, Instant cleanup, then the style through the server.
/// If the style fails or Free's Pro words are used up, the Instant version is used, so nothing is lost.
enum Dictation {
    struct Result { let raw: String; let text: String; let mode: String; let engine: String; let note: String? }
    struct NothingHeard: Error {}

    /// With no speech in it, Whisper tends to hand back its spelling hint ("Sayd.", "Names and terms: Sayd.").
    static func echoesHint(_ raw: String, _ dictionary: [String]) -> Bool {
        func words(_ s: String) -> [String] {
            s.lowercased().split { !($0.isLetter || $0.isNumber || $0 == "'") }.map(String.init)
        }
        let said = words(raw)
        if said.isEmpty || said.count > 12 { return false }
        let hint = Set(["names", "and", "terms", "sayd"] + dictionary.flatMap(words))
        return said.allSatisfy { hint.contains($0) }
    }

    static func clean(_ raw: String) -> String {
        TextCleaner.clean(raw, options: CleanupOptions(), dictionary: Store.dictionaryEntries)
    }

    @MainActor
    static func run(_ wav: Data, app: String?) async throws -> Result {
        let id = UUID().uuidString
        if Account.shared.limitReached {
            throw ApiError(status: 402, code: "weekly_limit", message: "This week's cloud words are used up. They come back on Monday.")
        }
        let raw = try await Api.transcribe(wav, dictationId: id, vocabulary: Store.dictionary).trimmingCharacters(in: .whitespacesAndNewlines)
        var text = clean(raw)
        if text.trimmingCharacters(in: .whitespaces).isEmpty || echoesHint(raw, Store.dictionary) { throw NothingHeard() }

        var mode = Store.styleFor(app)
        var engine = "Instant"
        var note: String?
        if mode != "instant" {
            do {
                text = TextCleaner.tidy(try await Writer.rewrite(text, mode: mode, dictationId: id))
                engine = "Sayd cloud"
            } catch let e as ApiError where e.code == "taste_used" {
                note = "Pro words used until Monday, so Sayd used Instant."
                if mode == "structure" { text = TextCleaner.paragraphs(text) }
                mode = "instant"
            } catch {
                note = "The \(Writer.shortTitle(mode)) style didn't go through, so Sayd used Instant."
                if mode == "structure" { text = TextCleaner.paragraphs(text) }
                mode = "instant"
            }
        }
        return Result(raw: raw, text: text, mode: mode, engine: engine, note: note)
    }

    /// Writes the same words again in another style (the talk screen's style pill).
    @MainActor
    static func restyle(_ raw: String, mode: String) async -> Result {
        let cleaned = clean(raw)
        if mode == "instant" { return Result(raw: raw, text: cleaned, mode: "instant", engine: "Instant", note: nil) }
        let fallback = mode == "structure" ? TextCleaner.paragraphs(cleaned) : cleaned
        if !Account.shared.allows(mode) {
            return Result(raw: raw, text: fallback, mode: "instant", engine: "Instant", note: "\(Writer.shortTitle(mode)) is part of Pro, so Sayd used Instant.")
        }
        do {
            let text = TextCleaner.tidy(try await Writer.rewrite(cleaned, mode: mode, dictationId: UUID().uuidString))
            return Result(raw: raw, text: text, mode: mode, engine: "Sayd cloud", note: nil)
        } catch {
            return Result(raw: raw, text: fallback, mode: "instant", engine: "Instant", note: "The \(Writer.shortTitle(mode)) style didn't go through, so Sayd used Instant.")
        }
    }
}

/// The cloud styles, the same prompt as Android's Writer.kt and the Mac's AIWriter (instructions from WritingMode).
enum Writer {
    static let modes = ["polish", "instant", "structure", "pidgin"]
    static func title(_ m: String) -> String { WritingMode(rawValue: m)?.title ?? "Instant" }
    static func shortTitle(_ m: String) -> String { m == "pidgin" ? "Pidgin" : title(m) }
    static func summary(_ m: String) -> String { WritingMode(rawValue: m)?.summary ?? "" }

    @MainActor
    static func rewrite(_ text: String, mode: String, dictationId: String) async throws -> String {
        guard let wm = WritingMode(rawValue: mode), wm.usesAI else { return text }
        let words = text.split(whereSeparator: \.isWhitespace).count
        if words > 1200 { throw ApiError(status: 0, code: "too_long", message: "Too long to polish") }
        let rich = wm == .pidgin && Account.shared.richPidgin
        let system = rich ? WritingMode.richPidginInstructions : wm.instructions
        var prompt = (rich ? WritingMode.richPidginReminder : wm.taskReminder) + "\nDo not add emoji."
        let vocab = Store.dictionary.prefix(40)
        if !vocab.isEmpty {
            prompt += "\nThe speaker uses these names and words. When a word in the text sounds like one of them and the context fits, use this exact spelling: " + vocab.joined(separator: "; ") + "."
        }
        prompt += "\n\n<text>\n" + text + "\n</text>"
        var result = try await Api.chat(instructions: system, prompt: prompt, maxTokens: words * 2 + 400,
                                        timeout: min(20, 5 + Double(words) * 0.025), dictationId: dictationId)
        result = noSemicolons(result).trimmingCharacters(in: .whitespacesAndNewlines)
        let whole = text.trimmingCharacters(in: .whitespaces)
        if !result.isEmpty, whole.hasPrefix("\""), whole.hasSuffix("\"") || whole.hasSuffix("\"."),
           whole.filter({ $0 == "\"" }).count == 2, !result.contains("\""), !result.contains("“") {
            result = "\"" + result.trimmingCharacters(in: CharacterSet(charactersIn: ".")) + "\""
        }
        return result.isEmpty ? text : result
    }

    static func noSemicolons(_ text: String) -> String {
        let t = text.replacingOccurrences(of: " — ", with: ", ").replacingOccurrences(of: "—", with: ", ")
        guard let re = try? NSRegularExpression(pattern: #";(\s+)(\S)"#) else { return t }
        var out = t
        for m in re.matches(in: t, range: NSRange(t.startIndex..., in: t)).reversed() {
            guard let r = Range(m.range, in: t), let s = Range(m.range(at: 1), in: t), let c = Range(m.range(at: 2), in: t) else { continue }
            out.replaceSubrange(r, with: "." + t[s] + t[c].uppercased())
        }
        return out
    }
}
