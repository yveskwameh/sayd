using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Sayd;

/// Learns how you write, from your History on this PC, and tells the AI in a few short lines (Pro, Yves 11 Nov 2026).
/// The same rules as StyleLearner.swift on the Mac.
///
/// Per app: how long your messages usually are, whether you open with a greeting or end with a sign-off, and whether
/// you often undo or swap a style's result for what you said (then that style changes less in that app). Across all
/// apps: British or American spelling, from the words you actually say.
///
/// Nothing leaves this PC except the short note that goes with each rewrite. The note never quotes what you said:
/// its examples are fixed ("Hi Sam,"). Switch it off in Settings, Writing styles.
internal static class StyleLearner
{
    internal sealed class AppHabits
    {
        public int Dictations { get; set; }
        public int MedianWords { get; set; }
        public double GreetingShare { get; set; }
        public double SignOffShare { get; set; }
    }

    internal sealed class Profile
    {
        public Dictionary<string, AppHabits> Apps { get; set; } = new();
        /// "british", "american" or null when it isn't clear yet.
        public string? Spelling { get; set; }
        public int Dictations { get; set; }
        public DateTime Updated { get; set; } = DateTime.MinValue;
    }

    /// How often a style's result was pasted and then undone or swapped for the original, per program and style.
    /// Key "<program>|<style>". Counts only, never text.
    internal sealed class Signals
    {
        public int Pasted { get; set; }
        public int Undone { get; set; }
    }

    /// Below this many dictations in an app, Sayd hasn't learned enough about that app to say anything.
    public const int EnoughInApp = 8;

    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd");
    private static readonly string ProfilePath = Path.Combine(Folder, "style-profile.json");
    private static readonly string SignalsPath = Path.Combine(Folder, "style-signals.json");

    public static Profile Current { get; private set; } = Read<Profile>(ProfilePath) ?? new Profile();
    private static Dictionary<string, Signals> signals = Read<Dictionary<string, Signals>>(SignalsPath) ?? new();
    private static (string Key, DateTime At)? lastPaste;
    private static bool running;

    /// Raised on the UI thread when the profile changes (Settings shows what was learned).
    public static event Action? Changed;

    // MARK: The note for the AI

    /// A few lines for the AI about how this person writes in this program, or "" when there's nothing to say yet,
    /// learning is off, or they aren't on Pro.
    public static string Note(string? program, string mode)
    {
        if (!Settings.Current.LearnStyle || !Account.IsPro || !Writer.UsesAI(mode)) return "";
        var lines = new List<string>();
        if (program != null && Current.Apps.TryGetValue(program, out var app) && app.Dictations >= EnoughInApp)
        {
            if (app.MedianWords > 0 && app.MedianWords < 30 && mode != "pidgin")
                lines.Add($"In this app the speaker usually sends short messages (about {app.MedianWords} words). Keep a short one as one short paragraph, and only use a list when they clearly name three or more things.");
            else if (app.MedianWords >= 120)
                lines.Add("In this app the speaker often dictates long messages. Lay long ones out in clear paragraphs.");
            if (app.GreetingShare >= 0.4) lines.Add("When they open with a greeting (like \"Hi Sam,\"), put it on its own line.");
            if (app.SignOffShare >= 0.4) lines.Add("When they end with a sign-off (like \"Thanks\"), put it on its own line at the end.");
            if (signals.TryGetValue($"{program}|{mode}", out var s) && s.Pasted >= 6 && (double)s.Undone / s.Pasted >= 0.3)
                lines.Add("They often undo this style's result in this app, so change as little as possible: keep their own words and order, and only fix fillers, repeats, corrections and punctuation.");
        }
        if (Current.Spelling == "british") lines.Add("Use British spelling (colour, organise, centre).");
        else if (Current.Spelling == "american") lines.Add("Use American spelling (color, organize, center).");
        return lines.Count == 0 ? "" : "\nHow this speaker writes (learned on their computer):\n" + string.Join("\n", lines);
    }

    // MARK: Signals from what you do with a result

    /// A dictation in an AI style was pasted into this program.
    public static void Pasted(string? program, string mode)
    {
        if (program == null || !Writer.UsesAI(mode)) { lastPaste = null; return; }
        var key = $"{program}|{mode}";
        if (!signals.TryGetValue(key, out var s)) signals[key] = s = new Signals();
        s.Pasted++;
        lastPaste = (key, DateTime.Now);
        Write(SignalsPath, signals);
    }

    /// Undo or Original on the pill, right after a paste: the style missed.
    public static void Undone()
    {
        if (lastPaste is not { } last || (DateTime.Now - last.At).TotalSeconds > 120) return;
        if (!signals.TryGetValue(last.Key, out var s)) signals[last.Key] = s = new Signals();
        s.Undone++;
        lastPaste = null;
        Write(SignalsPath, signals);
    }

    /// Forget everything learned (Settings, Writing styles).
    public static void Reset()
    {
        Current = new Profile();
        signals = new();
        try { File.Delete(ProfilePath); File.Delete(SignalsPath); } catch (Exception e) { App.Log(e); }
        Changed?.Invoke();
    }

    // MARK: Learning from History

