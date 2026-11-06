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

    /// Test screen: makes the last key pressed (other than the current talk key) the talk key.
    public void UseLastKey()
    {
        if (talkKey == null || lastVk == 0) { SetStatus("Press the key you want first, then click the button"); return; }
        talkKey.Key = (ushort)lastVk;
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
            talkKey = new TalkKey(queue);
            talkKey.Pressed += StartTalking;
            talkKey.Released += () => _ = StopTalking();
            talkKey.Seen += (vk, injected) => { if (!injected && vk != talkKey!.Key) lastVk = vk; LastKey = $"Windows saw: {KeyName(vk)} (code {vk:X2}){(injected ? ", injected" : "")}"; Changed?.Invoke(); };
            SetStatus("Hold Right Alt and talk");
        }
        catch (Exception e) { SetStatus(e.Message); }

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

    private bool handsFree;

    private void StartTalking()
    {
        // A second press while hands-free recording is running stops it.
        if (handsFree && recorder.IsRecording) { handsFree = false; _ = Finish(); return; }
        if (busy || recorder.IsRecording) return;
        if (SaydApi.Token == null) { SetStatus("Sign in first, then hold Right Alt"); return; }
        try { pressedAt = Stopwatch.StartNew(); recorder.Start(); SetStatus("Listening..."); }
        catch (Exception e) { SetStatus("Microphone: " + e.Message); }
    }

    private async Task StopTalking()
    {
        if (!recorder.IsRecording || handsFree) return;
        // A quick tap (under 0.3 s) starts hands-free recording: talk, then press the key again to finish.
        if ((pressedAt?.Elapsed.TotalSeconds ?? 1) < 0.3)
        {
            handsFree = true;
            SetStatus("Hands-free: talk, then press the talk key again to finish");
            return;
        }
        await Finish();
    }

    private async Task Finish()
    {
        if (!recorder.IsRecording) return;
        var wav = recorder.Stop();
        double held = pressedAt?.Elapsed.TotalSeconds ?? 0;
        if (wav == null) { SetStatus($"Too short. Key held {held:0.00} s, {recorder.LastInfo}"); return; }
        busy = true;
        SetStatus("Writing...");
        var watch = Stopwatch.StartNew();
        try
        {
            var text = await SaydApi.Transcribe(wav);
            if (text.Length == 0) { SetStatus("Didn't catch that"); return; }
            await Paster.Paste(text);
            LastText = text;
            SetStatus($"Pasted in {watch.Elapsed.TotalSeconds:0.0} s");
        }
        catch (Exception e) { SetStatus(e.Message); }
        finally { busy = false; }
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
