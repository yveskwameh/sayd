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
    /// The UI thread's queue, for work that finishes in the background (WordLearner).
    internal DispatcherQueue Queue => queue;

    /// Something changed that the window or the pill shows. Raised on the UI thread.
    public event Action? Changed;
    /// A short message for the window's toast ("Copied to your clipboard").
    public event Action<string>? Toast;

    public string Status { get; private set; } = "Starting";

    public App()
    {
        InitializeComponent();
        // Crashes are written to %LOCALAPPDATA%\Sayd\last-crash.txt. Debug builds also write to the shared project folder
        // (Z:\windows\last-crash.txt), so it can be read from the Mac; release builds never write anywhere else, because on a
        // real PC Z: can be someone's network drive (security plan item 9, 11 Nov 2026).
        // A mistake in drawing something is written down and Sayd keeps running, instead of closing on you mid-dictation.
        // Real crashes also go to Sayd as anonymous crash reports while that switch is on (CrashReports.cs).
        UnhandledException += (_, e) => { Log(e.Exception); CrashReports.Capture(e.Exception); e.Handled = true; };
        AppDomain.CurrentDomain.UnhandledException += (_, e) => { Log(e.ExceptionObject as Exception); CrashReports.Capture(e.ExceptionObject as Exception); };
        TaskScheduler.UnobservedTaskException += (_, e) => { Log(e.Exception); CrashReports.Capture(e.Exception); };
        CrashReports.Update();
    }

    public static void Log(Exception? e)
    {
        var text = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}\n{e}\n\n";
        var dirs = new List<string> { System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd") };
#if DEBUG
        dirs.Add(@"Z:\windows");
#endif
        foreach (var dir in dirs)
        {
            try { System.IO.Directory.CreateDirectory(dir); System.IO.File.AppendAllText(System.IO.Path.Combine(dir, "last-crash.txt"), text); } catch { }
        }
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        CloseOldCopy();
        queue = DispatcherQueue.GetForCurrentThread();
        // sayd:// links from the checkout and the email buttons (Links.cs).
        Links.Listen(link => queue.TryEnqueue(() => HandleLink(link)));
#if !SAYD_STORE
        Links.RegisterScheme();
#endif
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

        if (talkKey != null) talkKey.Shortcut = vk => queue.TryEnqueue(() => ShortcutPressed(vk));
        recorder.Level += level => queue.TryEnqueue(() => PushLevel(level));
        // New words from your dictations, once Sayd has settled in (the Dictionary fills itself, Pro).
        _ = System.Threading.Tasks.Task.Delay(20_000).ContinueWith(_ => queue.TryEnqueue(() => { WordLearner.Learn(force: true); StyleLearner.Learn(force: true); }));
        try { pill = new PillWindow(); } catch (Exception e) { Log(e); }
        Account.LimitCrossed += () => queue.TryEnqueue(() => { LimitSheetPending = true; LimitSheet?.Invoke(); });
        Account.Upgraded += founder => queue.TryEnqueue(() => Celebrate(new() { Celebration.Pro(founder, Account.FounderSeat) }));
        // A gift was opened: open the window and show who it's from. A gift link that failed says why.
        Account.GiftWasOpened += g => queue.TryEnqueue(() => { OpenWindow(); BringToFront(); Celebrate(new() { Celebration.GiftMoment(g) }); });
        Account.GiftFailed += why => queue.TryEnqueue(() => { OpenWindow(); Flash(why.Length > 0 ? why : "That gift couldn't be opened. Try the code in Plan and account."); });
        PruneHistory();
        FailedStore.Prune();
        Recordings.Prune();
        // Testing Try again: start Sayd with --fail-next-dictation and the next dictation fails on purpose.
        if (Environment.GetCommandLineArgs().Contains("--fail-next-dictation")) FailNextDictation = true;
        // Testing the feedback flow: --thumbs-next asks with thumbs after the next paste, --ask-week shows the week
        // question as soon as the window opens.
        if (Environment.GetCommandLineArgs().Contains("--thumbs-next")) { Settings.Current.FeedbackThumbsNext = true; Settings.Current.Save(); }
        if (Environment.GetCommandLineArgs().Contains("--ask-week")) PendingFeedback = new FeedbackSheet.Week("test");
        CelebrationCheck.Seed(Stats.Now);
        // Updates: checked a little after start, then every four hours; downloaded quietly, installed on restart.
        Updates.Start(queue);
        Updates.Changed += () => Changed?.Invoke();
        _ = Account.Refresh();

        // Started by Windows at sign-in: stay in the tray unless "Open this window when Sayd starts" is on.
        bool background = Environment.GetCommandLineArgs().Any(a => a == "--background") || StartedAtLogin();
        if (Links.Pending is string link) HandleLink(link);
        else if (!background || Settings.Current.OpenWindowAtLaunch) OpenWindow();
    }

    /// A sayd:// link: sayd://upgraded (the checkout's Back to Sayd) brings Sayd forward and re-checks the plan until the
    /// payment shows; sayd://open (every email button) brings it forward and refreshes the account.
    public void HandleLink(string link)
    {
        BringToFront();
        // sayd://apple?state=…&code=… from Sayd's server after Sign in with Apple (AppleAuth.cs).
        if (AppleAuth.Handle(link)) return;
        // sayd://gift?code=… from the gift page: opens the gift, or keeps it until sign-in.
        if (Uri.TryCreate(link, UriKind.Absolute, out var uri) && uri.Host.Equals("gift", StringComparison.OrdinalIgnoreCase))
        {
            var code = System.Web.HttpUtility.ParseQueryString(uri.Query)["code"]?.Trim();
            if (!string.IsNullOrEmpty(code))
            {
                if (!Account.SignedIn) Flash("Sign in, and your gift opens straight away");
                Account.ReceiveGift(code);
                return;
            }
        }
        if (link.Contains("upgraded", StringComparison.OrdinalIgnoreCase)) Account.RefreshAfterPayment();
        else _ = Account.Refresh();
    }

    // MARK: Share images (ShareImages.swift)

    /// The share window waiting to open in the main window.
    internal ShareRequest? PendingShare { get; set; }
    public event Action? ShareRequested;

    /// Opens the share window on a place (Your week, Streak, Level and so on).
    internal void Share(SharePlace place, int weeksAgo = 0, Account.GiftOpened? gift = null)
    {
        PendingShare = new ShareRequest(place, weeksAgo, gift);
        OpenWindow();
        BringToFront();
        ShareRequested?.Invoke();
    }

    /// light, dark or system, for every Sayd window (Settings, Appearance).
    public ElementTheme Theme => Settings.Current.Theme switch { "light" => ElementTheme.Light, "dark" => ElementTheme.Dark, _ => ElementTheme.Default };
    public event Action? ThemeChanged;

    public void SetTheme(string theme)
    {
        Settings.Current.Theme = theme;
        Settings.Current.Save();
        ThemeChanged?.Invoke();
    }

