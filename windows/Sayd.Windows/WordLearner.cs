using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Sayd;

// The Dictionary fills itself (Pro, Yves 9 Nov 2026), the same rules as WordLearner on the Mac (DictionaryScreen.swift):
// Sayd reads your past dictations on this PC, finds the names, brands and words you use often that an English word list
// doesn't have (or that are written in a special way, like "iPhone" or "B2B"), and adds them to your Dictionary so they're
// always spelled right and the AI knows them. Nothing leaves this PC. A word you remove is never learned again.
// The Mac asks macOS's spell checker; Windows reads Assets/Words/english.txt.gz (the MIT word-list package, 274,000 words),
// streamed for the few words in question, so nothing big stays in memory.

internal static class WordLearner
{
    /// A word has to show up in this many dictations, on at least this many days, before Sayd learns it.
    public const int MinDictations = 3, MinDays = 2;
    /// At most this many new words in one go, so the Dictionary never fills with a surprise.
    public const int MaxPerPass = 5;

    public sealed record Found(string Word, int Uses);

    /// What Sayd found and hasn't added: shown to Free (with the Pro chip) and to Pro with learning switched off.
    public static List<Found> FoundWords { get; private set; } = new();
    /// Raised on the UI thread when FoundWords changes.
    public static event Action? Changed;

    private static DateTime lastRun = DateTime.MinValue;
    private static bool running;

    /// Unknown words that are normal speech, not names: Pidgin words and sounds. Pidgin dictations are skipped too.
    private static readonly HashSet<string> Ignore = new()
    {
        "abeg", "wetin", "dey", "una", "wahala", "sabi", "sef", "abi", "sha", "jare", "oya", "comot", "pikin", "ehn",
        "ehen", "dem", "wey", "shey", "nawa", "omo", "chai", "haba", "kuku", "biko", "ngwa", "gbam", "ehh", "ahn",
        "hmm", "mmm", "uhm", "umm", "erm", "uhh", "ahh", "ohh", "okk", "yeah", "yep", "nope", "gonna", "wanna", "gotta",
        "kinda", "sorta", "lemme", "gimme", "dunno", "ain't", "y'all",
    };

    private static readonly Regex Token = new(@"[\p{L}][\p{L}\p{N}'’-]*[\p{L}\p{N}]", RegexOptions.Compiled);

    public static void Dismiss(string word)
    {
        var key = word.ToLowerInvariant();
        var s = Settings.Current;
        if (!s.LearnDismissed.Contains(key)) { s.LearnDismissed.Add(key); s.Save(); }
        if (FoundWords.RemoveAll(f => f.Word.Equals(word, StringComparison.OrdinalIgnoreCase)) > 0) Changed?.Invoke();
    }

    /// Takes a word Sayd found (Pro with learning off: tapping it on the Dictionary page).
    public static void Take(Found found)
    {
        Store.AddWord(found.Word, "");
        FoundWords.Remove(found);
        Changed?.Invoke();
    }

    /// Reads your dictations for new words, at most every 3 minutes unless forced (opening the Dictionary, the switch).
    /// With Pro and learning on, adds up to five at a time, marked Learned. Call on the UI thread.
    public static void Learn(bool force = false)
    {
        if (running || (!force && DateTime.Now - lastRun < TimeSpan.FromMinutes(3))) return;
        var queue = App.Shared.Queue;
        lastRun = DateTime.Now;
        running = true;
        var history = Store.History.Take(2000).Select(e => (e.Date, e.Cleaned, e.Mode)).ToList();
        var skip = Store.Dictionary.SelectMany(e => e.HeardAs.Append(e.Word)).Select(w => w.ToLowerInvariant())
            .Concat(Settings.Current.LearnDismissed).Concat(Ignore).ToHashSet();
        Task.Run(() => Candidates(history, skip)).ContinueWith(t => queue.TryEnqueue(() =>
        {
            running = false;
            if (t.IsFaulted) App.Log(t.Exception!);
            Apply(t.IsCompletedSuccessfully ? t.Result : new());
        }));
    }

    private static void Apply(List<Found> found)
    {
        // The Dictionary may have changed while Sayd was reading.
        found = found.Where(f => !Store.Dictionary.Any(e => e.Word.Equals(f.Word, StringComparison.OrdinalIgnoreCase))).ToList();
        if (!Account.IsPro || !Settings.Current.LearnWords)
        {
            FoundWords = found;
            Changed?.Invoke();
            return;
        }
        FoundWords = new();
        var adding = found.Take(MaxPerPass).ToList();
        if (adding.Count > 0)
        {
            foreach (var f in adding) Store.Dictionary.Add(new DictionaryEntry { Word = f.Word, Learned = true });
            Store.SaveDictionary();
            App.Shared.Flash(adding.Count == 1 ? $"Sayd learned {adding[0].Word}" : $"Sayd learned {adding.Count} new words");
        }
        Changed?.Invoke();
    }

