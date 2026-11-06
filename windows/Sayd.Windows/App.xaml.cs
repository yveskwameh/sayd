using System;
using System.Diagnostics;
using System.Threading.Tasks;
using H.NotifyIcon;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

public partial class App : Application
{
    public static App Shared => (App)Current;

    private MainWindow? window;
    private TaskbarIcon? tray;
    private TalkKey? talkKey;
    private readonly Recorder recorder = new();
    private DispatcherQueue queue = null!;
    private bool busy;
    private Stopwatch? pressedAt;

    public string Status { get; private set; } = "Starting";
    public string LastText { get; private set; } = "";
    public string LastKey { get; private set; } = "Windows saw: no key yet";
    private uint lastVk;
    public string TalkKeyName => talkKey == null ? "none" : KeyName(talkKey.Key);

    private Action<ushort>? recordNext;

    /// Setup's key recorder: the next key pressed anywhere becomes the talk key.
    public void RecordNextKey(Action<ushort> done) => recordNext = done;

    public void SetTalkKey(ushort vk)
    {
        if (talkKey != null) talkKey.Key = vk;
        Settings.Current.TalkKey = vk;
        Settings.Current.Save();
        Changed?.Invoke();
    }

    /// Test screen: makes the last key pressed (other than the current talk key) the talk key.
    public void UseLastKey()
    {
        if (talkKey == null || lastVk == 0) { SetStatus("Press the key you want first, then click the button"); return; }
        talkKey.Key = (ushort)lastVk;
        Settings.Current.TalkKey = talkKey.Key; Settings.Current.Save();
        SetStatus($"Talk key is now {KeyName(lastVk)}. Hold it and talk");
    }

    private static string KeyName(uint vk) => vk switch
    {
        0xA4 => "Left Alt", 0xA5 => "Right Alt", 0x12 => "Alt", 0xA2 => "Left Ctrl", 0xA3 => "Right Ctrl",
        0xA0 => "Left Shift", 0xA1 => "Right Shift", 0x5B => "Left Windows", 0x5C => "Right Windows",
        0x5D => "Menu", 0x14 => "Caps Lock", 0x20 => "Space", 0x0D => "Enter", 0x09 => "Tab",
        >= 0x41 and <= 0x5A => ((char)vk).ToString(), >= 0x70 and <= 0x87 => "F" + (vk - 0x6F),
        _ => "another key",
    };
    public event Action? Changed;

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
        queue = DispatcherQueue.GetForCurrentThread();
        // Sayd keeps running from the tray when its window closes, like the menu bar app on the Mac.
        DispatcherShutdownMode = DispatcherShutdownMode.OnExplicitShutdown;

        CreateTray();
        try
        {
            talkKey = new TalkKey(queue) { Key = Settings.Current.TalkKey };
            talkKey.Pressed += StartTalking;
            talkKey.Released += () => _ = StopTalking();
            talkKey.Seen += (vk, injected) => { if (!injected && recordNext != null) { var done = recordNext; recordNext = null; SetTalkKey((ushort)vk); done((ushort)vk); } if (!injected && vk != talkKey!.Key) lastVk = vk; LastKey = $"Windows saw: {KeyName(vk)} (code {vk:X2}){(injected ? ", injected" : "")}"; Changed?.Invoke(); };
            SetStatus($"Hold {TalkKeyShort} and talk");
        }
        catch (Exception e) { SetStatus(e.Message); }

        recorder.Level += level => queue.TryEnqueue(() => MicLevel?.Invoke(level));

        var timer = queue.CreateTimer();
        timer.Interval = TimeSpan.FromSeconds(2);
        timer.Tick += (_, _) => UpdateTooltip();
        timer.Start();

