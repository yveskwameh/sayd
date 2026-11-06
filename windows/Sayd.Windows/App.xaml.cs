using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using H.NotifyIcon;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

/// Sayd's brain (AppState.swift): the tray icon, the talk key, one dictation at a time, the pill, history.
public partial class App : Application
{
    public static App Shared => (App)Current;

    private MainWindow? window;
    private TaskbarIcon? tray;
    private TalkKey? talkKey;
    private PillWindow? pill;
    private readonly Recorder recorder = new();
    private DispatcherQueue queue = null!;

    /// Something changed that the window or the pill shows. Raised on the UI thread.
    public event Action? Changed;
    /// A short message for the window's toast ("Copied to your clipboard").
    public event Action<string>? Toast;

    public string Status { get; private set; } = "Starting";

    public App()
    {
        InitializeComponent();
        // Test builds: any crash is written to the shared project folder (Z:\windows\last-crash.txt), so it can be read from the Mac.
        UnhandledException += (_, e) => { Log(e.Exception); };
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Log(e.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, e) => Log(e.Exception);
    }

    public static void Log(Exception? e)
    {
        var text = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}\n{e}\n\n";
        foreach (var dir in new[] { @"Z:\windows", System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd") })
        {
            try { System.IO.Directory.CreateDirectory(dir); System.IO.File.AppendAllText(System.IO.Path.Combine(dir, "last-crash.txt"), text); } catch { }
        }
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        CloseOldCopy();
        queue = DispatcherQueue.GetForCurrentThread();
        // Sayd keeps running from the tray when its window closes, like the menu bar app on the Mac.
        DispatcherShutdownMode = DispatcherShutdownMode.OnExplicitShutdown;
        Ducker.End(); // in case Sayd quit while the music was lowered

        CreateTray();
        try
        {
            talkKey = new TalkKey(queue) { Combo = Settings.Current.Talk };
            talkKey.Pressed += KeyPressed;
            talkKey.Released += KeyReleased;
            talkKey.OnEscape = EscapePressed;
            talkKey.Seen += (vk, down, injected) => { if (!injected) queue.TryEnqueue(() => KeySeen?.Invoke(vk, down)); };
            SetStatus($"Hold {TalkKeyShort} and talk");
        }
        catch (Exception e) { SetStatus(e.Message); }

        recorder.Level += level => queue.TryEnqueue(() => PushLevel(level));
        try { pill = new PillWindow(); } catch (Exception e) { Log(e); }

        OpenWindow();
    }

    /// A new start closes a copy that's still running, so a rebuild never finds the old one in the way.
    private static void CloseOldCopy()
    {
        try
        {
            using var me = Process.GetCurrentProcess();
            foreach (var other in Process.GetProcessesByName(me.ProcessName))
            {
                using (other)
                {
                    if (other.Id == me.Id) continue;
                    try { other.Kill(); other.WaitForExit(3000); } catch { }
                }
            }
        }
        catch (Exception e) { Log(e); }
    }

    private void CreateTray()
    {
        var menu = new MenuFlyout();
        var open = new MenuFlyoutItem { Text = "Open Sayd" };
        open.Command = new RelayCommand(OpenWindow);
        var gallery = new MenuFlyoutItem { Text = "Component gallery" };
        gallery.Command = new RelayCommand(() => new GalleryWindow().Activate());
        var quit = new MenuFlyoutItem { Text = "Quit Sayd" };
        quit.Command = new RelayCommand(Quit);
        menu.Items.Add(open);
        menu.Items.Add(gallery);
        menu.Items.Add(quit);

        tray = new TaskbarIcon
        {
            ToolTipText = "Sayd",
            IconSource = new BitmapImage(new Uri("ms-appx:///Assets/Sayd.ico")),
            ContextFlyout = menu,
            NoLeftClickDelay = true,
            LeftClickCommand = new RelayCommand(OpenWindow),
        };
        tray.ForceCreate(false);
    }

    public void OpenWindow()
    {
        if (window == null)
        {
            window = new MainWindow();
            window.Closed += (_, _) => window = null; // really closed, so tray-only memory can be measured
        }
        window.Activate();
    }

    /// Brings the Sayd window to the front, for example when the browser hands back Google sign-in.
    public void BringToFront()
    {
        OpenWindow();
        if (window != null) Native.SetForegroundWindow(WinRT.Interop.WindowNative.GetWindowHandle(window));
    }

    private void Quit()
    {
        Ducker.End();
        talkKey?.Dispose();
        tray?.Dispose();
        pill?.Close();
        window?.Close();
        Exit();
    }

    public void SetStatus(string s)
    {
        Status = s;
        Changed?.Invoke();
        if (tray != null) tray.ToolTipText = $"Sayd: {s}";
    }

    public static string MemoryLine()
    {
        using var me = Process.GetCurrentProcess();
        me.Refresh();
        static double mb(long b) => b / 1024.0 / 1024.0;
        return $"{mb(me.PrivateMemorySize64):0} MB private, {mb(me.WorkingSet64):0} MB in use";
    }

    public void Flash(string text) => Toast?.Invoke(text);

    public void Copy(string text)
    {
        Paster.Copy(text);
        Flash("Copied to your clipboard");
    }

    // MARK: Talk key

    internal TalkCombo TalkCombo => talkKey?.Combo ?? Settings.Current.Talk;
    public string TalkKeyShort => TalkCombo.Short;
    /// True while the talk key is held, so the setup keyboard can light it up.
    public bool TalkKeyDown => talkKey?.IsDown ?? false;
    /// Every key you press (code, down), for the setup keyboard.
    public event Action<ushort, bool>? KeySeen;

    internal void SetTalkKey(TalkCombo combo)
    {
        if (talkKey != null) talkKey.Combo = combo;
        Settings.Current.Talk = combo.Copy();
        Settings.Current.Save();
        SetStatus($"Hold {TalkKeyShort} and talk");
    }

    /// While recording a new talk key every key comes here and nothing reaches other apps or starts dictation.
    internal bool RecordKeys(Action<KeyKind, ushort, HashSet<ushort>>? handler) => talkKey?.Record(handler) ?? false;

    // MARK: Dictation

    public enum Phase { Idle, Listening, Working }
    public enum Notice { None, Pasted, NothingHeard, Error, Limit }

    public Phase CurrentPhase { get; private set; } = Phase.Idle;
    /// Writing with an AI style ("Polishing") rather than just writing down.
    public bool Polishing { get; private set; }
    public bool HandsFree { get; private set; }
    public DateTime? RecordingStartedAt { get; private set; }
    internal FrontApp? TargetApp { get; private set; }
    public Notice CurrentNotice { get; private set; }
    public string NoticeText { get; private set; } = "";
    public int NoticeWords { get; private set; }
    /// The last few loudness readings, newest last. Drives the pill's waveform and the setup mic test.
    public float[] Levels { get; } = new float[14];
    public string LastTranscript { get; private set; } = "";
    private string lastRaw = "";

    /// Setup's key test: pressing the talk key counts a hit instead of recording.
    public bool KeyTesting { get; set; }
    public event Action? KeyTested;

    /// Setup's practice screens: the result shows in the window instead of being pasted.
    public bool Practicing { get; set; }
    /// The style for practice (Polish for the second one), or null for Instant.
    public string? PracticeStyle { get; set; }
    public event Action<string, string>? Practiced;

    /// Live loudness, 0 to 1, on the UI thread.
    public event Action<float>? MicLevel;
    public bool MicTesting { get; private set; }
    /// The microphone wouldn't open (Windows privacy settings, or no microphone).
    public bool MicFailed { get; private set; }

    private bool busy;
    private int noticeToken;
    private DateTime lastLevelAt;

    private void SetPhase(Phase p) { CurrentPhase = p; Changed?.Invoke(); }

    private void PushLevel(float level)
    {
        MicLevel?.Invoke(level);
        if ((DateTime.Now - lastLevelAt).TotalSeconds < 0.04) return;
        lastLevelAt = DateTime.Now;
        Array.Copy(Levels, 1, Levels, 0, Levels.Length - 1);
        Levels[^1] = level;
        pill?.Levels();
    }

    /// Opens the microphone for Sayd (setup's Allow microphone). Windows has no prompt for desktop apps, so this
    /// simply tries it: if it opens, the mic test starts; if Windows blocks it, setup shows how to switch it on.
    public bool AllowMicrophone()
    {
        MicFailed = false;
        StartMicTest();
        if (MicTesting) { Settings.Current.MicAllowed = true; Settings.Current.Save(); }
        Changed?.Invoke();
        return MicTesting;
    }

    public void StartMicTest()
    {
        if (MicTesting || recorder.IsRecording || CurrentPhase != Phase.Idle) return;
        try { recorder.Start(keep: false); MicTesting = true; MicFailed = false; }
        catch (Exception e) { MicFailed = true; Log(e); }
    }

    public void StopMicTest()
    {
        if (!MicTesting) return;
        recorder.Cancel();
        MicTesting = false;
        Array.Clear(Levels);
    }

    /// Start or stop a dictation with a click (the practice screens and Home's talk button).
    public void ToggleDictation()
    {
        if (CurrentPhase == Phase.Listening) { HandsFree = false; _ = Finish(); }
        else if (Begin()) { HandsFree = true; ShowPill(); } // clicked: it keeps listening until clicked again
    }

    private void KeyPressed()
    {
        if (KeyTesting) { KeyTested?.Invoke(); Changed?.Invoke(); return; }
        // A press while hands-free finishes the dictation.
        if (HandsFree && CurrentPhase == Phase.Listening) { HandsFree = false; ignoreNextRelease = true; _ = Finish(); return; }
        Begin();
    }

    private bool ignoreNextRelease;

    private void KeyReleased(bool valid, bool isTap, double held)
    {
        if (KeyTesting) { Changed?.Invoke(); return; }
        if (ignoreNextRelease) { ignoreNextRelease = false; return; }
        if (HandsFree || CurrentPhase != Phase.Listening) return;
        // A quick tap starts hands-free: talk, then press the talk key again to finish (Esc cancels).
        if (isTap) { HandsFree = true; ShowPill(); Changed?.Invoke(); return; }
        if (!valid) { Cancel(); return; } // another key was pressed with it: that was a shortcut, not dictation
        _ = Finish();
    }

    /// Esc while hands-free cancels the dictation. Runs inside the keyboard hook, so the work itself waits a moment.
    private bool EscapePressed()
    {
        if (!HandsFree || CurrentPhase != Phase.Listening) return false;
        queue.TryEnqueue(() => { HandsFree = false; Cancel(); });
        return true;
    }

    /// The Done button on the hands-free pill.
    public void FinishHandsFree()
    {
        if (!HandsFree) return;
        HandsFree = false;
        _ = Finish();
    }

    private bool Begin()
    {
        if (busy || CurrentPhase == Phase.Listening) return false;
        if (SaydApi.Token == null) { ShowError("Sign in to Sayd first"); return false; }
        StopMicTest();
        TargetApp = FrontApp.Current();
        if (TargetApp?.ExePath != null) _ = AppIcons.Get(TargetApp.ExePath);
        try { recorder.Start(); MicFailed = false; }
        catch (Exception e) { MicFailed = true; Log(e); ShowError("Couldn't start the microphone"); return false; }
        noticeToken++;
        CurrentNotice = Notice.None;
        Array.Clear(Levels);
        RecordingStartedAt = DateTime.Now;
        // Keep music and videos out of the mic while you talk.
        if (!Practicing) Ducker.Begin();
        SetPhase(Phase.Listening);
        SetStatus("Listening...");
        ShowPill();
        return true;
    }

    private void Cancel()
    {
        recorder.Cancel();
        Ducker.End();
        HandsFree = false;
        SetPhase(Phase.Idle);
        SetStatus($"Hold {TalkKeyShort} and talk");
        HidePill();
    }

    private string StyleFor(FrontApp? app)
    {
        if (Practicing) return PracticeStyle ?? "instant";
        var s = Settings.Current;
        return app != null && s.AppStyles.TryGetValue(app.Program, out var mode) ? mode : s.WritingMode;
    }

    private async Task Finish()
    {
        if (!recorder.IsRecording) return;
        var wav = recorder.Stop();
        Ducker.End();
        double spoke = RecordingStartedAt is DateTime t ? (DateTime.Now - t).TotalSeconds : 0;
        HandsFree = false;
        if (wav == null) { SetPhase(Phase.Idle); ShowNotice(Notice.NothingHeard, "", 3); return; }
        busy = true;
        var style = StyleFor(TargetApp);
        Polishing = false;
        SetPhase(Phase.Working);
        SetStatus("Writing...");
        var watch = Stopwatch.StartNew();
        try
        {
            var raw = await SaydApi.Transcribe(wav);
            if (raw.Length == 0) { SetPhase(Phase.Idle); ShowNotice(Notice.NothingHeard, "", 3); return; }
            var text = Store.ApplyDictionary(raw);
            string? engine = null;
            if (Writer.UsesAI(style) && Settings.Current.CloudEnabled)
            {
                Polishing = true;
                Changed?.Invoke();
                try { text = Store.ApplyDictionary(await Writer.Rewrite(raw, style)); engine = "Sayd cloud"; }
                catch (Exception e) { Log(e); style = "instant"; } // the Mac pastes the instant version when the AI fails
            }
            else style = "instant";
            if (Practicing) { Practiced?.Invoke(raw, text); SetPhase(Phase.Idle); HidePill(); SetStatus("Practice done"); return; }

            await Paster.Paste(text);
            LastTranscript = text;
            lastRaw = raw;
            Store.Add(new HistoryEntry
            {
                Raw = raw, Cleaned = text, AppName = TargetApp?.Name, Program = TargetApp?.Program, ExePath = TargetApp?.ExePath,
                Mode = style, Seconds = watch.Elapsed.TotalSeconds, Engine = engine, SpeakSeconds = spoke,
            });
            SetPhase(Phase.Idle);
            SetStatus($"Pasted in {watch.Elapsed.TotalSeconds:0.0} s");
            ShowNotice(Notice.Pasted, "", 4, Stats.Words(text));
        }
        catch (SaydApi.ApiError e) when (e.Code == "weekly_limit")
        {
            SetPhase(Phase.Idle);
            ShowNotice(Notice.Limit, "This week's cloud words are used up", 5);
        }
        catch (Exception e)
        {
            Log(e);
            SetPhase(Phase.Idle);
            ShowError(e is System.Net.Http.HttpRequestException or TaskCanceledException ? "No internet. Try again" : e.Message);
        }
        finally { busy = false; Polishing = false; Changed?.Invoke(); }
    }

    /// The pill's Undo: takes the pasted text back out.
    public void UndoPaste()
    {
        if (CurrentNotice != Notice.Pasted) return;
        Paster.Undo();
        HidePill();
    }

    /// The pill's Original: swaps what Sayd wrote for exactly what you said.
    public async void PasteOriginal()
    {
        if (CurrentNotice != Notice.Pasted || lastRaw.Length == 0) return;
        HidePill();
        Paster.Undo();
        await Task.Delay(60);
        await Paster.Paste(lastRaw);
    }

    private void ShowError(string message)
    {
        SetStatus(message);
        ShowNotice(Notice.Error, message, 3.5);
    }

    private void ShowNotice(Notice kind, string text, double seconds, int words = 0)
    {
        CurrentNotice = kind;
        NoticeText = text;
        NoticeWords = words;
        int token = ++noticeToken;
        Changed?.Invoke();
        if (!Practicing) ShowPill();
        var timer = queue.CreateTimer();
        timer.Interval = TimeSpan.FromSeconds(seconds);
        timer.IsRepeating = false;
        timer.Tick += (_, _) =>
        {
            if (token != noticeToken || CurrentPhase != Phase.Idle) return;
            CurrentNotice = Notice.None;
            HidePill();
            Changed?.Invoke();
        };
        timer.Start();
    }

    private void ShowPill() { if (Settings.Current.ShowPill && !KeyTesting) pill?.Show(); }
    private void HidePill() => pill?.Hide();
}
