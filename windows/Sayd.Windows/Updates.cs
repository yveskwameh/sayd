using System;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.UI.Dispatching;
using Velopack;

namespace Sayd;

/// Keeps Sayd up to date by itself (Velopack). Updates download quietly in the background, only the parts that
/// changed, and install when Sayd restarts: from the update card, or the next time it starts anyway.
/// Next to the releases sits update.json, written when a release is published:
///   "important": a version. Copies older than it show the update more clearly (the pill, a highlighted card).
///   "minimum":   a version. Copies older than it can't dictate until they update (a broken build, or a server change).
/// Only the installed app (from Setup.exe) updates; a copy run from a zip or from Visual Studio says so instead.
internal static class Updates
{
    /// Where the releases live: Cloudflare R2 (bucket sayd-downloads, folder windows) behind download.getsayd.xyz.
    public const string Feed = "https://download.getsayd.xyz/windows";

    public enum State { Idle, Checking, Downloading, Ready, UpToDate, Failed, NotInstalled }

    public static State Now { get; private set; } = State.Idle;
    /// Download progress, 0 to 100.
    public static int Progress { get; private set; }
    /// The version waiting to be installed, like "0.3.14".
    public static string? NewVersion { get; private set; }
    /// What's new, from the release notes (plain text, first lines only).
    public static string Notes { get; private set; } = "";
    /// This copy is older than the last important release.
    public static bool Important { get; private set; }
    /// This copy is older than the minimum: dictation waits until it updates.
    public static bool Required { get; private set; }

    /// Raised on the UI thread whenever any of the above changes.
    public static event Action? Changed;

    private static UpdateManager? manager;
    private static UpdateInfo? pending;
    private static DispatcherQueue? queue;
    private static DispatcherQueueTimer? timer;
    private static readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(15) };

    /// This copy's version, like "0.3.14": the installed version, or the one it was built with.
    public static string Version
    {
        get
        {
            try { if (manager?.IsInstalled == true && manager.CurrentVersion is { } v) return Plain(v.ToString()); } catch { }
            var asm = typeof(Updates).Assembly.GetName().Version;
            return asm == null ? "0.0.0" : $"{asm.Major}.{asm.Minor}.{Math.Max(asm.Build, 0)}";
        }
    }

    /// Starts checking: a quarter of a minute after Sayd opens, then every four hours.
    public static void Start(DispatcherQueue q)
    {
        queue = q;
#if SAYD_STORE
        // The Microsoft Store build: the Store installs updates itself, so Sayd doesn't check.
        Set(State.NotInstalled);
        return;
#endif
        try { manager = new UpdateManager(Feed); }
        catch (Exception e) { App.Log(e); }
        timer = q.CreateTimer();
        timer.Interval = TimeSpan.FromSeconds(15);
        timer.Tick += (_, _) =>
        {
            timer.Interval = TimeSpan.FromHours(4);
            _ = Check();
        };
        timer.Start();
    }

    /// Looks for a new version and downloads it. manual: the person asked (Settings), so "Up to date" is shown.
    public static async Task Check(bool manual = false)
    {
        if (Now is State.Checking or State.Downloading or State.Ready) return;
        if (manager == null || !manager.IsInstalled) { Set(State.NotInstalled); return; }
        Set(State.Checking);
        try
        {
            var flags = await ReadFlags();
            var info = await manager.CheckForUpdatesAsync();
            Required = flags.minimum != null && Older(Version, flags.minimum);
            Important = Required || (flags.important != null && Older(Version, flags.important));
            if (info == null) { Set(State.UpToDate); return; }

            NewVersion = Plain(info.TargetFullRelease.Version.ToString());
            Notes = Summary(info.TargetFullRelease.NotesMarkdown ?? "");
            Progress = 0;
            Set(State.Downloading);
            await manager.DownloadUpdatesAsync(info, progress: p => queue?.TryEnqueue(() => { Progress = p; Changed?.Invoke(); }));
            pending = info;
            Set(State.Ready);
            if (Important) queue?.TryEnqueue(() => App.Shared.UpdateReady());
        }
        catch (Exception e)
        {
            App.Log(e);
            Set(State.Failed);
        }
    }

    /// Installs the downloaded update and opens Sayd again, about two seconds.
    public static void Restart()
    {
        if (manager == null || pending == null) return;
        try
        {
            App.Shared.BeforeUpdateRestart();
            manager.ApplyUpdatesAndRestart(pending.TargetFullRelease);
        }
        catch (Exception e) { App.Log(e); Set(State.Failed); }
    }

    /// One line for Settings and the tray panel.
    public static string StatusLine => Now switch
    {
        State.Checking => "Checking for updates...",
        State.Downloading => $"Downloading Sayd {NewVersion}, {Progress}%",
        State.Ready => $"Sayd {NewVersion} is ready. Restart to update",
        State.UpToDate => "Sayd is up to date",
        State.Failed => "Couldn't check for updates. Try again later",
#if SAYD_STORE
        State.NotInstalled => "Sayd updates through the Microsoft Store",
#else
        State.NotInstalled => "Updates work in the installed app (from Setup.exe)",
#endif
        _ => "Sayd checks for updates by itself",
    };

    // MARK: Helpers

    private static void Set(State s)
    {
        void apply() { Now = s; Changed?.Invoke(); }
        if (queue != null && !queue.HasThreadAccess) queue.TryEnqueue(apply); else apply();
    }

    private sealed record Flags(string? important, string? minimum);

    /// update.json beside the releases. Missing or unreadable: nothing is important or required.
    private static async Task<Flags> ReadFlags()
    {
        try
        {
            // No cache-busting: Cloudflare's cache answers this (refreshed every 5 minutes), so scripts can't run up R2 reads.
            var json = await http.GetStringAsync($"{Feed}/update.json");
            using var doc = JsonDocument.Parse(json);
            string? read(string key) => doc.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String && v.GetString() is { Length: > 0 } s ? s : null;
            return new Flags(read("important"), read("minimum"));
        }
        catch { return new Flags(null, null); }
    }

    /// "0.3.14-beta+abc" is compared as 0.3.14.
    private static string Plain(string v)
    {
        int cut = v.IndexOfAny(new[] { '-', '+' });
        return cut > 0 ? v[..cut] : v;
    }

    private static bool Older(string mine, string than) =>
        System.Version.TryParse(Plain(mine), out var a) && System.Version.TryParse(Plain(than), out var b) && a < b;

    /// The first couple of lines of the release notes, without markdown marks.
    private static string Summary(string markdown)
    {
        var lines = markdown.Replace("\r", "").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var text = string.Join(" ", System.Linq.Enumerable.Take(System.Linq.Enumerable.Select(lines, l => l.TrimStart('#', '-', '*', ' ')), 2));
        return text.Length > 140 ? text[..137] + "..." : text;
    }
}