        OpenWindow();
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
        talkKey?.Dispose();
        tray?.Dispose();
        window?.Close();
        Exit();
    }

    // MARK: Dictation

    public enum Phase { Idle, Listening, Working }
    public Phase CurrentPhase { get; private set; } = Phase.Idle;

    /// Setup's key test: pressing the talk key counts a hit instead of recording.
    public bool KeyTesting { get; set; }
    public event Action? KeyTested;

    /// Setup's practice screens: the result shows in the window instead of being pasted.
    public bool Practicing { get; set; }
    /// The style for practice (Polish for the second one), or null for Instant.
    public string? PracticeStyle { get; set; }
    public event Action<string, string>? Practiced;

    /// Live loudness, 0 to 1, on the UI thread: the mic test bars.
    public event Action<float>? MicLevel;
    public bool MicTesting { get; private set; }
    /// The microphone wouldn't open (Windows privacy settings, or no microphone).
    public bool MicFailed { get; private set; }

    public ushort TalkKeyCode => talkKey?.Key ?? Settings.Current.TalkKey;
    public string TalkKeyShort => KeyName(TalkKeyCode);

    private bool handsFree;
    private string? targetApp;

    private void SetPhase(Phase p) { CurrentPhase = p; Changed?.Invoke(); }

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
    }

    /// Start or stop a dictation with a click, for the practice screens.
    public void ToggleDictation()
    {
        if (CurrentPhase == Phase.Listening) { handsFree = false; _ = Finish(); }
        else Begin();
    }

    private void StartTalking()
    {
        if (KeyTesting) { KeyTested?.Invoke(); return; }
        // A second press while hands-free recording is running stops it.
        if (handsFree && recorder.IsRecording) { handsFree = false; _ = Finish(); return; }
        Begin();
        pressedAt = Stopwatch.StartNew();
    }

    private void Begin()
    {
        if (busy || recorder.IsRecording && !MicTesting) return;
        if (SaydApi.Token == null) { SetStatus("Sign in first, then hold " + TalkKeyShort); return; }
        StopMicTest();
        targetApp = Native.ForegroundProcess();
        pressedAt = null;
        try { recorder.Start(); MicFailed = false; SetPhase(Phase.Listening); SetStatus("Listening..."); }
        catch (Exception e) { MicFailed = true; SetStatus("Microphone: " + e.Message); SetPhase(Phase.Idle); }
    }

    private async Task StopTalking()
    {
        if (KeyTesting || !recorder.IsRecording || handsFree || pressedAt == null) return;
        // A quick tap (under 0.3 s) starts hands-free recording: talk, then press the key again to finish.
        if (pressedAt.Elapsed.TotalSeconds < 0.3)
        {
            handsFree = true;
            SetStatus("Hands-free: talk, then press the talk key again to finish");
            return;
        }
        await Finish();
    }

    private string StyleFor(string? app)
    {
        if (Practicing) return PracticeStyle ?? "instant";
        var s = Settings.Current;
        return app != null && s.AppStyles.TryGetValue(app, out var mode) ? mode : s.WritingMode;
    }

    private async Task Finish()
    {
        if (!recorder.IsRecording) return;
        var wav = recorder.Stop();
        double held = pressedAt?.Elapsed.TotalSeconds ?? 0;
        if (wav == null) { SetPhase(Phase.Idle); SetStatus($"Too short. Key held {held:0.00} s, {recorder.LastInfo}"); return; }
        busy = true;
        SetPhase(Phase.Working);
        SetStatus("Writing...");
        var watch = Stopwatch.StartNew();
        try
        {
            var raw = await SaydApi.Transcribe(wav);
            if (raw.Length == 0) { SetStatus("Didn't catch that"); return; }
            var text = raw;
            var style = StyleFor(targetApp);
            if (Writer.UsesAI(style) && Settings.Current.CloudEnabled)
            {
                try { text = await Writer.Rewrite(raw, style); }
                catch (Exception e) { Log(e); text = raw; } // the Mac pastes the instant version when the AI fails
            }
            if (Practicing) { Practiced?.Invoke(raw, text); SetStatus("Practice done"); return; }
            await Paster.Paste(text);
            LastText = text;
            SetStatus($"Pasted in {watch.Elapsed.TotalSeconds:0.0} s");
        }
        catch (Exception e) { SetStatus(e.Message); }
        finally { busy = false; SetPhase(Phase.Idle); }
    }

    public void SetStatus(string s)
    {
        Status = s;
        Changed?.Invoke();
        UpdateTooltip();
    }

    public static string MemoryLine()
    {
        using var me = Process.GetCurrentProcess();
        me.Refresh();
        static double mb(long b) => b / 1024.0 / 1024.0;
        return $"{mb(me.PrivateMemorySize64):0} MB private, {mb(me.WorkingSet64):0} MB in use";
    }

    private void UpdateTooltip()
    {
        if (tray != null) tray.ToolTipText = $"Sayd: {Status}\n{MemoryLine()}";
    }
}