#if SAYD_STORE
    /// Open at login in the Microsoft Store build: the package's StartupTask (Package.appxmanifest, TaskId SaydStartup),
    /// because a Store app's own registry writes don't reach Windows' Run list.
    public static bool LaunchAtLogin
    {
        get
        {
            try { return Windows.ApplicationModel.StartupTask.GetAsync("SaydStartup").AsTask().GetAwaiter().GetResult().State is Windows.ApplicationModel.StartupTaskState.Enabled or Windows.ApplicationModel.StartupTaskState.EnabledByPolicy; }
            catch { return false; }
        }
        set
        {
            try
            {
                var task = Windows.ApplicationModel.StartupTask.GetAsync("SaydStartup").AsTask().GetAwaiter().GetResult();
                if (value) task.RequestEnableAsync().AsTask().GetAwaiter().GetResult();
                else task.Disable();
            }
            catch (Exception e) { Log(e); }
        }
    }

    /// True when Windows started the Store build at sign-in (its StartupTask passes no --background).
    private static bool StartedAtLogin()
    {
        try { return Microsoft.Windows.AppLifecycle.AppInstance.GetCurrent().GetActivatedEventArgs().Kind == Microsoft.Windows.AppLifecycle.ExtendedActivationKind.StartupTask; }
        catch { return false; }
    }
