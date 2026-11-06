using System;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

public sealed partial class MainWindow : Window
{
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(1) };

    public MainWindow()
    {
        InitializeComponent();
        SizeAndCentre(1000, 680);
        var icon = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Sayd.ico");
        if (System.IO.File.Exists(icon)) AppWindow.SetIcon(icon);

        App.Shared.Changed += Refresh;
        Closed += (_, _) => { App.Shared.Changed -= Refresh; timer.Stop(); };
        timer.Tick += (_, _) => MemoryText.Text = App.MemoryLine();
        timer.Start();

        Root.ActualThemeChanged += (_, _) => ShowWordmark();
        Root.Loaded += (_, _) => ShowWordmark();
        SignIn.SignedIn += account => ShowSignedIn(account);
        Setup.Finished += () => { Setup.Visibility = Visibility.Collapsed; _ = LoadAccount(); };
        Refresh();
        _ = LoadAccount();
    }

    /// The wordmark has a light and a dark version, like the Mac asset.
    private void ShowWordmark()
    {
        var name = Root.ActualTheme == ElementTheme.Dark ? "Wordmark-dark.svg" : "Wordmark-light.svg";
        Wordmark.Source = new SvgImageSource(new Uri("ms-appx:///Assets/Brand/" + name));
    }

    /// Window sizes are in physical pixels on Windows, so the Mac's 1000 x 680 points are scaled by the display's scale factor.
    private void SizeAndCentre(int width, int height)
    {
        var hwnd = WinRT.Interop.WindowNative.GetWindowHandle(this);
        double scale = Native.GetDpiForWindow(hwnd) / 96.0;
        if (scale <= 0) scale = 1;
        int w = (int)Math.Round(width * scale), h = (int)Math.Round(height * scale);
        if (AppWindow.Presenter is OverlappedPresenter p) { p.PreferredMinimumWidth = w; p.PreferredMinimumHeight = h; }
        var area = DisplayArea.GetFromWindowId(AppWindow.Id, DisplayAreaFallback.Primary).WorkArea;
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(area.X + (area.Width - w) / 2, area.Y + (area.Height - h) / 2, w, h));
    }

    private async System.Threading.Tasks.Task LoadAccount()
    {
        try
        {
            var account = await SaydApi.Account();
            // First run on this PC: the setup flow, like the Mac (MainWindow.swift: !setupDone shows SetupView).
            if (!Settings.Current.SetupDone) { Setup.ShowAccount(account); Setup.Visibility = Visibility.Visible; return; }
            if (account != null && !account.NeedsName) ShowSignedIn(account);
            else { SignIn.ShowAccount(account); ShowSignedOut(); }
        }
        catch (Exception e)
        {
            App.Shared.SetStatus(e.Message);
            if (!Settings.Current.SetupDone) { Setup.Visibility = Visibility.Visible; return; }
            ShowSignedOut();
        }
    }

    private void ShowSignedIn(SaydApi.AccountInfo account)
    {
        AccountText.Text = $"Signed in as {account.Name} ({account.Email})";
        SignInScroll.Visibility = Visibility.Collapsed;
        TestScroll.Visibility = Visibility.Visible;
        App.Shared.SetStatus("Signed in. Hold the talk key and talk");
    }

    private void ShowSignedOut()
    {
        SignInScroll.Visibility = Visibility.Visible;
        TestScroll.Visibility = Visibility.Collapsed;
    }

    private void Refresh()
    {
        StatusText.Text = App.Shared.Status;
        KeyText.Text = App.Shared.LastKey;
        TalkKeyText.Text = "Talk key: " + App.Shared.TalkKeyName;
        LastText.Text = App.Shared.LastText.Length > 0 ? "Last: " + App.Shared.LastText : "";
        MemoryText.Text = App.MemoryLine();
    }

    private void OnGallery(object sender, RoutedEventArgs e) => new GalleryWindow().Activate();
    private void OnUseLastKey(object sender, RoutedEventArgs e) => App.Shared.UseLastKey();

    private async void OnSignOut(object sender, RoutedEventArgs e)
    {
        await SaydApi.SignOut();
        SignIn.ShowAccount(null);
        ShowSignedOut();
    }

    /// Developer button on the test panel: run setup again.
    private void OnRunSetup(object sender, RoutedEventArgs e)
    {
        Settings.Current.SetupDone = false;
        Settings.Current.Save();
        _ = LoadAccount();
    }
}
