using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;

namespace Sayd;

/// Sayd's own settings on this PC (the Mac keeps these in UserDefaults). Saved as JSON in %LOCALAPPDATA%\Sayd.
internal sealed class Settings
{
    public bool SetupDone { get; set; }
    /// Set once the microphone has opened for Sayd, like the Mac's microphone permission.
    public bool MicAllowed { get; set; }
    /// The talk key. Right Alt by default on Windows (decided by Yves, 6 Nov 2026), the key where the Mac's Right Option sits.
    public ushort TalkKey { get; set; } = Native.VK_RMENU;
    /// Fast (Sayd's cloud) or Private (on this PC). Fast by default until the private engine ships on Windows.
    public bool CloudEnabled { get; set; } = true;
    public int DailyGoal { get; set; } = 1500;
    /// instant, polish, structure or pidgin.
    public string WritingMode { get; set; } = "instant";
    /// Writing styles for particular apps, by process name (slack.exe). Apps not listed use WritingMode.
    public Dictionary<string, string> AppStyles { get; set; } = new();
    public List<string> Words { get; set; } = new();

    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd");
    private static readonly string FilePath = Path.Combine(Folder, "settings.json");

    public static Settings Current { get; } = Load();

    private static Settings Load()
    {
        try { if (File.Exists(FilePath)) return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new(); }
        catch (Exception e) { App.Log(e); }
        return new();
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Folder);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch (Exception e) { App.Log(e); }
    }
}
