package com.yveskwameh.sayd

/**
 * The instant cleanup layer (TextCleaner.swift and TextCleaner.cs): plain rules, no AI, a few milliseconds.
 * Order matters: commands first, then fillers and repeats, then tidying. Same rules as the Mac and Windows.
 */
object TextCleaner {
    private val I = setOf(RegexOption.IGNORE_CASE)
    private val IM = setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE)

    private fun r(text: String, pattern: String, with: String, options: Set<RegexOption> = I) =
        Regex(pattern, options).replace(text, with)

    fun clean(input: String): String {
        var text = spokenPunctuation(input)
        text = scratchThat(text)
        text = removeFillers(text)
        text = removeRepeats(text)
        text = smoothPauses(text)
        text = dropOpeners(text)
        text = tidy(text)
        text = removeRepeatedSentences(text)
        return endWithPunctuation(text)
    }

    /** "..." pauses: a short false start before a new sentence goes; otherwise a full stop or a comma. */
    fun smoothPauses(text: String): String {
        var t = Regex("""(?<=^|[.!?] |\n)(?:\S+ ){0,2}\S+\s*(?:\.{3}|…)\s+(?=\p{Lu})""").replace(text, "")
        t = Regex("""\s*(?:\.{3}|…)\s*$""").replace(t, ".")
        t = Regex("""\s*(?:\.{3}|…)\s+(?=\p{Lu})""").replace(t, ". ")
        t = Regex("""\s*(?:\.{3}|…)\s*""").replace(t, ", ")
        return t
    }

    /** "Alright, so", "Okay so", "Yeah," at the very start, when more than a few words follow. */
    fun dropOpeners(text: String) =
        r(text, """^\s*(?:(?:alright|all right|okay|ok|so|yeah|well)[,.]?\s+)+(?=(?:\S+\s+){3,}\S)""", "")

    /** The same sentence said twice in a row keeps one. */
    fun removeRepeatedSentences(text: String): String {
        val sb = StringBuilder()
        var last = ""
        var cursor = 0
        for (m in Regex("""[^.!?\n]+[.!?]+""").findAll(text)) {
            val between = text.substring(cursor, m.range.first)
            val key = m.value.lowercase().filter { it.isLetterOrDigit() }
            cursor = m.range.last + 1
            if (key.isNotEmpty() && key == last && !between.contains('\n')) continue
            sb.append(between).append(m.value)
            last = key
        }
        sb.append(text.substring(cursor))
        return Regex("""[ \t]{2,}""").replace(sb.toString(), " ").trim(' ', '\t')
    }

    /** Ends like a sentence: a full stop when it ends on a word or a comma. Lists and links stay. */
    fun endWithPunctuation(text: String): String {
        var t = text.trim()
        val lastLine = t.split('\n').lastOrNull() ?: ""
        if (lastLine.startsWith("- ") || lastLine.startsWith("• ")) return t
        while (t.endsWith(",") || t.endsWith(" -")) t = t.dropLast(if (t.endsWith(",")) 1 else 2)
        if (t.isEmpty() || !t.last().isLetterOrDigit()) return t
        val lastWord = t.split(' ').last()
        if (lastWord.contains('/') || lastWord.contains('@')) return t
        return "$t."
    }

    fun removeFillers(text: String) = r(text, """\b(?:u+m+|u+h+m*|e+r+m+|hmm+|ahh*)\b[,.]?\s*""", "")

    /** "the the" becomes "the"; real doubles like "had had" stay. Only within a sentence. */
    fun removeRepeats(text: String): String {
        val once = r(text, """\b(\w+\s+\w+)(?:,?\s+\1\b)+""", "$1")
        return r(once, """\b(?!(?:had|that|very|no|bye|ha)\b)(\w+)(?:,?\s+\1\b)+""", "$1")
    }

    /** Spoken commands: new line, new paragraph, full stop, question mark, exclamation mark, comma. */
    fun spokenPunctuation(text: String): String {
        var t = spokenSymbols(text)
        t = r(t, """[ \t]*[,.]?[ \t]*\bnew paragraph\b[,.]?[ \t]*""", "\n\n")
        t = r(t, """[ \t]*[,.]?[ \t]*\bnew line\b[,.]?[ \t]*""", "\n")
        t = r(t, """[ \t]*[,]?[ \t]*\bfull stop\b[.,]?""", ".")
        t = r(t, """[ \t]*[,.]?[ \t]*\bquestion mark\b[.,?]?""", "?")
        t = r(t, """[ \t]*[,.]?[ \t]*\bexclamation (?:mark|point)\b[.,!]?""", "!")
        t = r(t, """[ \t]*(?<!\ba |\bthe |\bthis |\bthat )\bcomma\b[.,]?""", ",")
        return t
    }

    /** Web addresses, quotes and brackets said out loud become the real thing (same rules as the Mac). */
    fun spokenSymbols(text: String): String {
        val ending = "(?:com|org|net|io|xyz|co|app|dev|ai|ng|uk|me|so|tv|info|edu|gov)"
        var t = text
        t = r(t, """\b(https?)\b[\s,]*(?:colon|:)?[\s,]*(?:(?:(?:two|double)\s+)?(?:forward\s+|back\s+)?slash(?:es)?[\s,.]*(?:(?:then|and)\s+)?)+""", "$1://")
        t = r(t, """\bwww\s+dot\s+""", "www.")
        repeat(3) {
            t = r(t, """\b([a-z0-9-]+)\s+dot\s+(""" + ending + """)\b""", "$1.$2")
            t = r(t, """\b([a-z0-9-]+)\s+dot\s+(?=[a-z0-9-]+\.""" + ending + """\b)""", "$1.")
        }
        repeat(3) {
            t = r(t, """(://(?:[a-z0-9-]+)?)\s+(?=(?:[a-z0-9-]+\s+){0,2}[a-z0-9-]+\.""" + ending + """\b)""", "$1")
        }
        repeat(4) {
            t = r(t, """((?:://|www\.)[^\s,]*|\b[a-z0-9.-]+\.""" + ending + """(?:/[^\s,]*)?)[\s,]+(?:forward\s+)?slash[\s,]+([a-z0-9_-]+)""", "$1/$2")
        }
        t = r(t, """\b(?:open quotes?|quote)\b[,.:]?\s+(.+?)[,.]?\s+\b(?:close quotes?|end quotes?|unquote)\b""", "\"$1\"")
        t = r(t, """\s*\bopen (?:brackets?|parenthes[ie]s)\b[,.]?\s+(.+?)[,.]?\s+\bclose (?:brackets?|parenthes[ie]s)\b""", " ($1)")
        val sentenceEnd = """(?=[.!?]?[ \t]*$|[.!?]\s)"""
        t = r(t, """\b(said|says|say|wrote|writes|write|called|titled|named|replied|asked|reads|typed?)\b[,:]?\s+(?:open quotes?|quote|in quotes|in quotation marks)\b[,:]?\s+(.+?)""" + sentenceEnd, "$1 \"$2\"", IM)
        t = r(t, """(?<![\w"])(?:open quotes?|in quotes|in quotation marks)\b[,:]?\s+(.+?)""" + sentenceEnd, "\"$1\"", IM)
        t = r(t, """\A\s*quote\b[,:]?\s+(?!(?:me|him|her|them|us|it|this|that|for|from|of|the price)\b)(.+?)""" + sentenceEnd, "\"$1\"", IM)
        t = r(t, """\s*,?\s*\b(?:open brackets?|open parenthes[ie]s|in brackets|in parenthes[ie]s)\b[,:]?\s+([^.,!?\n]+)""", " ($1)")
        return t
    }

    /** Paragraphs of about three sentences for a long plain text, when an AI style didn't go through. */
    fun paragraphs(text: String): String {
        fun count(s: String) = s.split(Regex("""\s+""")).count { it.isNotEmpty() }
        if (count(text) < 80 || text.contains('\n')) return text
        val sentences = text.split(Regex("""(?<=[.!?])\s+(?=[A-Z0-9"])"""))
        val blocks = mutableListOf<String>()
        val current = mutableListOf<String>()
        for (s in sentences) {
            current += s
            if (current.size >= 3 && count(current.joinToString(" ")) >= 45) {
                blocks += current.joinToString(" "); current.clear()
            }
        }
        if (current.isNotEmpty()) {
            val tail = current.joinToString(" ")
            if (blocks.isNotEmpty() && count(tail) < 20) blocks[blocks.size - 1] = blocks.last() + " " + tail else blocks += tail
        }
        return blocks.joinToString("\n\n")
    }

    fun fixWebAddresses(text: String): String {
        if (!text.contains("://")) return text
        val t = Regex("""\bhttps?://[^\s/"”)]+""", I).replace(text) { it.value.lowercase() }
        return Regex("""\A(["“]?https?://\S+?["”]?)\.\z""", I).replace(t, "$1")
    }

    /** "scratch that" or "delete that" removes the sentence just before it. */
    fun scratchThat(text: String): String {
        val pattern = Regex("""\b(?:scratch|delete) that\b[.,!]?""", I)
        var result = text
        while (true) {
            val m = pattern.find(result) ?: break
            var before = result.substring(0, m.range.first).trimEnd(' ', ',', '.', '!', '?')
            val after = result.substring(m.range.last + 1)
            val boundary = before.indexOfLast { it in ".!?\n" }
            before = if (boundary >= 0) before.substring(0, boundary + 1) else ""
            result = "$before $after"
        }
        return result
    }

    /** Spacing, doubled punctuation, dashes and capital letters. */
    fun tidy(text: String): String {
        var t = text.replace('‑', '-').replace('‐', '-').replace(' ', ' ').replace(' ', ' ')
        t = Regex("""\s+[—–]\s+""").replace(t, ", ")
        t = Regex("""(?<=\w)—(?=\w)""").replace(t, ", ")
        t = r(t, """[ \t]+([,.!?;:])""", "$1")
        t = r(t, """,[ \t]*([.!?])""", "$1")
        t = r(t, """([.!?])[.,]+""", "$1")
        t = r(t, """,(?=[A-Za-z])""", ", ")
        t = r(t, """^[ \t]*[,.]+[ \t]*""", "", IM)
        t = r(t, """[ \t]{2,}""", " ")
        t = r(t, """[ \t]*\n[ \t]*""", "\n")
        return fixWebAddresses(capitalizeSentences(t.trim()))
    }

    fun capitalizeSentences(text: String): String {
        val out = StringBuilder(text.length)
        var next = true
        var needsSpace = false
        for (c in text) {
            if (next && !needsSpace && c.isLetter()) {
                out.append(c.uppercaseChar()); next = false; continue
            }
            out.append(c)
            when {
                c == '\n' -> { next = true; needsSpace = false }
                c in ".!?" -> { next = true; needsSpace = true }
                c.isWhitespace() -> needsSpace = false
                c in "\"'“‘(" -> {}
                else -> { next = false; needsSpace = false }
            }
        }
        return out.toString()
    }

    /** Sayd never writes semicolons or em dashes, even when a model slips one in. */
    fun noSemicolons(text: String): String =
        Regex(""";(\s+)(\S)""").replace(text.replace(" — ", ", ").replace("—", ", ")) {
            "." + it.groupValues[1] + it.groupValues[2].uppercase()
        }
}