    /// Reads the newest 1,000 dictations from the last 90 days, off the UI thread, at most once an hour (or when force).
    public static void Learn(bool force = false)
    {
        if (!Settings.Current.LearnStyle || running || (!force && DateTime.Now - Current.Updated < TimeSpan.FromHours(1))) return;
        running = true;
        var queue = App.Shared.Queue;
        var recent = Store.History.Take(1000).Select(e => (e.Date, e.Raw, e.Program, e.Mode)).ToList();
        Task.Run(() => Build(recent)).ContinueWith(t => queue.TryEnqueue(() =>
        {
            running = false;
            if (t.IsFaulted) { App.Log(t.Exception!); return; }
            Current = t.Result;
            Write(ProfilePath, Current);
            Changed?.Invoke();
        }));
    }

    private static readonly Regex Greeting = new(@"^\s*(?:hi|hey|hello|hiya|good (?:morning|afternoon|evening)|dear)\b", RegexOptions.IgnoreCase);
    private static readonly Regex SignOff = new(@"\b(?:thanks|thank you|cheers|best|regards|best regards|kind regards|talk soon|see you)[\s.,!]*$", RegexOptions.IgnoreCase);

    private static readonly (string British, string American)[] Pairs =
    {
        ("colour", "color"), ("favourite", "favorite"), ("organise", "organize"), ("organised", "organized"),
        ("realise", "realize"), ("realised", "realized"), ("centre", "center"), ("analyse", "analyze"),
        ("behaviour", "behavior"), ("cancelled", "canceled"), ("travelling", "traveling"), ("apologise", "apologize"),
        ("prioritise", "prioritize"), ("optimise", "optimize"), ("customise", "customize"), ("licence", "license"),
    };

    private static Profile Build(List<(DateTime Date, string Raw, string? Program, string? Mode)> history)
    {
        var since = DateTime.Now.AddDays(-90);
        var entries = history.Where(e => e.Date >= since).ToList();
        var profile = new Profile { Dictations = entries.Count };
        foreach (var group in entries.Where(e => e.Program != null).GroupBy(e => e.Program!))
        {
            var list = group.ToList();
            var words = list.Select(e => e.Raw.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length).OrderBy(n => n).ToList();
            profile.Apps[group.Key] = new AppHabits
            {
                Dictations = list.Count,
                MedianWords = words.Count == 0 ? 0 : words[words.Count / 2],
                GreetingShare = (double)list.Count(e => Greeting.IsMatch(e.Raw)) / list.Count,
                SignOffShare = (double)list.Count(e => SignOff.IsMatch(e.Raw)) / list.Count,
            };
        }
        // Spelling: British and American forms of the same words, as the speaker's own words came out.
        var british = Pairs.Select(p => p.British).ToHashSet();
        var american = Pairs.Select(p => p.American).ToHashSet();
        int b = 0, a = 0;
        foreach (var e in entries.Where(e => e.Mode != "pidgin"))
            foreach (Match m in Regex.Matches(e.Raw.ToLowerInvariant(), @"[a-z]+"))
            {
                if (british.Contains(m.Value)) b++;
                else if (american.Contains(m.Value)) a++;
            }
        if (a + b >= 3)
        {
            if ((double)b / (a + b) >= 0.75) profile.Spelling = "british";
            else if ((double)a / (a + b) >= 0.75) profile.Spelling = "american";
        }
        profile.Updated = DateTime.Now;
        return profile;
    }

    // MARK: For Settings

    /// One line for Settings, Writing styles: what Sayd has learned so far, in plain words.
    public static string Summary(Func<string, string> appName)
    {
        var known = Current.Apps.Where(kv => kv.Value.Dictations >= EnoughInApp).ToList();
        var parts = new List<string>();
        var shortOnes = known.Where(kv => kv.Value.MedianWords > 0 && kv.Value.MedianWords < 30).Select(kv => appName(kv.Key)).OrderBy(n => n).ToList();
        var longOnes = known.Where(kv => kv.Value.MedianWords >= 120).Select(kv => appName(kv.Key)).OrderBy(n => n).ToList();
        var greets = known.Where(kv => kv.Value.GreetingShare >= 0.4).Select(kv => appName(kv.Key)).OrderBy(n => n).ToList();
        if (shortOnes.Count > 0) parts.Add("short messages in " + List(shortOnes));
        if (longOnes.Count > 0) parts.Add("long messages in " + List(longOnes));
        if (greets.Count > 0) parts.Add("greetings in " + List(greets));
        if (Current.Spelling != null) parts.Add((Current.Spelling == "british" ? "British" : "American") + " spelling");
        return parts.Count == 0
            ? $"Sayd learns as you dictate. It needs about {EnoughInApp} dictations in an app before it changes anything there."
            : "Learned so far: " + string.Join(", ", parts) + ".";
    }

    private static string List(List<string> names)
    {
        var shown = names.Take(3).ToList();
        var more = names.Count > 3 ? $" and {names.Count - 3} more" : "";
        if (shown.Count <= 1) return (shown.FirstOrDefault() ?? "") + more;
        if (more.Length == 0) return string.Join(", ", shown.Take(shown.Count - 1)) + " and " + shown[^1];
        return string.Join(", ", shown) + more;
    }

    // MARK: Files

    private static T? Read<T>(string path)
    {
        try { return File.Exists(path) ? JsonSerializer.Deserialize<T>(File.ReadAllText(path)) : default; }
        catch (Exception e) { App.Log(e); return default; }
    }

    private static void Write<T>(string path, T value)
    {
        try { Directory.CreateDirectory(Folder); File.WriteAllText(path, JsonSerializer.Serialize(value)); }
        catch (Exception e) { App.Log(e); }
    }
}
