using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Sayd;

/// One dictation, kept on this PC (HistoryEntry on the Mac).
internal sealed class HistoryEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime Date { get; set; } = DateTime.Now;
    public string Raw { get; set; } = "";
    public string Cleaned { get; set; } = "";
    /// The app's name, like "Slack".
    public string? AppName { get; set; }
    /// The program it was said into, like "slack.exe" (the Mac keeps a bundle ID here).
    public string? Program { get; set; }
    /// The program's full path, for its real icon.
    public string? ExePath { get; set; }
    public string? Mode { get; set; }
    /// Seconds from letting go to the text arriving.
    public double? Seconds { get; set; }
    /// "Sayd cloud" for the cloud, or null for Instant.
    public string? Engine { get; set; }
    /// How long you talked.
    public double? SpeakSeconds { get; set; }
}

/// A name or word Sayd should always spell right, and how speech gets it wrong.
internal sealed class DictionaryEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Word { get; set; } = "";
    public List<string> HeardAs { get; set; } = new();
    /// Added by Sayd from your dictations (WordLearner), not typed in. Null on words you added.
    public bool? Learned { get; set; }
}

/// History and dictionary on this PC: %LOCALAPPDATA%\Sayd\history.json and dictionary.json.
internal static class Store
{
    public const int HistoryLimit = 5000;
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd");
    private static readonly JsonSerializerOptions Json = new() { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static List<HistoryEntry> History { get; } = Load<List<HistoryEntry>>("history.json") ?? new();
    public static List<DictionaryEntry> Dictionary { get; } = Load<List<DictionaryEntry>>("dictionary.json") ?? new();

    /// Raised on the UI thread whenever history or the dictionary change.
    public static event Action? Changed;

    private static T? Load<T>(string name)
    {
        try
        {
            var path = Path.Combine(Folder, name);
            if (File.Exists(path)) return JsonSerializer.Deserialize<T>(File.ReadAllText(path), Json);
        }
        catch (Exception e) { App.Log(e); }
        return default;
    }

    private static void Save(string name, object value)
    {
        try
        {
            Directory.CreateDirectory(Folder);
            var path = Path.Combine(Folder, name);
            File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(value, Json));
            File.Move(path + ".tmp", path, true);
        }
        catch (Exception e) { App.Log(e); }
    }

    /// Goes up by one every time history changes, so Stats.Now can reuse its numbers until then.
    public static int HistoryVersion { get; private set; }
    public static void SaveHistory()
    {
        HistoryVersion++;
        SaveInBackground("history.json", History.ToList());
        Changed?.Invoke();
    }

    // History is written on a background thread (Store.saveInBackground on the Mac, bd3a86b), so a long history never
    // holds up the pill or the window. Writes happen one at a time, in order; a newer copy simply replaces the file.
    private static readonly System.Threading.SemaphoreSlim writing = new(1, 1);
    private static void SaveInBackground(string name, object snapshot) => _ = System.Threading.Tasks.Task.Run(async () =>
    {
        await writing.WaitAsync();
        try { Save(name, snapshot); }
        finally { writing.Release(); }
    });
    public static void SaveDictionary() { Save("dictionary.json", Dictionary); Changed?.Invoke(); }

    public static void Add(HistoryEntry entry)
    {
        History.Insert(0, entry);
        if (History.Count > HistoryLimit) History.RemoveRange(HistoryLimit, History.Count - HistoryLimit);
        SaveHistory();
    }

    public static void Delete(HistoryEntry entry)
    {
        History.RemoveAll(e => e.Id == entry.Id);
        SaveHistory();
        Recordings.Delete(entry.Id);
    }

    /// AppState.addWord: "Sayd" with "said, sade" adds or extends the entry.
    public static void AddWord(string word, string heardAs)
    {
        word = word.Trim();
        if (word.Length == 0) return;
        var variants = heardAs.Split(',').Select(v => v.Trim()).Where(v => v.Length > 0 && !v.Equals(word, StringComparison.OrdinalIgnoreCase)).ToList();
        var entry = Dictionary.FirstOrDefault(e => e.Word.Equals(word, StringComparison.OrdinalIgnoreCase));
        if (entry != null)
        {
            entry.Word = word;
            foreach (var v in variants) if (!entry.HeardAs.Contains(v, StringComparer.OrdinalIgnoreCase)) entry.HeardAs.Add(v);
        }
        else Dictionary.Insert(0, new DictionaryEntry { Word = word, HeardAs = variants });
        SaveDictionary();
    }

