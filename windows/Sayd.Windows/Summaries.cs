using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Sayd;

// AI summaries, a Pro feature, the same as Summaries.swift on the Mac (decided 4 Nov 2026, on Windows 9 Nov 2026):
// 1. "Your week in brief" on Progress: what the week was about, its main topics, and the things you said you'd do.
// 2. "Summarize" on a long dictation in History: one to three bullet points.
// Written by Sayd's cloud (kind "summary", Pro only and not counted as cloud words) when Fast is on,
// otherwise by the writing model on this PC. Summaries are saved only on this PC, in summaries.json.

internal sealed class WeekSummary
{
    public string Summary { get; set; } = "";
    public List<string> Topics { get; set; } = new();
    public List<string> Todos { get; set; } = new();
    public List<int> Done { get; set; } = new();
    public int Dictations { get; set; }
    public bool MadeInCloud { get; set; }
    public DateTime MadeAt { get; set; } = DateTime.Now;
}

internal static class Summaries
{
    private sealed class Saved
    {
        /// Weekly summaries by the Monday of the week, "2026-11-09".
        public Dictionary<string, WeekSummary> Weeks { get; set; } = new();
        /// Note summaries by the dictation's id. Only the newest 200 are kept.
        public Dictionary<string, Note> Notes { get; set; } = new();
    }

    private sealed class Note
    {
        public List<string> Bullets { get; set; } = new();
        public DateTime Date { get; set; }
    }

    private static readonly string FilePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd", "summaries.json");
    private static Saved? saved;

    private static Saved All
    {
        get
        {
            if (saved != null) return saved;
            try { if (File.Exists(FilePath)) saved = JsonSerializer.Deserialize<Saved>(File.ReadAllText(FilePath)); }
            catch (Exception e) { App.Log(e); }
            return saved ??= new Saved();
        }
    }

