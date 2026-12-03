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
    public TalkCombo Talk { get; set; } = TalkCombo.RightAlt;
    /// Fast (Sayd's cloud) or Private (on this PC). Fast by default until the private engine ships on Windows.
    public bool CloudEnabled { get; set; } = true;
    public int DailyGoal { get; set; } = 1500;
    /// instant, polish, structure or pidgin.
    /// New installs start on Structure (Yves, 11 Nov 2026). Anyone with saved settings keeps the style saved there.
    public string WritingMode { get; set; } = "structure";
    /// The account was signed in on another computer, which signed this one out (one computer per account).
    /// The sign-in screen says so until someone signs in again.
    public bool SignedOutElsewhere { get; set; }
    /// Writing styles for particular apps, by process name (slack.exe). Apps not listed use WritingMode.
    public Dictionary<string, string> AppStyles { get; set; } = new();
    /// What happens to music and videos while you talk: lower or nothing (Settings, General on the Mac).
    public string WhileTalking { get; set; } = "lower";
    /// A volume Sayd lowered and hasn't put back yet (so it can be put back after a crash).
    public float? LoweredFrom { get; set; }
    public float? LoweredTo { get; set; }
    /// Where the pill appears: bottom, top or cursor.
    public string PillSpot { get; set; } = "bottom";
    public bool ShowPill { get; set; } = true;
    /// Anonymous crash reports to Sentry (CrashReports.cs). On by default, like the Mac.
    public bool ShareCrashReports { get; set; } = true;
    public bool WeeklyRecap { get; set; } = true;
    public string RecapHiddenWeek { get; set; } = "";
    /// While you talk: lower, mute, pause or nothing. Only when using speakers (headphones barely reach the mic).
    public bool SpeakersOnly { get; set; } = true;

    // General
    public bool OpenWindowAtLaunch { get; set; } = true;
    public bool PlaySounds { get; set; } = true;
    public bool CopyOnly { get; set; }
    /// Hands-free finishes and pastes after 10 seconds of quiet.
    public bool HandsFreeAutoStop { get; set; } = true;
    /// light, dark or system.
    public string Theme { get; set; } = "system";
    /// The microphone's Windows ID, or empty for Automatic (the default microphone).
    public string MicrophoneId { get; set; } = "";
    /// Days of history kept: 0 off, 30, 365, or -1 always.
    public int HistoryKeepDays { get; set; } = -1;
    /// Days each dictation's recording is kept (Recordings.cs, 3 Dec 2026): 0 off, 7, 30 (default), or -1 always.
    public int RecordingKeepDays { get; set; } = 30;
    /// Speech: cloud (Whisper through Sayd) or private (Whisper on this PC).
    public string Speech { get; set; } = "cloud";
    /// Instant cleanup rules (TextCleaner.swift CleanupOptions).
    public CleanupOptions Cleanup { get; set; } = new();
    /// Your own settings for each AI style (StyleTuning), by style.
    public Dictionary<string, StyleTuning> Tunings { get; set; } = new();
    /// Sayd is paused until then (the tray panel's Pause for 1 hour).
    public DateTime? PausedUntil { get; set; }

    // What was already celebrated, so nothing pops up twice (CelebrationCheck).
    public bool CelebrationsSeeded { get; set; }
    public int CelebratedLevel { get; set; }
    public int CelebratedStreak { get; set; }
    public List<string> CelebratedBadges { get; set; } = new();
    public string CelebratedGoalDay { get; set; } = "";
    /// The week the limit sheet was last shown.
    public string LimitSheetWeek { get; set; } = "";
    /// A code from a sayd://gift link that came while signed out. It opens as soon as someone signs in.
    public string? PendingGift { get; set; }
    /// When Pro started on this PC, for "member since" on the founding member card.
    public DateTime? ProSince { get; set; }
    /// The share window's last choices (design, background, size), kept like the Mac's @AppStorage.
    public string ShareDesign { get; set; } = "sayd";
    public string ShareBackground { get; set; } = "spoken";
    public string ShareSize { get; set; } = "portrait";
    /// The Dictionary fills itself (Pro): Sayd adds names and words you use often (the switch on the Dictionary page).
    public bool LearnWords { get; set; } = true;
    /// Learn how I write (Pro): StyleLearner reads History on this PC. On unless switched off in Writing styles.
    public bool LearnStyle { get; set; } = true;
    /// Free's weekly taste of Pro: words written with Pro styles this week, and which week ("2026-46").
    public int TasteWords { get; set; }
    public string TasteWeek { get; set; } = "";
    /// Words removed from the Dictionary, lowercased. Sayd never learns these again.
    public List<string> LearnDismissed { get; set; } = new();
    /// Feedback (Feedback.cs): when the week question was last asked, which moments were used, dictations that went
    /// through, the last failure, and the thumbs count.
    public DateTime? FeedbackWeekAskedAt { get; set; }
    public List<string> FeedbackMoments { get; set; } = new();
    public int? FeedbackGood { get; set; }
    public DateTime? FeedbackLastFailureAt { get; set; }
    public string? FeedbackLastError { get; set; }
    public int FeedbackSinceThumbs { get; set; }
    public bool FeedbackThumbsNext { get; set; }
    public DateTime? FeedbackProSince { get; set; }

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
