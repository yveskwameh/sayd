using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading.Tasks;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

/// The app you're dictating into (FrontApp.swift): its name, program and path, for per-app styles, history and the pill.
internal sealed record FrontApp(string Name, string Program, string? ExePath)
{
    public static FrontApp? Current()
    {
        try
        {
            Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out uint pid);
            if (pid == 0 || pid == Environment.ProcessId) return null;
            using var p = Process.GetProcessById((int)pid);
            string program = p.ProcessName.ToLowerInvariant() + ".exe";
            string? path = null;
            try { path = p.MainModule?.FileName; } catch { } // apps running as administrator can't be read
            string name = Friendly(program, path, p.ProcessName);
            return new FrontApp(name, program, path);
        }
        catch { return null; }
    }

    private static readonly Dictionary<string, string> KnownNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["msedge.exe"] = "Microsoft Edge", ["chrome.exe"] = "Google Chrome", ["firefox.exe"] = "Firefox", ["olk.exe"] = "Outlook (new)",
        ["outlook.exe"] = "Outlook (classic)", ["winword.exe"] = "Word", ["excel.exe"] = "Excel", ["powerpnt.exe"] = "PowerPoint",
        ["code.exe"] = "Visual Studio Code", ["devenv.exe"] = "Visual Studio", ["notepad.exe"] = "Notepad", ["explorer.exe"] = "File Explorer",
        ["windowsterminal.exe"] = "Terminal", ["ms-teams.exe"] = "Microsoft Teams", ["slack.exe"] = "Slack", ["claude.exe"] = "Claude",
        ["chatgpt.exe"] = "ChatGPT", ["whatsapp.exe"] = "WhatsApp", ["discord.exe"] = "Discord", ["notion.exe"] = "Notion",
        ["cursor.exe"] = "Cursor", ["thunderbird.exe"] = "Thunderbird", ["onenote.exe"] = "OneNote", ["obsidian.exe"] = "Obsidian",
    };

    /// A program's name for people ("chatgpt.exe" is "ChatGPT"), for lists of apps that aren't open (Settings, Writing styles).
    public static string NameFor(string program, string? path = null) =>
        Friendly(program, path ?? FindExe(program), System.IO.Path.GetFileNameWithoutExtension(program));

    /// Where a program is installed, so its real icon can show: the App Paths list Windows keeps for installers,
    /// then a running copy. Null when neither knows it.
    public static string? FindExe(string program)
    {
        foreach (var hive in new[] { Microsoft.Win32.Registry.CurrentUser, Microsoft.Win32.Registry.LocalMachine })
        {
            try
            {
                using var k = hive.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\" + program);
                if (k?.GetValue(null) is string p && p.Trim('"') is var clean && System.IO.File.Exists(clean)) return clean;
            }
            catch { }
        }
        try
        {
            foreach (var proc in Process.GetProcessesByName(System.IO.Path.GetFileNameWithoutExtension(program)))
                using (proc) { try { if (proc.MainModule?.FileName is string f) return f; } catch { } }
        }
        catch { }
        return null;
    }

    private static string Friendly(string program, string? path, string processName)
    {
        if (KnownNames.TryGetValue(program, out var known)) return known;
        try
        {
            if (path != null)
            {
                var info = FileVersionInfo.GetVersionInfo(path);
                if (!string.IsNullOrWhiteSpace(info.FileDescription) && info.FileDescription.Length < 40) return info.FileDescription.Trim();
                if (!string.IsNullOrWhiteSpace(info.ProductName) && info.ProductName.Length < 40) return info.ProductName.Trim();
            }
        }
        catch { }
        return processName.Length > 0 ? char.ToUpperInvariant(processName[0]) + processName[1..] : program;
    }
}

/// Real app icons for history rows and the pill, looked up once and kept (AppIcons in Stats.swift).
internal static class AppIcons
{
    private static readonly Dictionary<string, BitmapImage?> Cache = new(StringComparer.OrdinalIgnoreCase);
    private static readonly Dictionary<string, Task<BitmapImage?>> Loading = new(StringComparer.OrdinalIgnoreCase);

    /// The icon if it's already loaded; otherwise starts loading it and returns null.
    public static BitmapImage? Cached(string? exePath) => exePath != null && Cache.TryGetValue(exePath, out var b) ? b : null;

    private static readonly Dictionary<string, DateTime> Failed = new(StringComparer.OrdinalIgnoreCase);

    public static Task<BitmapImage?> Get(string? exePath)
    {
        if (string.IsNullOrEmpty(exePath)) return Task.FromResult<BitmapImage?>(null);
        if (Cache.TryGetValue(exePath, out var hit)) return Task.FromResult(hit);
        // A failed look-up is tried again after a minute, not given up for good.
        if (Failed.TryGetValue(exePath, out var when) && (DateTime.Now - when).TotalSeconds < 60) return Task.FromResult<BitmapImage?>(null);
        if (Loading.TryGetValue(exePath, out var pending)) return pending;
        var task = Load(exePath);
        Loading[exePath] = task;
        return task;
    }

    /// Where else the same icon can be read. Store apps like Notepad live in WindowsApps, which Sayd may not be
    /// allowed to open; Windows keeps a launcher with the same icon in the Windows folder, and installers list theirs.
    private static IEnumerable<string> Candidates(string path)
    {
        yield return path;
        var file = System.IO.Path.GetFileName(path);
        var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        yield return System.IO.Path.Combine(windows, "System32", file);
        yield return System.IO.Path.Combine(windows, file);
        if (FrontApp.FindExe(file.ToLowerInvariant()) is string listed) yield return listed;
    }

    private static async Task<BitmapImage?> Load(string path)
    {
        BitmapImage? image = null;
        foreach (var candidate in Candidates(path))
        {
            if (!candidate.Equals(path, StringComparison.OrdinalIgnoreCase) && !System.IO.File.Exists(candidate)) continue;
            try
            {
                var file = await Windows.Storage.StorageFile.GetFileFromPathAsync(candidate);
                using var thumb = await file.GetThumbnailAsync(Windows.Storage.FileProperties.ThumbnailMode.SingleItem, 64,
                                                               Windows.Storage.FileProperties.ThumbnailOptions.UseCurrentScale);
                if (thumb != null)
                {
                    image = new BitmapImage();
                    await image.SetSourceAsync(thumb);
                    break;
                }
            }
            catch { image = null; }
        }
        if (image != null) { Cache[path] = image; Failed.Remove(path); }
        else Failed[path] = DateTime.Now;
        Loading.Remove(path);
        return image;
    }
}
