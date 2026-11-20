// Copied from the Mac app (Sayd/TextCleaner.swift on app). Keep it in step with the Mac, Windows and Android.
import Foundation

/// Which instant cleanup rules are switched on. Saved in Settings.
struct CleanupOptions: Codable, Equatable {
    var removeFillers = true
    var removeRepeats = true
    var spokenPunctuation = true
    var scratchThat = true
}

/// The instant cleanup layer: plain rules, no AI, runs in a few milliseconds.
/// Order matters: commands first, then fillers and repeats, then your dictionary, then tidying.
enum TextCleaner {
    static func clean(_ input: String, options: CleanupOptions, dictionary: [DictionaryEntry]) -> String {
        var text = input
        if options.spokenPunctuation { text = applySpokenPunctuation(text) }
        if options.scratchThat { text = applyScratchThat(text) }
        if options.removeFillers { text = removeFillers(text) }
        if options.removeRepeats { text = removeRepeats(text) }
        text = applyDictionary(text, dictionary)
        text = smoothPauses(text)
        if options.removeFillers { text = dropOpeners(text) }
        text = tidy(text)
        if options.removeRepeats { text = removeRepeatedSentences(text) }
        return endWithPunctuation(text)
    }

    // MARK: Instant quality (Yves, 9 Nov 2026, tested on his own dictations)

