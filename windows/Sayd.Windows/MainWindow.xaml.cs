using System;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

/// The Sayd window (MainWindow.swift): setup the first time, sign-in when signed out, otherwise the tabs.
public sealed partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        SizeAndCentre(1000, 680);
        var icon = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Sayd.ico");
        if (System.IO.File.Exists(icon)) AppWindow.SetIcon(icon);

        Root.ActualThemeChanged += (_, _) => { ShowWordmark(); PaintTitleBar(); };
        Root.Loaded += (_, _) => { ShowWordmark(); PaintTitleBar(); };
        SignIn.SignedIn += _ => ShowMain();
        // The server ended this PC's sign-in while the window is open: show the sign-in screen, which says why.
        Action signedOut = () => DispatcherQueue.TryEnqueue(() =>
        {
            if (!Settings.Current.SetupDone) return;
            SignIn.ShowAccount(null);
            ShowSignedOut();
        });
        SaydApi.SignedOut += signedOut;
        Closed += (_, _) => SaydApi.SignedOut -= signedOut;
        Setup.Finished += () => { Setup.Visibility = Visibility.Collapsed; _ = LoadAccount(); };
        // Recording a new talk key keeps every key in Sayd, so it stops when you switch to another app.
        Activated += (_, e) =>
        {
            if (e.WindowActivationState == WindowActivationState.Deactivated) Setup.CancelKeyRecording();
            else Account.RefreshAfterPayment(); // back from the checkout in the browser: check the plan
        };
        Root.RequestedTheme = App.Shared.Theme;
        App.Shared.ThemeChanged += OnTheme;
        Closed += (_, _) => App.Shared.ThemeChanged -= OnTheme;
        _ = LoadAccount();
    }

    private void OnTheme() => Root.RequestedTheme = App.Shared.Theme;

    /// Windows' title bar in Sayd's own background and ink, so a dark Sayd doesn't sit under a light bar.
    private void PaintTitleBar()
    {
        try
        {
            static Windows.UI.Color c(Microsoft.UI.Xaml.Media.Brush b) => ((Microsoft.UI.Xaml.Media.SolidColorBrush)b).Color;
            var bg = c(Ui.Br("Bg", Root)); var ink = c(Ui.Br("Ink", Root)); var muted = c(Ui.Br("Muted", Root)); var sunken = c(Ui.Br("Sunken", Root));
            var bar = AppWindow.TitleBar;
            bar.BackgroundColor = bg; bar.InactiveBackgroundColor = bg;
            bar.ForegroundColor = ink; bar.InactiveForegroundColor = muted;
            bar.ButtonBackgroundColor = bg; bar.ButtonInactiveBackgroundColor = bg;
            bar.ButtonForegroundColor = ink; bar.ButtonInactiveForegroundColor = muted;
            bar.ButtonHoverBackgroundColor = sunken; bar.ButtonHoverForegroundColor = ink;
            bar.ButtonPressedBackgroundColor = sunken; bar.ButtonPressedForegroundColor = ink;
        }
        catch (Exception e) { App.Log(e); }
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
        // The first time, a comfortable size for the screen: about 1360 by 900 (ChromeView.sizeOnce).
        int bw = (int)Math.Min(1360 * scale, area.Width * 0.94), bh = (int)Math.Min(900 * scale, area.Height * 0.94);
        bw = Math.Max(bw, w); bh = Math.Max(bh, h);
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(area.X + (area.Width - bw) / 2, area.Y + (area.Height - bh) / 2, bw, bh));
    }

    private async System.Threading.Tasks.Task LoadAccount()
    {
        try
        {
            var account = await SaydApi.Account();
            // First run on this PC: the setup flow, like the Mac (MainWindow.swift: !setupDone shows SetupView).
            if (!Settings.Current.SetupDone) { ShowOnly(null); Setup.ShowAccount(account); Setup.Visibility = Visibility.Visible; return; }
            if (account != null && !account.NeedsName) ShowMain();
            else { SignIn.ShowAccount(account); ShowSignedOut(); }
        }
        catch (Exception e)
        {
            App.Shared.SetStatus(e.Message);
            if (!Settings.Current.SetupDone) { ShowOnly(null); Setup.Visibility = Visibility.Visible; return; }
            // Offline but signed in before: show the app; it works again once the connection is back.
            if (SaydApi.Token != null) ShowMain(); else ShowSignedOut();
        }
    }

    private void ShowOnly(UIElement? visible)
    {
        SignInScroll.Visibility = visible == SignInScroll ? Visibility.Visible : Visibility.Collapsed;
        ShellHost.Visibility = visible == ShellHost ? Visibility.Visible : Visibility.Collapsed;
        Setup.Visibility = Visibility.Collapsed;
    }

    private void ShowMain()
    {
        ShowOnly(ShellHost);
        ShellHost.Content = new MainShell(() => { ShellHost.Content = null; _ = LoadAccount(); });
    }

    private void ShowSignedOut()
    {
        ShellHost.Content = null;
        ShowOnly(SignInScroll);
    }
}
