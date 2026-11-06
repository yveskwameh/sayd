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

    public string Status { get; private set; } = "Starting";
    public string LastText { get; private set; } = "";
    public event Action? Changed;

    public App()
    {
        InitializeComponent();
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
        var quit = new MenuFlyoutItem { Text = "Quit Sayd" };
        quit.Command = new RelayCommand(Quit);
        menu.Items.Add(open);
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

    private void Quit()
    {
        talkKey?.Dispose();
        tray?.Dispose();
        window?.Close();
        Exit();
    }

    private void StartTalking()
    {
        if (busy || recorder.IsRecording) return;
        if (SaydApi.Token == null) { SetStatus("Sign in first, then hold Right Alt"); return; }
        try { recorder.Start(); SetStatus("Listening..."); }
        catch (Exception e) { SetStatus("Microphone: " + e.Message); }
    }

    private async Task StopTalking()
    {
        if (!recorder.IsRecording) return;
        var wav = recorder.Stop();
        if (wav == null) { SetStatus("Too short. Hold Right Alt while you talk"); return; }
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