#else
    private static bool StartedAtLogin() => false;

    /// Open at login: Windows starts Sayd quietly when you sign in (HKCU Run).
    public static bool LaunchAtLogin
    {
        get
        {
            try { using var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"); return k?.GetValue("Sayd") != null; }
            catch { return false; }
        }
        set
        {
            try
            {
                using var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
                if (value) k.SetValue("Sayd", $"\"{Environment.ProcessPath}\" --background");
                else k.DeleteValue("Sayd", false);
            }
            catch (Exception e) { Log(e); }
        }
    }
#endif

    // MARK: Pages, sheets and celebrations in the window

    /// Opens the window on a page ("Settings") and, for Settings, a pane ("account").
    public event Action<string, string?>? PageRequest;
    public void OpenPage(string page, string? pane = null)
    {
        OpenWindow();
        BringToFront();
        PageRequest?.Invoke(page, pane);
    }

    /// A feedback screen to show over the window (Pages/FeedbackSheets.cs): now, or when the window next opens.
    public event Action? FeedbackRequested;
    internal FeedbackSheet? PendingFeedback { get; set; }

    /// Opens the feedback sheet over Sayd's window, opening the window if it's closed.
    internal void OpenFeedback(Feedback.Source source, string? answer = null, string? style = null, string? app = null)
    {
        if (CurrentNotice is Notice.Thumbs or Notice.Failed) { noticeToken++; CurrentNotice = Notice.None; HidePill(); Changed?.Invoke(); }
        PendingFeedback = new FeedbackSheet.Tell(source, answer, style, app);
        OpenWindow();
        BringToFront();
        FeedbackRequested?.Invoke();
    }

    /// Thumbs on the pill. Up is counted. Down opens the feedback sheet with the dictation's style and app (never its words).
    public void Thumbs(bool up)
    {
        var (style, app) = thumbsFor;
        noticeToken++; CurrentNotice = Notice.None; HidePill(); Changed?.Invoke();
        if (up) _ = Feedback.Send(Feedback.Source.Thumbs, "up", style: style, app: app);
        else OpenFeedback(Feedback.Source.Thumbs, "down", style, app);
    }
    private (string? style, string? app) thumbsFor;

    /// Asks the week question when the window opens at a success moment (Feedback.MomentNow).
    public void AskWeekIfDue()
    {
        if (PendingFeedback != null) return;
        var stats = Stats.Now;
        if (Feedback.MomentNow(stats.Streak, Account.IsPro, Store.History.Count) is string moment)
        {
            PendingFeedback = new FeedbackSheet.Week(moment);
            FeedbackRequested?.Invoke();
        }
    }

    /// The week's cloud words just ran out: the limit sheet shows over the window (now, or when it next opens).
    public event Action? LimitSheet;
    public bool LimitSheetPending { get; set; }

    /// Moments waiting to be shown in the window.
    internal readonly List<Celebration> Celebrations = new();
    public event Action? CelebrationsChanged;

    private void Celebrate(List<Celebration> moments)
    {
        if (moments.Count == 0) return;
        Celebrations.AddRange(moments);
        if (window == null)
        {
            // Window closed: the newest moment shows in the pill.
            var m = moments[^1];
            ShowNotice(Notice.Celebrate, m.PillText, 4, icon: m.Icon);
        }
        CelebrationsChanged?.Invoke();
    }

    /// History older than you chose to keep is deleted (Settings, AI and privacy).
    public static void PruneHistory()
    {
        int days = Settings.Current.HistoryKeepDays;
        var cutoff = days < 0 ? DateTime.MinValue : DateTime.Now.AddDays(-days);
        // Empty dictations (an older build could save them) are cleared too.
        if (Store.History.RemoveAll(e => e.Date < cutoff || string.IsNullOrWhiteSpace(e.Cleaned)) > 0) Store.SaveHistory();
        Recordings.Prune();
    }

    /// Runs on the window's thread (for events raised elsewhere, like a recording that finished playing).
    public void RunOnUi(Action action) => queue.TryEnqueue(() => action());

    // MARK: Pause

    public bool Paused => Settings.Current.PausedUntil is DateTime until && until > DateTime.Now;

    public void Pause(double hours)
    {
        Settings.Current.PausedUntil = DateTime.Now.AddHours(hours);
        Settings.Current.Save();
        SetStatus($"Paused until {Settings.Current.PausedUntil:t}");
    }

    public void Resume()
    {
        Settings.Current.PausedUntil = null;
        Settings.Current.Save();
        SetStatus($"Hold {TalkKeyShort} and talk");
    }

    // MARK: Ctrl + Alt shortcuts (HotkeyMonitor.swift)

    /// Ctrl + Alt + V pastes your last dictation again. Ctrl + Alt + 1 to 4 switch the writing style
    /// of the app you're in if it has its own, otherwise the default.
    private async void ShortcutPressed(ushort vk)
    {
        if (CurrentPhase != Phase.Idle) return;
        if (vk == 0x56) { if (LastTranscript.Length > 0) { await Paster.WaitForModifiersUp(); await Paster.Paste(LastTranscript); } return; }
        int index = vk - 0x31;
        if (index < 0 || index >= Writer.Modes.Length) return;
        var mode = Writer.Modes[index];
        var app = FrontApp.Current();
        var s = Settings.Current;
        string? forApp = null;
        if (app != null && s.AppStyles.ContainsKey(app.Program)) { s.AppStyles[app.Program] = mode; forApp = app.Name; }
        else s.WritingMode = mode;
        s.Save();
        TargetApp = app;
        StyleSwitched = (mode, forApp);
        ShowNotice(Notice.StyleSwitched, mode, 2.2);
        Changed?.Invoke();
    }

    /// The last style switch, for the pill: the style and the app it's for (null: the default).
    public (string Mode, string? App) StyleSwitched { get; private set; }

    /// Pastes a dictation again where your cursor is (the tray panel's Paste again).
    public async void PasteAgain(string text)
    {
        await System.Threading.Tasks.Task.Delay(250); // the panel closes first, so the app underneath has the cursor
        await Paster.Paste(text);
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
            // Windows' own menu: Windows places it above the taskbar, so Quit Sayd is never hidden behind it.
            ContextMenuMode = H.NotifyIcon.ContextMenuMode.PopupMenu,
            NoLeftClickDelay = true,
            // A click opens the panel (the Mac's menu bar panel); right-click shows the menu.
            LeftClickCommand = new RelayCommand(OpenPanel),
        };
        tray.ForceCreate(false);
    }

    private TrayPanel? panel;

    /// The tray panel: opens above the tray icon, closes when you click elsewhere.
    public void OpenPanel()
    {
        if (panel != null) { panel.Close(); return; }
        try
        {
            panel = new TrayPanel();
            panel.Closed += (_, _) => panel = null;
            panel.ShowNearTray();
        }
        catch (Exception e) { Log(e); OpenWindow(); }
    }

    public void QuitApp() => Quit();

    /// The pill's Open Sayd button: the window, in front.
    public void OpenFront()
    {
        noticeToken++;
        CurrentNotice = Notice.None;
        HidePill();
        OpenWindow();
        BringToFront();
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

    /// An important update finished downloading: the pill says so for a few seconds, with Restart.
    public void UpdateReady()
    {
        if (CurrentPhase != Phase.Idle) return; // never over a dictation; the cards in the window and tray stay
        ShowNotice(Notice.Update, "", 8);
    }

    /// Just before Velopack closes Sayd to install an update: music back, the hook and the tray icon gone.
    public void BeforeUpdateRestart()
    {
        try { recorder.Cancel(); } catch { }
        Ducker.End();
        talkKey?.Dispose();
        tray?.Dispose();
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
    public enum Notice { None, Pasted, NothingHeard, Error, Limit, StyleSwitched, Celebrate, Copied, Update, Failed, Taste, SignIn, Thumbs }

    public Phase CurrentPhase { get; private set; } = Phase.Idle;
    /// Writing with an AI style ("Polishing") rather than just writing down.
    public bool Polishing { get; private set; }
    /// The AI style didn't go through for the dictation just pasted, so it was pasted as Instant. The pill says so.
    public bool RewriteFailed { get; private set; }
    public bool HandsFree { get; private set; }
    public DateTime? RecordingStartedAt { get; private set; }
    internal FrontApp? TargetApp { get; private set; }
    public Notice CurrentNotice { get; private set; }
    public string NoticeText { get; private set; } = "";
    public int NoticeWords { get; private set; }
    public string NoticeIcon { get; private set; } = "";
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
    private DateTime lastLevelAt, lastLoudAt;

    private void SetPhase(Phase p) { CurrentPhase = p; Changed?.Invoke(); }

    private void PushLevel(float level)
    {
        MicLevel?.Invoke(level);
        if ((DateTime.Now - lastLevelAt).TotalSeconds < 0.04) return;
        lastLevelAt = DateTime.Now;
        Array.Copy(Levels, 1, Levels, 0, Levels.Length - 1);
        Levels[^1] = level;
        pill?.Levels();
        // Hands-free ends by itself after 10 seconds of quiet, if that's switched on.
        if (HandsFree && CurrentPhase == Phase.Listening)
        {
            if (level > 0.15f) lastLoudAt = DateTime.Now;
            else if (Settings.Current.HandsFreeAutoStop && (DateTime.Now - lastLoudAt).TotalSeconds > 10) FinishHandsFree();
        }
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
        if (Paused) return;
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
        // No account, no dictation (Yves, 11 Nov 2026): the talk key works only once you're signed in and setup is
        // finished. Until then nothing is recorded, and the pill asks you to open Sayd. Setup's own practice still works.
        if (SaydApi.Token == null || (!Settings.Current.SetupDone && !Practicing))
        {
            string ask = SaydApi.Token != null ? "Finish setup to start dictating"
                : Settings.Current.SignedOutElsewhere ? "Signed in on another computer" : "Sign in to start dictating";
            SetStatus(ask);
            ShowNotice(Notice.SignIn, ask, 8);
            pill?.Show(); // even with the pill switched off, or the key would seem to do nothing
            return false;
        }
        Account.RefreshIfStale();
        RewriteFailed = false;
        // This version is too old to work with Sayd's server: dictation waits for the update.
        if (Updates.Required) { ShowNotice(Notice.Update, "", 6); OpenWindow(); return false; }
        StopMicTest();
        TargetApp = FrontApp.Current();
        if (TargetApp?.ExePath != null) _ = AppIcons.Get(TargetApp.ExePath);
        try { recorder.Start(); MicFailed = false; }
        catch (Exception e) { MicFailed = true; Log(e); ShowError("Couldn't start the microphone"); return false; }
        noticeToken++;
        CurrentNotice = Notice.None;
        Array.Clear(Levels);
        RecordingStartedAt = DateTime.Now;
        lastLoudAt = DateTime.Now;
        // The sound and the pill come first, so the key feels instant (55 ms on the Mac, e248b25). Lowering other
        // sounds and warming private writing take longer, so they run right after the pill is up.
        Sound.Start();
        SetPhase(Phase.Listening);
        SetStatus("Listening...");
        ShowPill();
        queue.TryEnqueue(DispatcherQueuePriority.Low, () =>
        {
            if (CurrentPhase != Phase.Listening) return;
            // Keep music and videos out of the mic while you talk.
            if (!Practicing) Ducker.Begin();
            // Private writing: get Qwen ready while you talk, so the polish only has your words left to read.
            if (!(Settings.Current.CloudEnabled && Account.CanUseCloud) && PrivateWriter.IsReady) Writer.Warm(StyleFor(TargetApp));
        });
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
        var mode = app != null && s.AppStyles.TryGetValue(app.Program, out var own) ? own : s.WritingMode;
        // Polish and Structure are part of Pro. On Free, Sayd writes with them while the weekly taste lasts, then Instant.
        return Account.Allows(mode) ? mode : "instant";
    }

    private async Task Finish()
    {
        if (!recorder.IsRecording) return;
        var wav = recorder.Stop();
        Ducker.End();
        Sound.Stop();
        double spoke = RecordingStartedAt is DateTime t ? (DateTime.Now - t).TotalSeconds : 0;
        HandsFree = false;
        if (wav == null) { SetPhase(Phase.Idle); ShowNotice(Notice.NothingHeard, "", 3); return; }
        await RunDictation(wav, StyleFor(TargetApp), spoke, retry: null);
    }

    /// Testing Try again (Sayd.exe --fail-next-dictation): the next dictation fails on purpose.
    public bool FailNextDictation { get; set; }
    /// The failed dictation the pill offers to try again (Notice.Failed).
    public Guid? FailedShown { get; private set; }

    /// Speech to text, the writing style, then paste and History. A retry (a failed dictation tried again) copies
    /// instead of pasting unless it came from the pill with the same app still in front, and is removed once it works.
    private async Task RunDictation(byte[] wav, string style, double spoke, FailedDictation? retry, bool pasteRetry = false)
    {
        busy = true;
        Polishing = false;
        SetPhase(Phase.Working);
        SetStatus("Writing...");
        var watch = Stopwatch.StartNew();
        try
        {
            if (FailNextDictation && retry == null)
            {
                FailNextDictation = false;
                throw new InvalidOperationException("Failed on purpose for testing");
            }
            // Speech: Whisper in the cloud, or on this PC when you chose This PC or the week's cloud words are used up.
            bool cloudOK = Account.CanUseCloud;
            bool usePrivate = Settings.Current.Speech == "private" || !cloudOK;
            string raw;
            if (usePrivate && PrivateSpeech.IsReady) raw = await PrivateSpeech.Transcribe(wav);
            else if (!cloudOK)
            {
                SetPhase(Phase.Idle);
                ShowNotice(Notice.Limit, "Cloud words used up until Monday", 5);
                return;
            }
            else raw = await SaydApi.Transcribe(wav);
            if (raw.Length == 0) { SetPhase(Phase.Idle); ShowNotice(Notice.NothingHeard, "", 3); return; }

            // Instant: Sayd's own cleanup rules. AI styles: the cloud writer (Fast), or Qwen on this PC when you chose
            // Private or the week's cloud words are used up (and the writing model is downloaded); otherwise Instant.
            var text = TextCleaner.Clean(raw);
            string? engine = null;
            // Free's weekly taste of Pro: decided before writing, so a dictation that ends the taste counts in full.
            bool tasting = Account.UsesTaste(style);
            bool cloudWriter = Settings.Current.CloudEnabled && Account.CanUseCloud;
            if (Writer.UsesAI(style) && (cloudWriter || PrivateWriter.IsReady))
            {
                Polishing = true;
                Changed?.Invoke();
                try
                {
                    text = TextCleaner.Tidy(Store.ApplyDictionary(await Writer.Rewrite(text, style, onDevice: !cloudWriter, program: TargetApp?.Program)));
                    engine = cloudWriter ? "Sayd cloud" : "This PC";
                }
                catch (Exception e)
                {
                    // The Mac pastes the instant version when the AI fails. The pill says so, and a long dictation
                    // still gets paragraphs, so it never lands as one block.
                    Log(e);
                    RewriteFailed = true;
                    if (style == "structure") text = TextCleaner.Paragraphs(text);
                    style = "instant";
                }
            }
            else style = "instant";
            // Only fillers ("um", "uh") or noise: nothing to paste or keep.
            if (string.IsNullOrWhiteSpace(text)) { SetPhase(Phase.Idle); ShowNotice(Notice.NothingHeard, "", 3); return; }
            if (Practicing) { Practiced?.Invoke(raw, text); SetPhase(Phase.Idle); HidePill(); SetStatus("Practice done"); return; }

            bool copy = Settings.Current.CopyOnly || (retry != null && !pasteRetry);
            if (copy) Paster.Copy(text); else await Paster.Paste(text);
            if (retry != null) FailedStore.Remove(retry.Id);
            LastTranscript = text;
            lastRaw = raw;
            var before = new Stats(new List<HistoryEntry>(Store.History), Settings.Current.DailyGoal);
            if (Settings.Current.HistoryKeepDays != 0)
            {
                var entry = new HistoryEntry
                {
                    Raw = raw, Cleaned = text, AppName = TargetApp?.Name, Program = TargetApp?.Program, ExePath = TargetApp?.ExePath,
                    Mode = style, Seconds = watch.Elapsed.TotalSeconds, Engine = engine, SpeakSeconds = spoke,
                };
                Store.Add(entry);
                // Its recording is kept with it, to play and save from History (Recordings.cs, 3 Dec 2026).
                Recordings.Save(wav, entry.Id);
            }
            queue.TryEnqueue(() => WordLearner.Learn());
            // What you do with an AI style's result teaches Sayd how you write (StyleLearner, Pro). Counts only.
            StyleLearner.Pasted(TargetApp?.Program, style);
            queue.TryEnqueue(() => StyleLearner.Learn());
            SetPhase(Phase.Idle);
            SetStatus($"{(copy ? "Copied" : "Pasted")} in {watch.Elapsed.TotalSeconds:0.0} s");
            ShowNotice(copy ? Notice.Copied : Notice.Pasted, "", 4, Stats.Words(text));
            // Counts toward the week question, and now and then asks with thumbs once the Pasted notice is gone.
            Feedback.DictationWentThrough(Store.History.Count);
            if (!copy && retry == null && Feedback.ThumbsNow(Store.History.Count))
            {
                int thumbsToken = noticeToken;
                thumbsFor = (style, TargetApp?.Name);
                _ = Task.Delay(4300).ContinueWith(_ => queue.TryEnqueue(() =>
                {
                    if (CurrentPhase == Phase.Idle && noticeToken == thumbsToken) ShowNotice(Notice.Thumbs, "Did this come out right?", 6);
                }));
            }
            Celebrate(CelebrationCheck.NewMoments(before, Stats.Now));
            // The weekly taste of Pro (Free): count what a Pro style wrote. When it runs out, say so after the Pasted pill.
            if (tasting && style != "instant" && Account.AddTasteWords(Stats.Words(text)))
            {
                int token = noticeToken;
                _ = Task.Delay(4200).ContinueWith(_ => queue.TryEnqueue(() =>
                {
                    if (CurrentPhase == Phase.Idle && noticeToken == token) ShowNotice(Notice.Taste, "Pro words used until Monday", 6);
                }));
            }
        }
        catch (SaydApi.ApiError e) when (e.Code == "weekly_limit")
        {
            SetPhase(Phase.Idle);
            ShowNotice(Notice.Limit, PrivateSpeech.IsReady ? "Private mode until Monday" : "Cloud words used up until Monday", 5);
        }
        catch (Exception e)
        {
            Log(e);
            SetPhase(Phase.Idle);
            // No internet says so; anything else is ours (Yves, 21 Nov 2026), and goes to crash reports when they're on.
            bool offline = !Feedback.Online;
            string reason = offline ? "No internet connection" : "Something went wrong on our side";
            if (e is InvalidOperationException && e.Message.StartsWith("Failed on purpose")) reason = "Failed on purpose for testing";
            Feedback.NoteFailure(reason);
            if (!offline) CrashReports.ReportProblem(reason, e);
            // Keep the recording so it can be tried again without saying it again. Under half a second isn't worth it.
            var item = retry ?? (Practicing || wav.Length < 16_000 ? null : FailedStore.Add(wav, new FailedDictation
            {
                AppName = TargetApp?.Name, Program = TargetApp?.Program, ExePath = TargetApp?.ExePath,
                Mode = style, Reason = reason, SpeakSeconds = spoke,
            }));
            if (item != null)
            {
                FailedShown = item.Id;
                ShowNotice(Notice.Failed, reason, 12);
                if (retry != null && !pasteRetry) SetStatus("It still didn't go through. Try again in a moment.");
            }
            else ShowError(offline ? "No internet. Check your connection" : "Something went wrong on our side. Try again soon");
        }
        finally { busy = false; Polishing = false; Changed?.Invoke(); }
    }

    /// Sends a failed dictation's recording again. From the pill it pastes into the same app if that app is still in
    /// front; from History it copies, because Sayd's window is in front.
    public async void Retry(Guid id, bool fromPill)
    {
        if (busy || CurrentPhase != Phase.Idle) return;
        var item = FailedStore.Find(id);
        if (item == null) return;
        var wav = FailedStore.Audio(item);
        if (wav == null) { FailedStore.Remove(id); ShowError("That recording is gone"); return; }
        noticeToken++;
        CurrentNotice = Notice.None;
        var front = FrontApp.Current();
        bool paste = fromPill && front != null && string.Equals(front.Program, item.Program, StringComparison.OrdinalIgnoreCase);
        TargetApp = new FrontApp(item.AppName ?? "", item.Program ?? "", item.ExePath);
        ShowPill();
        await RunDictation(wav, item.Mode, item.SpeakSeconds ?? 0, item, paste);
    }

    public void DeleteFailed(Guid id)
    {
        FailedStore.Remove(id);
        if (CurrentNotice == Notice.Failed && FailedShown == id) { CurrentNotice = Notice.None; HidePill(); Changed?.Invoke(); }
    }

    /// The pill's Undo: takes the pasted text back out.
    public void UndoPaste()
    {
        if (CurrentNotice != Notice.Pasted) return;
        StyleLearner.Undone();
        Paster.Undo();
        HidePill();
    }

    /// The pill's Original: swaps what Sayd wrote for exactly what you said.
    public async void PasteOriginal()
    {
        if (CurrentNotice != Notice.Pasted || lastRaw.Length == 0) return;
        StyleLearner.Undone();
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

    private void ShowNotice(Notice kind, string text, double seconds, int words = 0, string icon = "")
    {
        CurrentNotice = kind;
        NoticeText = text;
        NoticeWords = words;
        NoticeIcon = icon;
        int token = ++noticeToken;
        Changed?.Invoke();
        if (!Practicing) ShowPill();
        var timer = queue.CreateTimer();
        timer.Interval = TimeSpan.FromSeconds(seconds);
        timer.IsRepeating = false;
        Motion.Keep(timer);
        timer.Tick += (_, _) =>
        {
            Motion.Release(timer);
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