    private static void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath + ".tmp", JsonSerializer.Serialize(All));
            File.Move(FilePath + ".tmp", FilePath, true);
        }
        catch (Exception e) { App.Log(e); }
    }

    public static string Key(DateTime monday) => monday.ToString("yyyy-MM-dd");
    public static WeekSummary? Week(DateTime monday) => All.Weeks.GetValueOrDefault(Key(monday));
    public static void SaveWeek(DateTime monday, WeekSummary s) { All.Weeks[Key(monday)] = s; Save(); }

    public static List<string>? NoteFor(Guid id) => All.Notes.GetValueOrDefault(id.ToString())?.Bullets;
    public static void SaveNote(Guid id, List<string> bullets)
    {
        All.Notes[id.ToString()] = new Note { Bullets = bullets, Date = DateTime.Now };
        if (All.Notes.Count > 200)
            foreach (var old in All.Notes.OrderBy(kv => kv.Value.Date).Take(All.Notes.Count - 200).ToList()) All.Notes.Remove(old.Key);
        Save();
    }

    /// Short dictations don't need a summary.
    public static bool WorthIt(HistoryEntry e) => Stats.Words(e.Cleaned) >= 60;

    /// Cloud when Fast is on, otherwise the writing model on this PC when it's downloaded.
    public static bool InCloud => Settings.Current.CloudEnabled;
    public static bool Available => InCloud || PrivateWriter.IsReady;
    /// How many words of dictations a summary reads at once (the Mac's answerWordBudget).
    private static int Budget => InCloud ? 2_500 : 1_400;

    private const string WeekInstructions = """
        You summarise one week of a person's own dictated messages and notes, written to them in the second person ("You ...").
        Be specific: name the projects, people, places and apps that appear. Never invent anything that is not in the text.
        Plain English. No em dashes, no semicolons, no markdown, no headings, no bold.
        Reply in exactly this format and nothing else:
        SUMMARY: two or three sentences on what the week was mostly about.
        TOPICS: up to five short topics, separated by commas.
        TODO:
        - up to five things the person said they would do, need to do, or asked someone else to do, each starting with a verb
        If there are no to-dos, write TODO: none
        """;

    private const string NoteInstructions = """
        You summarise one dictated note or message for the person who said it.
        Reply with one to three short bullet points, each on its own line starting with "- ".
        Keep names, numbers and dates exactly as written. Never add anything that is not in the text.
        Plain English. No em dashes, no semicolons, no markdown, no headings.
        """;

    private static Task<string> Ask(string instructions, string prompt, int maxTokens, double cloudSeconds, double localSeconds)
    {
        if (InCloud) return SaydApi.Chat(instructions, prompt, maxTokens, TimeSpan.FromSeconds(cloudSeconds), kind: "summary");
        if (!PrivateWriter.IsReady) throw new InvalidOperationException("No writing model");
        return PrivateWriter.Respond(instructions, prompt, maxTokens, TimeSpan.FromSeconds(localSeconds));
    }

    public static async Task<WeekSummary> MakeWeek(List<HistoryEntry> entries)
    {
        const int perEntry = 140;
        int used = 0;
        var lines = new List<string>();
        // Newest first, so a busy week keeps its latest dictations, then put back in order.
        foreach (var e in entries.OrderByDescending(e => e.Date))
        {
            var words = e.Cleaned.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (words.Length < 3) continue;
            int count = Math.Min(words.Length, perEntry);
            if (used + count > Budget) break;
            used += count;
            lines.Add($"[{e.Date:ddd}, {e.AppName ?? "an app"}] {string.Join(" ", words.Take(perEntry))}");
        }
        lines.Reverse();
        var prompt = "Here are this week's dictations, one per line:\n\n" + string.Join("\n", lines);
        var reply = await Ask(WeekInstructions, prompt, 900, 25, 60);
        var result = ParseWeek(reply);
        result.Dictations = entries.Count;
        result.MadeInCloud = InCloud;
        return result;
    }

    public static async Task<List<string>> MakeNote(HistoryEntry e)
    {
        var text = string.Join(" ", e.Cleaned.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Take(Budget));
        var reply = await Ask(NoteInstructions, $"<note>\n{text}\n</note>", 500, 15, 40);
        var bullets = reply.Split('\n').Select(CleanLine).Where(l => l.Length > 0).ToList();
        return (bullets.Count == 0 ? new List<string> { CleanLine(reply) } : bullets).Take(3).ToList();
    }

    /// Reads the SUMMARY / TOPICS / TODO reply. Anything unexpected becomes the summary itself.
    public static WeekSummary ParseWeek(string reply)
    {
        string summary = "";
        var topics = new List<string>();
        var todos = new List<string>();
        bool inTodos = false;
        foreach (var raw in reply.Split('\n'))
        {
            var line = raw.Trim();
            var upper = line.ToUpperInvariant();
            if (upper.StartsWith("SUMMARY:")) { summary = line[8..].Trim(); inTodos = false; }
            else if (upper.StartsWith("TOPICS:"))
            {
                topics = line[7..].Split(',').Select(CleanLine).Where(t => t.Length > 0 && !t.Equals("none", StringComparison.OrdinalIgnoreCase)).ToList();
                inTodos = false;
            }
            else if (upper.StartsWith("TODO"))
            {
                inTodos = true;
                int colon = line.IndexOf(':');
                var item = CleanLine(colon >= 0 ? line[(colon + 1)..] : "");
                if (item.Length > 0 && !item.Equals("none", StringComparison.OrdinalIgnoreCase)) todos.Add(item);
            }
            else if (inTodos)
            {
                var item = CleanLine(line);
                if (item.Length > 0 && !item.Equals("none", StringComparison.OrdinalIgnoreCase)) todos.Add(item);
            }
            else if (summary.Length > 0 && topics.Count == 0 && line.Length > 0) summary += " " + line;
        }
        if (summary.Length == 0) summary = CleanLine(reply);
        return new WeekSummary { Summary = summary, Topics = topics.Take(5).ToList(), Todos = todos.Take(5).ToList() };
    }

    /// Drops list markers, quotes and stray markdown, and starts with a capital letter.
    private static string CleanLine(string text)
    {
        var line = text.Trim();
        while (line.Length > 0 && "-*•·".Contains(line[0])) line = line[1..].Trim();
        line = Regex.Replace(line, @"^\d{1,2}[.)]\s+", "");
        line = line.Replace("**", "").Replace("—", ", ").Trim(' ', '"', '\'');
        return line.Length > 0 ? char.ToUpperInvariant(line[0]) + line[1..] : line;
    }
}