    /// Speech recognizers write pauses as "...". Before a new sentence ("There shouldn't be... There should not") it
    /// becomes a full stop; inside a sentence ("it comes... it doesn't") a comma; at the very end a full stop.
    static func smoothPauses(_ text: String) -> String {
        // Case matters here (a capital letter starts a new sentence), so this doesn't use `replace`, which ignores case.
        func sub(_ input: String, _ pattern: String, _ template: String) -> String {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { return input }
            return regex.stringByReplacingMatches(in: input, range: NSRange(input.startIndex..., in: input), withTemplate: template)
        }
        // A false start of up to three words before a pause and a new sentence goes ("I just... I think" → "I think").
        var result = sub(text, #"(?<=^|[.!?] |\n)(?:\S+ ){0,2}\S+\s*(?:\.{3}|…)\s+(?=\p{Lu})"#, "")
        result = sub(result, #"\s*(?:\.{3}|…)\s*$"#, ".")
        result = sub(result, #"\s*(?:\.{3}|…)\s+(?=\p{Lu})"#, ". ")
        result = sub(result, #"\s*(?:\.{3}|…)\s*"#, ", ")
        return result
    }

    /// "Alright, so", "Okay so", "Yeah," at the very start of a dictation: openers, not words you meant to write.
    /// Only when more than a few words follow, so "Okay." on its own stays.
    static func dropOpeners(_ text: String) -> String {
        let pattern = #"^\s*(?:(?:alright|all right|okay|ok|so|yeah|well)[,.]?\s+)+(?=(?:\S+\s+){3,}\S)"#
        return replace(text, pattern, with: "", options: [.caseInsensitive])
    }

    /// "It works now. It works now." keeps one. Only the same sentence said twice in a row.
    static func removeRepeatedSentences(_ text: String) -> String {
        let regex = try! NSRegularExpression(pattern: #"[^.!?\n]+[.!?]+"#)
        let ns = text as NSString
        var out = ""
        var last = ""
        var cursor = 0
        for match in regex.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
            let between = ns.substring(with: NSRange(location: cursor, length: match.range.location - cursor))
            let sentence = ns.substring(with: match.range)
            let key = sentence.lowercased().filter { $0.isLetter || $0.isNumber }
            if key == last && !key.isEmpty && !between.contains("\n") {
                cursor = match.range.location + match.range.length
                continue
            }
            out += between + sentence
            last = key
            cursor = match.range.location + match.range.length
        }
        out += ns.substring(from: cursor)
        return replace(out, #"[ \t]{2,}"#, with: " ").trimmingCharacters(in: .whitespaces)
    }

    /// Every dictation ends like a sentence: a full stop when it ends on a word or a comma. Lists and links stay as they are.
    static func endWithPunctuation(_ text: String) -> String {
        var result = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let lastLine = result.split(separator: "\n").last, !lastLine.hasPrefix("- "), !lastLine.hasPrefix("• ") else { return result }
        while result.hasSuffix(",") || result.hasSuffix(" -") { result = String(result.dropLast(result.hasSuffix(",") ? 1 : 2)) }
        guard let last = result.last, last.isLetter || last.isNumber else { return result }
        if let lastWord = result.split(separator: " ").last, lastWord.contains("/") || lastWord.contains("@") || lastWord.contains("://") {
            return result
        }
        return result + "."
    }

    // MARK: Rules

    /// "um", "uh", "erm", "hmm" and friends, with the comma that often follows them.
    static func removeFillers(_ text: String) -> String {
        replace(text, #"\b(?:u+m+|u+h+m*|e+r+m+|hmm+|ahh*)\b[,.]?\s*"#, with: "")
    }

    /// "the the" -> "the", "I just I just" -> "I just". Leaves real doubles like "had had" alone.
    static func removeRepeats(_ text: String) -> String {
        // Only within a sentence: "open Sayd. Sayd is" keeps both (a full stop between them means a new sentence).
        var result = replace(text, #"\b(\w+\s+\w+)(?:,?\s+\1\b)+"#, with: "$1")
        result = replace(result, #"\b(?!(?:had|that|very|no|bye|ha)\b)(\w+)(?:,?\s+\1\b)+"#, with: "$1")
        return result
    }

    /// Spoken commands: "new line", "new paragraph", "full stop", "question mark",
    /// "exclamation mark", and "comma" (but not "a comma" / "the comma").
    static func applySpokenPunctuation(_ text: String) -> String {
        var result = applySpokenSymbols(text)
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bnew paragraph\b[,.]?[ \t]*"#, with: "\n\n")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bnew line\b[,.]?[ \t]*"#, with: "\n")
        result = replace(result, #"[ \t]*[,]?[ \t]*\bfull stop\b[.,]?"#, with: ".")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bquestion mark\b[.,?]?"#, with: "?")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bexclamation (?:mark|point)\b[.,!]?"#, with: "!")
        result = replace(result, #"[ \t]*(?<!\ba |\bthe |\bthis |\bthat )\bcomma\b[.,]?"#, with: ",")
        return result
    }

    /// Web addresses, quotes and brackets said out loud become the real thing (Yves, 11 Nov 2026):
    /// "https colon forward slash getsayd dot xyz slash pricing" is https://getsayd.xyz/pricing,
    /// "quote I'll be late unquote" is "I'll be late", "open bracket draft close bracket" is (draft).
    /// Quotes and brackets change only when both the opening and the closing words were said, so "I want to
    /// quote the price" stays as it is. "dot" joins only before a web ending (com, xyz, io and so on).
    static func applySpokenSymbols(_ text: String) -> String {
        let ending = "(?:com|org|net|io|xyz|co|app|dev|ai|ng|uk|me|so|tv|info|edu|gov)"
        var result = text
        result = replace(result, #"\b(https?)\b[\s,]*(?:colon|:)?[\s,]*(?:(?:(?:two|double)\s+)?(?:forward\s+|back\s+)?slash(?:es)?[\s,.]*(?:(?:then|and)\s+)?)+"#, with: "$1://")
        result = replace(result, #"\bwww\s+dot\s+"#, with: "www.")
        for _ in 0..<3 {
            result = replace(result, #"\b([a-z0-9-]+)\s+dot\s+("# + ending + #")\b"#, with: "$1.$2")
            result = replace(result, #"\b([a-z0-9-]+)\s+dot\s+(?=[a-z0-9-]+\."# + ending + #"\b)"#, with: "$1.")
        }
        // The site name said as separate words right after "https://" ("get sayd dot xyz") is one name.
        for _ in 0..<3 {
            result = replace(result, #"(://(?:[a-z0-9-]+)?)\s+(?=(?:[a-z0-9-]+\s+){0,2}[a-z0-9-]+\."# + ending + #"\b)"#, with: "$1")
        }
        for _ in 0..<4 {
            result = replace(result, #"((?:://|www\.)[^\s,]*|\b[a-z0-9.-]+\."# + ending + #"(?:/[^\s,]*)?)[\s,]+(?:forward\s+)?slash[\s,]+([a-z0-9_-]+)"#, with: "$1/$2")
        }
        result = replace(result, #"\b(?:open quotes?|quote)\b[,.:]?\s+(.+?)[,.]?\s+\b(?:close quotes?|end quotes?|unquote)\b"#, with: "\"$1\"")
        result = replace(result, #"\s*\bopen (?:brackets?|parenthes[ie]s)\b[,.]?\s+(.+?)[,.]?\s+\bclose (?:brackets?|parenthes[ie]s)\b"#, with: " ($1)")
        // No closing word (Yves, 11 Nov 2026): the meaning is still clear. Quotes run to the end of the sentence
        // ("he said quote I'll be late." is he said "I'll be late".), brackets to the end of the clause
        // ("the plan, in brackets draft, is ready" is the plan (draft), is ready). A bare "quote" counts only
        // after a word like said or wrote, so "I want to quote the price" and "the tax bracket" stay as they are.
        // Looser wordings are left to the AI styles, which read the intent.
        // The end of a sentence is a full stop followed by a space or the end, so the dots inside a web address don't end it.
        let sentenceEnd = #"(?=[.!?]?\s*$|[.!?]\s)"#
        result = replace(result, #"\b(said|says|say|wrote|writes|write|called|titled|named|replied|asked|reads|typed?)\b[,:]?\s+(?:open quotes?|quote|in quotes|in quotation marks)\b[,:]?\s+(.+?)"# + sentenceEnd, with: "$1 \"$2\"", options: [.caseInsensitive, .anchorsMatchLines])
        result = replace(result, #"(?<![\w\"])(?:open quotes?|in quotes|in quotation marks)\b[,:]?\s+(.+?)"# + sentenceEnd, with: "\"$1\"", options: [.caseInsensitive, .anchorsMatchLines])
        // "Quote" as the very first word opens a quote too, unless it's the verb ("Quote me on that").
        result = replace(result, #"^\s*quote\b[,:]?\s+(?!(?:me|him|her|them|us|it|this|that|for|from|of|the price)\b)(.+?)"# + sentenceEnd, with: "\"$1\"")
        result = replace(result, #"\s*,?\s*\b(?:open brackets?|open parenthes[ie]s|in brackets|in parenthes[ie]s)\b[,:]?\s+([^.,!?\n]+)"#, with: " ($1)")
        return result
    }

    /// "scratch that" or "delete that" removes the sentence just before it.
    static func applyScratchThat(_ text: String) -> String {
        var result = text
        let pattern = try! NSRegularExpression(pattern: #"\b(?:scratch|delete) that\b[.,!]?"#, options: [.caseInsensitive])
        while let match = pattern.firstMatch(in: result, range: NSRange(result.startIndex..., in: result)),
              let range = Range(match.range, in: result) {
            var before = String(result[..<range.lowerBound])
            let after = String(result[range.upperBound...])

            // Drop trailing spaces and the punctuation that ended the sentence being scratched.
            while let last = before.last, last == " " || last == "," || last == "." || last == "!" || last == "?" {
                before.removeLast()
            }
            // Cut back to the end of the previous sentence (or the start).
            if let boundary = before.lastIndex(where: { ".!?\n".contains($0) }) {
                before = String(before[...boundary])
            } else {
                before = ""
            }
            result = before + " " + after
        }
        return result
    }

    /// Your dictionary: "heard as" words become the right word, and the word itself gets your exact spelling.
    static func applyDictionary(_ text: String, _ entries: [DictionaryEntry]) -> String {
        var result = text
        for entry in entries {
            let word = entry.word.trimmingCharacters(in: .whitespaces)
            guard !word.isEmpty else { continue }
            let template = NSRegularExpression.escapedTemplate(for: word)
            let variants = ([word] + entry.heardAs)
                .map { $0.trimmingCharacters(in: .whitespaces) }
                .filter { !$0.isEmpty }
                .sorted { $0.count > $1.count }
            for variant in variants {
                let escaped = NSRegularExpression.escapedPattern(for: variant)
                result = replace(result, #"(?<![\w])"# + escaped + #"(?![\w])"#, with: template)
            }
        }
        return result
    }

    /// Lays a long plain text out in paragraphs of about three sentences, for when an AI style didn't go through,
    /// so a long dictation never lands as one block. Short texts are left as they are.
    static func paragraphs(_ text: String) -> String {
        let count: (String) -> Int = { $0.split(whereSeparator: \.isWhitespace).count }
        guard count(text) >= 80, !text.contains("\n") else { return text }
        let marked = replace(text, #"(?<=[.!?])\s+(?=[A-Z0-9"])"#, with: "\u{1}", options: [])
        var blocks: [String] = []
        var current: [String] = []
        for sentence in marked.split(separator: "\u{1}").map(String.init) {
            current.append(sentence)
            if current.count >= 3 && count(current.joined(separator: " ")) >= 45 {
                blocks.append(current.joined(separator: " "))
                current = []
            }
        }
        if !current.isEmpty {
            // A short tail joins the paragraph before it.
            if let last = blocks.last, count(current.joined(separator: " ")) < 20 {
                blocks[blocks.count - 1] = last + " " + current.joined(separator: " ")
            } else {
                blocks.append(current.joined(separator: " "))
            }
        }
        return blocks.joined(separator: "\n\n")
    }

    /// Spacing, doubled punctuation and capital letters.
    static func tidy(_ text: String) -> String {
        var result = text
        // Typography models and recognizers slip in: non-breaking hyphens and spaces, and em or en dashes between words.
        result = result.replacingOccurrences(of: "\u{2011}", with: "-").replacingOccurrences(of: "\u{2010}", with: "-")
            .replacingOccurrences(of: "\u{00A0}", with: " ").replacingOccurrences(of: "\u{202F}", with: " ")
        result = replace(result, #"\s+[\u2014\u2013]\s+"#, with: ", ")
        result = replace(result, #"(?<=\w)\u2014(?=\w)"#, with: ", ")
        result = replace(result, #"[ \t]+([,.!?;:])"#, with: "$1")          // no space before punctuation
        result = replace(result, #",[ \t]*([.!?])"#, with: "$1")            // ",." -> "."
        result = replace(result, #"([.!?])[.,]+"#, with: "$1")              // "?." -> "?"
        result = replace(result, #",(?=[A-Za-z])"#, with: ", ")             // space after a comma
        result = replace(result, #"^[ \t]*[,.]+[ \t]*"#, with: "", options: [.anchorsMatchLines])
        result = replace(result, #"[ \t]{2,}"#, with: " ")
        result = replace(result, #"[ \t]*\n[ \t]*"#, with: "\n")
        result = result.trimmingCharacters(in: .whitespacesAndNewlines)
        return fixWebAddresses(capitalizeSentences(result))
    }

    /// Web addresses keep their real form (Yves, 11 Nov 2026): the "https://" and the site name are lower case even
    /// at the start of a sentence, and a dictation that is only an address gets no full stop stuck on the end.
    static func fixWebAddresses(_ text: String) -> String {
        guard text.range(of: "://") != nil, let regex = try? NSRegularExpression(pattern: #"\bhttps?://[^\s/"”)]+"#, options: [.caseInsensitive]) else { return text }
        var result = text
        for match in regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
            guard let range = Range(match.range, in: result) else { continue }
            result.replaceSubrange(range, with: result[range].lowercased())
        }
        return replace(result, #"^(["“]?https?://\S+?["”]?)\.$"#, with: "$1")
    }

    /// Capital letter at the start, after a newline, and after . ! ? followed by a space.
    /// "getsayd.com" and "3.5" stay as they are.
    static func capitalizeSentences(_ text: String) -> String {
        var output = ""
        var capitalizeNext = true
        var needsSpace = false
        for character in text {
            if capitalizeNext, !needsSpace, character.isLetter {
                output += character.uppercased()
                capitalizeNext = false
                continue
            }
            output.append(character)
            if character == "\n" {
                capitalizeNext = true
                needsSpace = false
            } else if ".!?".contains(character) {
                capitalizeNext = true
                needsSpace = true
            } else if character.isWhitespace {
                needsSpace = false
            } else if "\"'“‘(".contains(character) {
                continue
            } else {
                capitalizeNext = false
                needsSpace = false
            }
        }
        return output
    }

    // MARK: Helper

    private static func replace(
        _ text: String,
        _ pattern: String,
        with template: String,
        options: NSRegularExpression.Options = [.caseInsensitive]
    ) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: options.union(.caseInsensitive)) else {
            return text
        }
        return regex.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: template)
    }
}