    public static void RemoveWord(DictionaryEntry entry)
    {
        Dictionary.RemoveAll(e => e.Id == entry.Id);
        // A word you took out is never learned again (WordLearner).
        WordLearner.Dismiss(entry.Word);
        SaveDictionary();
    }

    /// Restyle (Pro): a past dictation saved again in another style.
    public static void Restyle(HistoryEntry entry, string text, string mode, string? engine)
    {
        var kept = History.FirstOrDefault(e => e.Id == entry.Id);
        if (kept == null) return;
        kept.Cleaned = text;
        kept.Mode = mode;
        kept.Engine = engine;
        SaveHistory();
    }

    public static IEnumerable<string> Words => Dictionary.Select(e => e.Word);

    /// TextCleaner.applyDictionary: each "sounds like" becomes the word, as a whole word, any case.
    public static string ApplyDictionary(string text)
    {
        foreach (var e in Dictionary)
        {
            foreach (var heard in e.HeardAs.Where(h => h.Length > 0))
                text = Regex.Replace(text, $@"(?<![\w]){Regex.Escape(heard)}(?![\w])", e.Word.Replace("$", "$$"), RegexOptions.IgnoreCase);
            // The word itself in the wrong case ("sayd" becomes "Sayd").
            text = Regex.Replace(text, $@"(?<![\w]){Regex.Escape(e.Word)}(?![\w])", e.Word.Replace("$", "$$"), RegexOptions.IgnoreCase);
        }
        return text;
    }
}

/// Numbers for Home and Progress, worked out from history on this PC (Stats.swift).
internal sealed class Stats
{
    public readonly List<HistoryEntry> History;
    public readonly int Goal;

    public Stats(List<HistoryEntry> history, int goal) { History = history; Goal = goal; }

    // Worked out once per history change instead of on every redraw (bd3a86b on the Mac). Pages ask for Stats.Now
    // many times while they draw, and each ask used to walk the whole history again.
    private static Stats? cached;
    private static (int Version, int Goal, DateTime Day) cachedKey;
    public static Stats Now
    {
        get
        {
            var key = (Store.HistoryVersion, Settings.Current.DailyGoal, DateTime.Today);
            if (cached == null || cachedKey != key) { cached = new(Store.History, key.Item2); cachedKey = key; }
            return cached;
        }
    }

    public static int Words(string text) => text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length;

    private Dictionary<DateTime, int>? byDay;
    private Dictionary<DateTime, int> ByDay => byDay ??= History.GroupBy(e => e.Date.Date).ToDictionary(g => g.Key, g => g.Sum(e => Words(e.Cleaned)));
    public int WordsOn(DateTime day) => ByDay.GetValueOrDefault(day.Date);
    public int WordsToday => WordsOn(DateTime.Today);
    public double GoalProgress => Goal > 0 ? Math.Min((double)WordsToday / Goal, 1) : 0;

    private HashSet<DateTime> ActiveDays => ByDay.Keys.ToHashSet();

    /// Days in a row with at least one dictation, counting today or yesterday as the latest.
    public int Streak
    {
        get
        {
            var days = ActiveDays;
            var day = DateTime.Today;
            if (!days.Contains(day)) day = day.AddDays(-1);
            int count = 0;
            while (days.Contains(day)) { count++; day = day.AddDays(-1); }
            return count;
        }
    }

    private int? bestStreak;
    public int BestStreak => bestStreak ??= WorkOutBestStreak();
    private int WorkOutBestStreak()
    {
        {
            int best = 0, run = 0;
            DateTime? previous = null;
            foreach (var day in ActiveDays.OrderBy(d => d))
            {
                run = previous is DateTime p && p.AddDays(1) == day ? run + 1 : 1;
                best = Math.Max(best, run);
                previous = day;
            }
            return best;
        }
    }

    /// Monday to Sunday of the week `weeksAgo` weeks back.
    public List<DateTime> Week(int weeksAgo = 0)
    {
        var today = DateTime.Today;
        int fromMonday = ((int)today.DayOfWeek + 6) % 7;
        var monday = today.AddDays(-fromMonday - 7 * weeksAgo);
        return Enumerable.Range(0, 7).Select(i => monday.AddDays(i)).ToList();
    }

    public List<HistoryEntry> Entries(List<DateTime> days)
    {
        if (days.Count == 0) return new();
        var first = days[0]; var end = days[^1].AddDays(1);
        return History.Where(e => e.Date >= first && e.Date < end).ToList();
    }