    private sealed class Tally
    {
        public int Dictations;
        public readonly HashSet<DateTime> Days = new();
        public readonly Dictionary<string, int> Forms = new();
        public readonly Dictionary<string, int> MidForms = new();
    }

    /// The words Sayd would learn, most used first, from the newest 2,000 dictations of the last 120 days.
    private static List<Found> Candidates(List<(DateTime Date, string Cleaned, string? Mode)> history, HashSet<string> skip)
    {
        var since = DateTime.Now.AddDays(-120);
        var tallies = new Dictionary<string, Tally>();
        foreach (var (date, text, mode) in history)
        {
            if (date < since || mode == "pidgin") continue;
            var seen = new HashSet<string>();
            foreach (Match m in Token.Matches(text))
            {
                var form = m.Value;
                if (form.Length < 3 || PartOfAddress(text, m.Index, m.Length)) continue;
                var key = form.ToLowerInvariant();
                if (skip.Contains(key)) continue;
                if (!tallies.TryGetValue(key, out var t)) tallies[key] = t = new Tally();
                t.Forms[form] = t.Forms.GetValueOrDefault(form) + 1;
                if (!StartsSentence(text, m.Index)) t.MidForms[form] = t.MidForms.GetValueOrDefault(form) + 1;
                if (seen.Add(key)) { t.Dictations++; t.Days.Add(date.Date); }
            }
        }

        var picked = new List<Found>();
        foreach (var t in tallies.Values)
        {
            if (t.Dictations < MinDictations || t.Days.Count < MinDays) continue;
            // The spelling used in the middle of sentences, where a capital letter means a name.
            var pool = t.MidForms.Count > 0 ? t.MidForms : t.Forms;
            var form = pool.OrderByDescending(kv => kv.Value).ThenBy(kv => kv.Key, StringComparer.Ordinal).First().Key;
            picked.Add(new Found(form, t.Dictations));
        }
        if (picked.Count == 0) return picked;
        var known = KnownWords(picked.Where(f => !Special(f.Word)).Select(f => f.Word.ToLowerInvariant()).ToHashSet());
        return picked.Where(f => Special(f.Word) || !known.Contains(f.Word.ToLowerInvariant()))
            .OrderByDescending(f => f.Uses).ThenBy(f => f.Word, StringComparer.Ordinal).ToList();
    }

    /// Which of these words are ordinary English, read from the word list in one pass.
    private static HashSet<string> KnownWords(HashSet<string> words)
    {
        var known = new HashSet<string>();
        if (words.Count == 0) return known;
        var path = Path.Combine(AppContext.BaseDirectory, "Assets", "Words", "english.txt.gz");
        if (!File.Exists(path)) return words; // No list: learn nothing rather than guess.
        using var file = File.OpenRead(path);
        using var gz = new GZipStream(file, CompressionMode.Decompress);
        using var reader = new StreamReader(gz);
        string? line;
        while ((line = reader.ReadLine()) != null)
        {
            if (words.Contains(line)) { known.Add(line); if (known.Count == words.Count) break; }
        }
        return known;
    }

    /// "iPhone", "B2B", "McDonald": capitals or digits inside a word mean it's written a special way.
    private static bool Special(string word)
    {
        var rest = word[1..];
        return (rest.Any(char.IsUpper) && rest.Any(char.IsLower)) || (word.Any(char.IsDigit) && word.Any(char.IsLetter));
    }

    /// True at the start of the text, a line or a sentence, where every word starts with a capital letter.
    private static bool StartsSentence(string text, int index)
    {
        for (int i = index - 1; i >= 0; i--)
        {
            char c = text[i];
            if (c is ' ' or '\t' or '"' or '“' or '(') continue;
            return c is '.' or '!' or '?' or ':' or '\n' or '\r' or '-' or '•';
        }
        return true;
    }

    /// Skips the pieces of web and email addresses ("getsayd.xyz", "hello@getsayd.xyz").
    private static bool PartOfAddress(string text, int index, int length)
    {
        char before = index > 0 ? text[index - 1] : '\0';
        int end = index + length;
        char after = end < text.Length ? text[end] : '\0';
        char afterNext = end + 1 < text.Length ? text[end + 1] : '\0';
        if (before is '@' or '/' || after is '@' or '/') return true;
        if (after == '.' && char.IsLetter(afterNext)) return true;
        if (before == '.' && index >= 2 && char.IsLetter(text[index - 2])) return true;
        return false;
    }
}
