using System;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

namespace Sayd;

/// Which instant cleanup rules are switched on. Saved in Settings.
internal sealed class CleanupOptions
{
    public bool RemoveFillers { get; set; } = true;
    public bool RemoveRepeats { get; set; } = true;
    public bool SpokenPunctuation { get; set; } = true;
    public bool ScratchThat { get; set; } = true;
}

/// The instant cleanup layer (TextCleaner.swift): plain rules, no AI, runs in a few milliseconds.
/// Order matters: commands first, then fillers and repeats, then your dictionary, then tidying.
internal static class TextCleaner
{
    public static string Clean(string input)
    {
        var o = Settings.Current.Cleanup;
        var text = input;
        if (o.SpokenPunctuation) text = SpokenPunctuation(text);
        if (o.ScratchThat) text = ScratchThat(text);
        if (o.RemoveFillers) text = RemoveFillers(text);
        if (o.RemoveRepeats) text = RemoveRepeats(text);
        text = Store.ApplyDictionary(text);
        text = SmoothPauses(text);
        if (o.RemoveFillers) text = DropOpeners(text);
        text = Tidy(text);
        if (o.RemoveRepeats) text = RemoveRepeatedSentences(text);
        return EndWithPunctuation(text);
    }

    // Instant quality (Yves, 9 Nov 2026, tested on his own dictations), the same rules as TextCleaner.swift.

    /// Speech recognizers write pauses as "...". A false start of up to three words before a pause and a new sentence
    /// goes ("I just... I think" becomes "I think"); before a new sentence it becomes a full stop, inside a sentence a
    /// comma, and at the very end a full stop. Case matters here, so these don't ignore case.
    public static string SmoothPauses(string text)
    {
        var r = Regex.Replace(text, @"(?<=^|[.!?] |\n)(?:\S+ ){0,2}\S+\s*(?:\.{3}|…)\s+(?=\p{Lu})", "");
        r = Regex.Replace(r, @"\s*(?:\.{3}|…)\s*$", ".");
        r = Regex.Replace(r, @"\s*(?:\.{3}|…)\s+(?=\p{Lu})", ". ");
        r = Regex.Replace(r, @"\s*(?:\.{3}|…)\s*", ", ");
        return r;
    }

    /// "Alright, so", "Okay so", "Yeah," at the very start of a dictation, when more than a few words follow.
    public static string DropOpeners(string text) =>
        R(text, @"^\s*(?:(?:alright|all right|okay|ok|so|yeah|well)[,.]?\s+)+(?=(?:\S+\s+){3,}\S)", "");