    public sealed class WeekSummary
    {
        public int Words, Removed, Apps;
        public double SpeakMinutes;
        public List<int> Daily = new();
        // Typing runs at about 40 words a minute. Talking is the time you actually spoke.
        public double SavedMinutes => Math.Max(0, Words / 40.0 - SpeakMinutes);
        public int Pace => SpeakMinutes > 0.05 ? (int)(Words / SpeakMinutes) : 0;
        public double FillersPerMinute => SpeakMinutes > 0.05 ? Removed / SpeakMinutes : 0;
    }

    private readonly Dictionary<int, WeekSummary> summaries = new();
    public WeekSummary Summary(int weeksAgo = 0)
    {
        if (summaries.TryGetValue(weeksAgo, out var done)) return done;
        return summaries[weeksAgo] = WorkOutSummary(weeksAgo);
    }

    private WeekSummary WorkOutSummary(int weeksAgo)
    {
        var days = Week(weeksAgo);
        var list = Entries(days);
        var w = new WeekSummary();
        foreach (var e in list)
        {
            int cleaned = Words(e.Cleaned);
            w.Words += cleaned;
            w.Removed += Math.Max(0, Words(e.Raw) - cleaned);
            w.SpeakMinutes += (e.SpeakSeconds ?? cleaned / 2.5) / 60;
        }
        w.Apps = list.Select(e => e.AppName).Where(a => a != null).Distinct().Count();
        w.Daily = days.Select(WordsOn).ToList();
        return w;
    }

    public int TotalWords => ByDay.Values.Sum();
    /// One point per word, plus 50 for every day you talked.
    public int Xp => TotalWords + ActiveDays.Count * 50;
    public static int XpFor(int level) => level <= 1 ? 0 : (int)(500 * Math.Pow(level - 1, 1.4));

    private int? level;
    public int Level
    {
        get { if (level is int l) return l; int n = 1; int xp = Xp; while (xp >= XpFor(n + 1)) n++; level = n; return n; }
    }

    public double LevelProgress
    {
        get { int l = Level; int low = XpFor(l), high = XpFor(l + 1); return high > low ? (double)(Xp - low) / (high - low) : 0; }
    }

    public int XpToNext => XpFor(Level + 1) - Xp;

    public string LevelTitle
    {
        get
        {
            string[] titles = { "New Voice", "Warming Up", "Clear Talker", "Steady Speaker", "Quick Thinker",
                                "Smooth Talker", "Fluent Talker", "Smooth Speaker", "Voice Pro", "Word Wizard" };
            return titles[Math.Min(Level - 1, titles.Length - 1)];
        }
    }

    public sealed record Badge(string Id, string Title, string Icon, bool Earned);

    private List<Badge>? badges;
    public List<Badge> Badges => badges ??= WorkOutBadges();
    private List<Badge> WorkOutBadges()
    {
        {
            bool cleanRun = History.Any(e => Words(e.Cleaned) >= 60 && Words(e.Raw) == Words(e.Cleaned));
            int total = TotalWords, best = BestStreak;
            return new()
            {
                new("first", "First words", "hi-mic", History.Count > 0),
                new("week", "7-day streak", "hi-fire", best >= 7),
                new("10k", "10k words", "hi-medal", total >= 10_000),
                new("zero", "Zero fillers", "hi-star", cleanRun),
                new("month", "30-day streak", "hi-trophy", best >= 30),
                new("100k", "100k words", "hi-crown", total >= 100_000),
            };
        }
    }

    /// The fillers you say most that week.
    public List<(string Word, int Count)> TopFillers(int weeksAgo = 0)
    {
        string[] fillers = { "um", "uh", "erm", "like", "so", "you know", "basically", "actually" };
        var counts = new Dictionary<string, int>();
        foreach (var e in Entries(Week(weeksAgo)))
        {
            var raw = " " + e.Raw.ToLowerInvariant().Replace(",", " ") + " ";
            foreach (var f in fillers)
            {
                int n = raw.Split(" " + f + " ").Length - 1;
                if (n > 0) counts[f] = counts.GetValueOrDefault(f) + n;
            }
        }
        return counts.OrderByDescending(kv => kv.Value).Take(3).Select(kv => (kv.Key, kv.Value)).ToList();
    }

    /// "12m" or "1h 5m" (HomeScreen.duration).
    public static string Duration(double minutes)
    {
        int total = (int)Math.Round(minutes);
        return total < 60 ? $"{total}m" : $"{total / 60}h {total % 60}m";
    }

