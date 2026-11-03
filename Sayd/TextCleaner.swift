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
        return tidy(text)
    }

    // MARK: Rules

    /// "um", "uh", "erm", "hmm" and friends, with the comma that often follows them.
    static func removeFillers(_ text: String) -> String {
        replace(text, #"\b(?:u+m+|u+h+m*|e+r+m+|hmm+|ahh*)\b[,.]?\s*"#, with: "")
    }

    /// "the the" -> "the", "I just I just" -> "I just". Leaves real doubles like "had had" alone.
    static func removeRepeats(_ text: String) -> String {
        var result = replace(text, #"\b(\w+\s+\w+)(?:[,.]?\s+\1\b)+"#, with: "$1")
        result = replace(result, #"\b(?!(?:had|that|very|no|bye|ha)\b)(\w+)(?:[,.]?\s+\1\b)+"#, with: "$1")
        return result
    }

    /// Spoken commands: "new line", "new paragraph", "full stop", "question mark",
    /// "exclamation mark", and "comma" (but not "a comma" / "the comma").
    static func applySpokenPunctuation(_ text: String) -> String {
        var result = text
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bnew paragraph\b[,.]?[ \t]*"#, with: "\n\n")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bnew line\b[,.]?[ \t]*"#, with: "\n")
        result = replace(result, #"[ \t]*[,]?[ \t]*\bfull stop\b[.,]?"#, with: ".")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bquestion mark\b[.,?]?"#, with: "?")
        result = replace(result, #"[ \t]*[,.]?[ \t]*\bexclamation (?:mark|point)\b[.,!]?"#, with: "!")
        result = replace(result, #"[ \t]*(?<!\ba |\bthe |\bthis |\bthat )\bcomma\b[.,]?"#, with: ",")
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

    /// Spacing, doubled punctuation and capital letters.
    static func tidy(_ text: String) -> String {
        var result = text
        result = replace(result, #"[ \t]+([,.!?;:])"#, with: "$1")          // no space before punctuation
        result = replace(result, #",[ \t]*([.!?])"#, with: "$1")            // ",." -> "."
        result = replace(result, #"([.!?])[.,]+"#, with: "$1")              // "?." -> "?"
        result = replace(result, #",(?=[A-Za-z])"#, with: ", ")             // space after a comma
        result = replace(result, #"^[ \t]*[,.]+[ \t]*"#, with: "", options: [.anchorsMatchLines])
        result = replace(result, #"[ \t]{2,}"#, with: " ")
        result = replace(result, #"[ \t]*\n[ \t]*"#, with: "\n")
        result = result.trimmingCharacters(in: .whitespacesAndNewlines)
        return capitalizeSentences(result)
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