    /// "It works now. It works now." keeps one. Only the same sentence said twice in a row.
    public static string RemoveRepeatedSentences(string text)
    {
        var sb = new System.Text.StringBuilder();
        string last = "";
        int cursor = 0;
        foreach (Match m in Regex.Matches(text, @"[^.!?\n]+[.!?]+"))
        {
            var between = text.Substring(cursor, m.Index - cursor);
            var key = new string(m.Value.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
            cursor = m.Index + m.Length;
            if (key.Length > 0 && key == last && !between.Contains('\n')) continue;
            sb.Append(between).Append(m.Value);
            last = key;
        }
        sb.Append(text[cursor..]);
        return Regex.Replace(sb.ToString(), @"[ \t]{2,}", " ").Trim(' ', '\t');
    }

    /// Every dictation ends like a sentence: a full stop when it ends on a word or a comma. Lists and links stay.
    public static string EndWithPunctuation(string text)
    {
        var r = text.Trim();
        var lastLine = r.Split('\n').LastOrDefault() ?? "";
        if (lastLine.StartsWith("- ") || lastLine.StartsWith("• ")) return r;
        while (r.EndsWith(",") || r.EndsWith(" -")) r = r[..^(r.EndsWith(",") ? 1 : 2)];
        if (r.Length == 0 || !char.IsLetterOrDigit(r[^1])) return r;
        var lastWord = r.Split(' ').Last();
        if (lastWord.Contains('/') || lastWord.Contains('@')) return r;
        return r + ".";
    }

    private static string R(string text, string pattern, string with, RegexOptions extra = RegexOptions.None) =>
        Regex.Replace(text, pattern, with, RegexOptions.IgnoreCase | extra);

    /// "um", "uh", "erm", "hmm" and friends, with the comma that often follows them.
    public static string RemoveFillers(string text) => R(text, @"\b(?:u+m+|u+h+m*|e+r+m+|hmm+|ahh*)\b[,.]?\s*", "");

    /// "the the" becomes "the", "I just I just" becomes "I just". Leaves real doubles like "had had" alone.
    public static string RemoveRepeats(string text)
    {
        // Only within a sentence: "open Sayd. Sayd is" keeps both (a full stop between them means a new sentence).
        var result = R(text, @"\b(\w+\s+\w+)(?:,?\s+\1\b)+", "$1");
        return R(result, @"\b(?!(?:had|that|very|no|bye|ha)\b)(\w+)(?:,?\s+\1\b)+", "$1");
    }

    /// Spoken commands: "new line", "new paragraph", "full stop", "question mark", "exclamation mark", "comma".
    public static string SpokenPunctuation(string text)
    {
        var r = text;
        r = R(r, @"[ \t]*[,.]?[ \t]*\bnew paragraph\b[,.]?[ \t]*", "\n\n");
        r = R(r, @"[ \t]*[,.]?[ \t]*\bnew line\b[,.]?[ \t]*", "\n");
        r = R(r, @"[ \t]*[,]?[ \t]*\bfull stop\b[.,]?", ".");
        r = R(r, @"[ \t]*[,.]?[ \t]*\bquestion mark\b[.,?]?", "?");
        r = R(r, @"[ \t]*[,.]?[ \t]*\bexclamation (?:mark|point)\b[.,!]?", "!");
        r = R(r, @"[ \t]*(?<!\ba |\bthe |\bthis |\bthat )\bcomma\b[.,]?", ",");
        return r;
    }

    /// "scratch that" or "delete that" removes the sentence just before it.
    public static string ScratchThat(string text)
    {
        var pattern = new Regex(@"\b(?:scratch|delete) that\b[.,!]?", RegexOptions.IgnoreCase);
        var result = text;
        Match m;
        while ((m = pattern.Match(result)).Success)
        {
            var before = result[..m.Index].TrimEnd(' ', ',', '.', '!', '?');
            var after = result[(m.Index + m.Length)..];
            int boundary = before.LastIndexOfAny(new[] { '.', '!', '?', '\n' });
            before = boundary >= 0 ? before[..(boundary + 1)] : "";
            result = before + " " + after;
        }
        return result;
    }

    /// Spacing, doubled punctuation and capital letters.
    public static string Tidy(string text)
    {
        var r = text;
        // Typography models and recognizers slip in: non-breaking hyphens and spaces, and em or en dashes between words.
        r = r.Replace('\u2011', '-').Replace('\u2010', '-').Replace('\u00A0', ' ').Replace('\u202F', ' ');
        r = Regex.Replace(r, @"\s+[\u2014\u2013]\s+", ", ");
        r = Regex.Replace(r, @"(?<=\w)\u2014(?=\w)", ", ");
        r = R(r, @"[ \t]+([,.!?;:])", "$1");
        r = R(r, @",[ \t]*([.!?])", "$1");
        r = R(r, @"([.!?])[.,]+", "$1");
        r = R(r, @",(?=[A-Za-z])", ", ");
        r = R(r, @"^[ \t]*[,.]+[ \t]*", "", RegexOptions.Multiline);
        r = R(r, @"[ \t]{2,}", " ");
        r = R(r, @"[ \t]*\n[ \t]*", "\n");
        return CapitalizeSentences(r.Trim());
    }

    /// Capital letter at the start, after a newline, and after . ! ? followed by a space. "getsayd.com" and "3.5" stay.
    public static string CapitalizeSentences(string text)
    {
        var output = new StringBuilder(text.Length);
        bool next = true, needsSpace = false;
        foreach (char c in text)
        {
            if (next && !needsSpace && char.IsLetter(c)) { output.Append(char.ToUpper(c)); next = false; continue; }
            output.Append(c);
            if (c == '\n') { next = true; needsSpace = false; }
            else if (".!?".Contains(c)) { next = true; needsSpace = true; }
            else if (char.IsWhiteSpace(c)) needsSpace = false;
            else if ("\"'“‘(".Contains(c)) continue;
            else { next = false; needsSpace = false; }
        }
        return output.ToString();
    }
}

/// Your own settings for one AI writing style: tone, length, lists, emoji, a sign-off and your own instructions (StyleTuning.swift).
internal sealed class StyleTuning : IEquatable<StyleTuning>
{
    /// 0 friendly, 1 balanced, 2 formal.
    public int Tone { get; set; } = 1;
    /// 0 as said, 1 tighter, 2 shortest.
    public int Length { get; set; }
    public bool Lists { get; set; }
    public bool Emoji { get; set; }
    public string SignOff { get; set; } = "";
    public string Extra { get; set; } = "";

    public static readonly string[] Tones = { "Friendly", "Balanced", "Formal" };
    public static readonly string[] Lengths = { "As said", "Tighter", "Shortest" };

    public static StyleTuning Standard(string mode) => new() { Lists = mode == "structure" };

    public static StyleTuning Load(string mode) =>
        Settings.Current.Tunings.TryGetValue(mode, out var t) ? t : Standard(mode);

    public void Save(string mode) { Settings.Current.Tunings[mode] = this; Settings.Current.Save(); }

    /// Extra lines for the AI, added right before your text.
    public string PromptNote(string mode)
    {
        var lines = new System.Collections.Generic.List<string>();
        if (Tone == 0) lines.Add("Tone: warm and relaxed, like a message to a friend. Contractions are fine.");
        if (Tone == 2) lines.Add("Tone: professional and formal, like a careful work email. No slang.");
        if (Length == 1) lines.Add("Make it tighter: cut repetition and padding, but keep every point and request.");
        if (Length == 2) lines.Add("Make it as short as possible while keeping every point and request.");
        if (Lists && mode != "structure") lines.Add("When the speaker lists three or more things, write them as a list, one per line, starting with \"- \".");
        if (!Lists && mode == "structure") lines.Add("Do not use lists. Use short paragraphs only.");
        lines.Add(Emoji ? "You may add one emoji where it fits naturally." : "Do not add emoji.");
        var own = Extra.Trim();
        if (own.Length > 0) lines.Add("The user's own instructions for this style: " + own);
        return "\n" + string.Join("\n", lines);
    }

    /// Adds your sign-off at the end, unless it's already there.
    public string Finish(string text)
    {
        var sign = SignOff.Trim();
        if (sign.Length == 0) return text;
        if (text.Replace("\n", " ").ToLowerInvariant().EndsWith(sign.Replace("\n", " ").ToLowerInvariant())) return text;
        return text + "\n\n" + sign;
    }

    public bool Equals(StyleTuning? o) => o != null && Tone == o.Tone && Length == o.Length && Lists == o.Lists && Emoji == o.Emoji && SignOff == o.SignOff && Extra == o.Extra;
    public override bool Equals(object? obj) => Equals(obj as StyleTuning);
    public override int GetHashCode() => HashCode.Combine(Tone, Length, Lists, Emoji, SignOff, Extra);
    public StyleTuning Copy() => (StyleTuning)MemberwiseClone();
}