    /// The apps you dictated into most since `since`, most first.
    public List<(string Name, string? Exe, int Count)> TopApps(int take, DateTime? since = null)
    {
        return History.Where(e => e.AppName != null && (since == null || e.Date >= since))
            .GroupBy(e => e.AppName!)
            .Select(g => (g.Key, g.Select(e => e.ExePath).FirstOrDefault(p => p != null), g.Count()))
            .OrderByDescending(t => t.Item3).Take(take).ToList();
    }
}


/// A dictation that didn't go through (speech to text or the internet failed), kept so it can be tried again without
/// saying it again (FailedDictation in the Mac's Store.swift). The recording sits on this PC only, in
/// %LOCALAPPDATA%\Sayd\Failed, and is deleted when the retry works or when you delete it (kept however long since 3 Dec 2026).
/// Not part of History, so it never counts in your stats.
internal sealed class FailedDictation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime Date { get; set; } = DateTime.Now;
    public string? AppName { get; set; }
    public string? Program { get; set; }
    public string? ExePath { get; set; }
    public string Mode { get; set; } = "instant";
    /// What went wrong, in plain words ("No internet").
    public string Reason { get; set; } = "";
    public double? SpeakSeconds { get; set; }
    /// The recording's file name in the Failed folder (the same WAV Sayd sends to be transcribed).
    public string? AudioFile { get; set; }
}

internal static class FailedStore
{
    private static readonly string Base = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd");
    private static string Folder => Path.Combine(Base, "Failed");
    private static readonly JsonSerializerOptions Json = new() { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static List<FailedDictation> Items { get; } = Load();

    /// Raised whenever the list changes, on the thread that changed it.
    public static event Action? Changed;

    private static List<FailedDictation> Load()
    {
        try
        {
            var path = Path.Combine(Base, "failed.json");
            if (File.Exists(path)) return JsonSerializer.Deserialize<List<FailedDictation>>(File.ReadAllText(path), Json) ?? new();
        }
        catch (Exception e) { App.Log(e); }
        return new();
    }

    private static void Save()
    {
        try
        {
            Directory.CreateDirectory(Base);
            var path = Path.Combine(Base, "failed.json");
            // With history switched off the list stays in memory only; its recordings are removed at the next start.
            var list = Settings.Current.HistoryKeepDays == 0 ? new List<FailedDictation>() : Items;
            File.WriteAllText(path + ".tmp", JsonSerializer.Serialize(list, Json));
            File.Move(path + ".tmp", path, true);
        }
        catch (Exception e) { App.Log(e); }
        Changed?.Invoke();
    }

    public static FailedDictation? Find(Guid id) => Items.FirstOrDefault(i => i.Id == id);

    public static FailedDictation? Add(byte[] wav, FailedDictation item)
    {
        try
        {
            Directory.CreateDirectory(Folder);
            var name = Guid.NewGuid().ToString("N") + ".wav";
            File.WriteAllBytes(Path.Combine(Folder, name), wav);
            item.AudioFile = name;
        }
        catch (Exception e) { App.Log(e); return null; }
        Items.Insert(0, item);
        Prune();
        Save();
        return item;
    }

    /// The recording's file, for Play and Save in History.
    public static string? PathOf(FailedDictation item) =>
        item.AudioFile is string f && File.Exists(Path.Combine(Folder, f)) ? Path.Combine(Folder, f) : null;

    public static byte[]? Audio(FailedDictation item)
    {
        try { return item.AudioFile is string f && File.Exists(Path.Combine(Folder, f)) ? File.ReadAllBytes(Path.Combine(Folder, f)) : null; }
        catch { return null; }
    }

    public static void Remove(Guid id)
    {
        var item = Find(id);
        if (item == null) return;
        DeleteFile(item.AudioFile);
        Items.Remove(item);
        Save();
    }

    public static void Clear()
    {
        foreach (var item in Items) DeleteFile(item.AudioFile);
        Items.Clear();
        Save();
    }

    /// Removes any recording that no longer belongs to a failed dictation. Failed dictations themselves are kept until
    /// they're tried again or deleted, however old (3 Dec 2026; was 24 hours).
    public static void Prune()
    {
        bool changed = false;
        try
        {
            if (Directory.Exists(Folder))
            {
                var kept = Items.Select(i => i.AudioFile).Where(f => f != null).ToHashSet();
                foreach (var file in Directory.GetFiles(Folder))
                    if (!kept.Contains(Path.GetFileName(file))) DeleteFile(Path.GetFileName(file));
            }
        }
        catch (Exception e) { App.Log(e); }
        if (changed) Save();
    }

    private static void DeleteFile(string? name)
    {
        if (name == null) return;
        try { File.Delete(Path.Combine(Folder, name)); } catch { }
    }
}
