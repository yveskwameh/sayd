using System;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// The see-through window behind the pill: Windows draws nothing of its own, only the pill.
internal sealed class TransparentBackdrop : SystemBackdrop
{
    private Windows.UI.Composition.Compositor? compositor;

    protected override void OnTargetConnected(Microsoft.UI.Composition.ICompositionSupportsSystemBackdrop target, XamlRoot root)
    {
        base.OnTargetConnected(target, root);
        try
        {
            Native.EnsureSystemDispatcherQueue();
            compositor ??= new Windows.UI.Composition.Compositor();
            target.SystemBackdrop = compositor.CreateColorBrush(Windows.UI.Color.FromArgb(0, 0, 0, 0));
        }
        catch (Exception e) { App.Log(e); }
    }

    protected override void OnTargetDisconnected(Microsoft.UI.Composition.ICompositionSupportsSystemBackdrop target)
    {
        base.OnTargetDisconnected(target);
        target.SystemBackdrop = null;
    }
}

/// The small floating pill near the bottom of the screen (OverlayController.swift).
/// It never takes focus from the app you're typing in, never shows in the taskbar or Alt + Tab, and sits above other windows.
/// The app's icon on the left, then what Sayd is doing right now.
internal sealed class PillWindow : Window
{
    private const double W = 460, H = 76;
    private readonly Grid root = new() { Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
    private readonly Grid stage = new() { Width = W, Height = H };
    private readonly Border glow = new() { Height = 52, CornerRadius = new CornerRadius(26), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
    private readonly Border shadowHost = new() { Height = 44, CornerRadius = new CornerRadius(22), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
    private readonly Border capsule = new() { Height = 44, CornerRadius = new CornerRadius(22), BorderThickness = new Thickness(1), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
    private readonly StackPanel row = new() { Orientation = Orientation.Horizontal, Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
    private readonly StackPanel bars = new() { Orientation = Orientation.Horizontal, Spacing = 3, Height = 24, VerticalAlignment = VerticalAlignment.Center };
    private readonly DispatcherTimer clock = new() { Interval = TimeSpan.FromSeconds(1) };
    private TextBlock? clockText;
    /// Where the waveform bars sit right now. Windows doesn't always report this itself, and an element
    /// that still has a parent can't be added anywhere else (that was the crash on the first dictation).
    private Panel? barsHost;
    private Shadow? shadow;
    private bool visible;
    private int hideToken;
    private string contentKey = "";
    private readonly IntPtr hwnd;

    public PillWindow()
    {
        Title = "Sayd pill";
        SystemBackdrop = new TransparentBackdrop();
        stage.Children.Add(glow);
        stage.Children.Add(shadowHost);
        capsule.Child = row;
        stage.Children.Add(capsule);
        root.Children.Add(stage);
        Content = root;
        for (int i = 0; i < 14; i++) bars.Children.Add(new Border { Width = 3, Height = 4, CornerRadius = new CornerRadius(1.5), VerticalAlignment = VerticalAlignment.Center });

        hwnd = WinRT.Interop.WindowNative.GetWindowHandle(this);
        var presenter = OverlappedPresenter.Create();
        presenter.SetBorderAndTitleBar(false, false);
        presenter.IsResizable = false;
        presenter.IsMaximizable = false;
        presenter.IsMinimizable = false;
        presenter.IsAlwaysOnTop = true;
        AppWindow.SetPresenter(presenter);
        AppWindow.IsShownInSwitchers = false;
        long ex = Native.GetWindowLongPtr(hwnd, Native.GWL_EXSTYLE).ToInt64();
        ex = (ex | Native.WS_EX_NOACTIVATE | Native.WS_EX_TOOLWINDOW | Native.WS_EX_TOPMOST) & ~Native.WS_EX_APPWINDOW;
        Native.SetWindowLongPtr(hwnd, Native.GWL_EXSTYLE, new IntPtr(ex));
        int none = Native.DWMWA_COLOR_NONE, square = Native.DWMWCP_DONOTROUND;
        Native.DwmSetWindowAttribute(hwnd, Native.DWMWA_BORDER_COLOR, ref none, sizeof(int));
        Native.DwmSetWindowAttribute(hwnd, Native.DWMWA_WINDOW_CORNER_PREFERENCE, ref square, sizeof(int));
        Native.MakeSeeThrough(hwnd);

        // No drop shadow on the pill (Yves, 9 Nov 2026): its ring and glow set it apart.
        capsule.SizeChanged += (_, _) => { shadowHost.Width = capsule.ActualWidth; glow.Width = capsule.ActualWidth + 8; };
        clock.Tick += (_, _) => UpdateClock();
        App.Shared.Changed += () => { if (visible) SafeRefresh(); };
        root.ActualThemeChanged += (_, _) => { contentKey = ""; if (visible) SafeRefresh(); };
        root.RequestedTheme = App.Shared.Theme;
        App.Shared.ThemeChanged += () => root.RequestedTheme = App.Shared.Theme;
    }

    private Brush Br(string key) => Ui.Br(key, root);

    // MARK: Showing and hiding

    public void Show()
    {
        try { ShowNow(); } catch (Exception e) { App.Log(e); }
    }

    public void Hide()
    {
        try { HideNow(); } catch (Exception e) { App.Log(e); }
    }

    private void ShowNow()
    {
        hideToken++;
        Refresh();
        if (visible) return;
        visible = true;
        Place();
        Native.ShowWindow(hwnd, Native.SW_SHOWNOACTIVATE);
        Native.SetWindowPos(hwnd, Native.HWND_TOPMOST, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW);
        shadow?.To(0.18f, 0.28, 0);
        // Slide up and fade in, with a little overshoot: 0.28 s, bezier (0.2, 1.3, 0.4, 1).
        bool fromTop = Settings.Current.PillSpot == "top";
        var v = Motion.VisualOf(stage);
        ElementCompositionPreview.SetIsTranslationEnabled(stage, true);
        if (Motion.ReducedMotion) { v.Opacity = 1; v.Properties.InsertVector3("Translation", Vector3.Zero); return; }
        var c = v.Compositor;
        v.Opacity = 0;
        v.Properties.InsertVector3("Translation", new Vector3(0, fromTop ? -16 : 16, 0));
        var ease = c.CreateCubicBezierEasingFunction(new Vector2(0.2f, 1.3f), new Vector2(0.4f, 1));
        var move = c.CreateVector3KeyFrameAnimation();
        move.InsertKeyFrame(1, Vector3.Zero, ease);
        move.Duration = TimeSpan.FromSeconds(0.28);
        v.StartAnimation("Translation", move);
        var fade = c.CreateScalarKeyFrameAnimation();
        fade.InsertKeyFrame(1, 1, c.CreateCubicBezierEasingFunction(new Vector2(0.2f, 0), new Vector2(0.4f, 1)));
        fade.Duration = TimeSpan.FromSeconds(0.28);
        v.StartAnimation("Opacity", fade);
    }

    private void HideNow()
    {
        if (!visible) return;
        visible = false;
        clock.Stop();
        int token = ++hideToken;
        bool fromTop = Settings.Current.PillSpot == "top";
        var v = Motion.VisualOf(stage);
        shadow?.To(0, 0.18, 0);
        if (!Motion.ReducedMotion)
        {
            var c = v.Compositor;
            var easeIn = c.CreateCubicBezierEasingFunction(new Vector2(0.42f, 0), new Vector2(1, 1));
            var move = c.CreateVector3KeyFrameAnimation();
            move.InsertKeyFrame(1, new Vector3(0, fromTop ? -10 : 10, 0), easeIn);
            move.Duration = TimeSpan.FromSeconds(0.18);
            v.StartAnimation("Translation", move);
            var fade = c.CreateScalarKeyFrameAnimation();
            fade.InsertKeyFrame(1, 0, easeIn);
            fade.Duration = TimeSpan.FromSeconds(0.18);
            v.StartAnimation("Opacity", fade);
        }
        Motion.After(root, 0.2, () => { if (token == hideToken && !visible) Native.ShowWindow(hwnd, Native.SW_HIDE); });
    }

    /// Bottom centre, top centre or near the cursor, on the screen the mouse is on.
    private void Place()
    {
        Native.GetCursorPos(out var mouse);
        var area = DisplayArea.GetFromPoint(new Windows.Graphics.PointInt32(mouse.X, mouse.Y), DisplayAreaFallback.Primary).WorkArea;
        double scale = Native.GetDpiForWindow(hwnd) / 96.0;
        if (scale <= 0) scale = 1;
        int w = (int)Math.Round(W * scale), h = (int)Math.Round(H * scale);
        int x = area.X + (area.Width - w) / 2, y;
        switch (Settings.Current.PillSpot)
        {
            case "top": y = area.Y + (int)(12 * scale); break;
            case "cursor":
                x = Math.Clamp(mouse.X - w / 2, area.X + 8, area.X + area.Width - w - 8);
                y = Math.Clamp(mouse.Y + (int)(24 * scale), area.Y + 8, area.Y + area.Height - h - 8);
                break;
            default: y = area.Y + area.Height - h - (int)(28 * scale); break;
        }
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(x, y, w, h));
        Native.Repaint(hwnd); // a resized window starts white again until its background is cleared
    }

    // MARK: What it shows

    /// The waveform, about 25 times a second.
    public void Levels()
    {
        if (!visible || App.Shared.CurrentPhase != App.Phase.Listening) return;
        var levels = App.Shared.Levels;
        for (int i = 0; i < bars.Children.Count && i < levels.Length; i++)
            ((Border)bars.Children[i]).Height = 4 + 20 * levels[i];
    }

    private string Key()
    {
        var app = App.Shared;
        return app.CurrentPhase switch
        {
            App.Phase.Listening => app.HandsFree ? "handsfree" : "listening",
            App.Phase.Working => app.Polishing ? "polishing" : "writing",
            _ => app.CurrentNotice switch
            {
                App.Notice.Pasted => "pasted",
                App.Notice.Copied => "copied",
                App.Notice.StyleSwitched => "style-" + app.NoticeText + app.StyleSwitched.App,
                App.Notice.Celebrate => "celebrate-" + app.NoticeText,
                App.Notice.NothingHeard => "nothing",
                App.Notice.Error => "error-" + app.NoticeText,
                App.Notice.Limit => "limit",
                App.Notice.Taste => "taste",
                App.Notice.Failed => "failed-" + app.FailedShown,
                App.Notice.Update => "update-" + Updates.Now + Updates.Required + Updates.Progress,
                App.Notice.SignIn => "signin-" + app.NoticeText,
                App.Notice.Thumbs => "thumbs",
                _ => "idle",
            },
        };
    }

    private void SafeRefresh()
    {
        try { Refresh(); } catch (Exception e) { App.Log(e); }
    }

    private void Refresh()
    {
        var key = Key();
        if (key == contentKey) return;
        contentKey = key;
        var app = App.Shared;
        bool error = app.CurrentPhase == App.Phase.Idle && app.CurrentNotice == App.Notice.Error;
        row.Children.Clear();
        clock.Stop();

        // Ring and glow colours.
        string ring = "PillLine"; double glowOpacity = 0;
        switch (key)
        {
            case "listening": ring = "Record"; glowOpacity = 0.14; break;
            case "handsfree": case "writing": case "polishing": case "limit": ring = "Accent"; glowOpacity = 0.14; break;
            default:
                if (error) { ring = "WarnText"; glowOpacity = 0.12; }
                else if (key.StartsWith("style-")) { ring = "Accent"; glowOpacity = 0.14; }
                else if (key.StartsWith("celebrate-") || key == "taste") { ring = "Gold"; glowOpacity = 0.16; }
                else if (key.StartsWith("update-") || key.StartsWith("signin-")) { ring = "Accent"; glowOpacity = 0.14; }
                else if (key.StartsWith("failed-")) { ring = "WarnText"; glowOpacity = 0.12; }
                break;
        }
        capsule.Background = Br("Pill");
        capsule.BorderBrush = Br(ring);
        glow.Background = glowOpacity > 0 ? Ui.Alpha(ring, root, glowOpacity) : null;

        // The app's icon on the left (not for errors).
        if (!error)
        {
            var icon = AppIcons.Cached(app.TargetApp?.ExePath);
            row.Children.Add(icon != null
                ? new Image { Source = icon, Width = 28, Height = 28 }
                : Ui.Tile("hi-laptop", 16, 28, 7, Br("Sunken"), Br("Muted")));
            if (icon == null && app.TargetApp?.ExePath is string path)
                _ = AppIcons.Get(path).ContinueWith(t => { if (t.Result != null) DispatcherQueue.TryEnqueue(() => { contentKey = ""; if (visible) SafeRefresh(); }); });
        }
        capsule.Padding = new Thickness(error ? 14 : 8, 0, 16, 0);

        var content = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
        switch (key)
        {
            case "listening":
            case "handsfree":
                content.Children.Add(Ui.Icon(app.HandsFree ? "hi-lock" : "hi-mic", 18, Br(app.HandsFree ? "AccentText" : "Record")));
                foreach (Border b in bars.Children) b.Background = Br("Accent");
                barsHost?.Children.Remove(bars);
                content.Children.Add(bars);
                barsHost = content;
                clockText = Ui.Text("0:00", 12, "medium", Br("Muted"));
                clockText.FontFeatures();
                content.Children.Add(clockText);
                UpdateClock();
                clock.Start();
                if (app.HandsFree) content.Children.Add(Action("Done", "hi-check", true, app.FinishHandsFree));
                break;
            case "writing":
            case "polishing":
                content.Children.Add(Ui.Icon("hi-sparkles", 18, Br("AccentText")));
                content.Children.Add(Shimmer());
                content.Children.Add(Ui.Text(key == "polishing" ? "Polishing" : "Writing", 13, "semibold", Br("Ink")));
                break;
            case "pasted":
            case "copied":
                content.Children.Add(Ui.Icon("hi-check", 18, Br("AccentText")));
                bool limited = Account.LimitReached;
                // When the AI style didn't go through, the label itself says what was pasted (short, so it never cuts off).
                bool plain = key == "pasted" && app.RewriteFailed && !limited;
                content.Children.Add(Ui.Text(key == "copied" ? "Copied" : plain ? "Pasted as Instant" : "Pasted", 13, "semibold", Br("Ink")));
                if (limited)
                {
                    // Free plan, cloud words used up: a small reminder each time you dictate.
                    var chip = new Border
                    {
                        Height = 24, Padding = new Thickness(9, 0, 9, 0), CornerRadius = new CornerRadius(12), Background = Br("AccentSoft"),
                        Child = Ui.Row(5, Ui.Icon("hi-laptop", 12, Br("AccentText")), Ui.Text("Private until Monday", 11.5, "semibold", Br("AccentText"))),
                    };
                    content.Children.Add(Ui.Plain(chip, () => App.Shared.OpenPage("Settings", "account")));
                }
                else if (!plain) content.Children.Add(Ui.Text($"{app.NoticeWords} {(app.NoticeWords == 1 ? "word" : "words")}", 12, "regular", Br("Muted")));
                if (key == "pasted")
                {
                    content.Children.Add(new Border { Width = 4 });
                    content.Children.Add(Action("Undo", "hi-undo", false, app.UndoPaste));
                    if (!limited) content.Children.Add(Action("Original", "hi-mic", false, app.PasteOriginal));
                }
                break;
            case "nothing":
                content.Children.Add(Ui.Icon("hi-mic", 18, Br("Muted")));
                var dots = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 3, VerticalAlignment = VerticalAlignment.Center };
                for (int i = 0; i < 8; i++) dots.Children.Add(new Ellipse { Width = 3, Height = 3, Fill = Br("Muted") });
                content.Children.Add(dots);
                content.Children.Add(Ui.Text("Didn't catch that", 13, "semibold", Br("Ink")));
                content.Children.Add(Action("Check mic", "hi-settings", false, () => App.Shared.OpenPage("Settings", "microphone")));
                break;
            case var ask when ask.StartsWith("signin-"):
                // The talk key with no account (or setup unfinished): nothing was recorded. Open Sayd shows the window.
                content.Children.Add(Ui.Icon("hi-mic", 18, Br("AccentText")));
                content.Children.Add(Ui.Text(app.NoticeText, 13, "semibold", Br("Ink")));
                content.Children.Add(Action("Open Sayd", "hi-home", true, App.Shared.OpenFront));
                break;
            case var failed when failed.StartsWith("failed-"):
                // A dictation that didn't go through: its recording is kept, so Try again sends it again.
                // No internet says so; anything else is ours, with Tell us next to Try again (Yves, 21 Nov 2026).
                bool offline = app.NoticeText == "No internet connection";
                content.Children.Add(Ui.Icon(offline ? "hi-wifioff" : "hi-refresh", 18, Br("WarnText")));
                content.Children.Add(Ui.Text(offline ? "No internet. Check your connection" : "Didn't go through on our side", 13, "semibold", Br("Ink")));
                if (app.FailedShown is Guid failedId)
                    content.Children.Add(Action("Try again", "hi-refresh", true, () => App.Shared.Retry(failedId, fromPill: true)));
                if (!offline) content.Children.Add(Action("Tell us", "hi-message", false, () => App.Shared.OpenFeedback(Feedback.Source.Failed)));
                break;
            case "thumbs":
                // Now and then after a paste (Feedback.ThumbsNow): one tap to say whether it came out right.
                content.Children.Add(Ui.Icon("hi-message", 18, Br("AccentText")));
                content.Children.Add(Ui.Text("Did this come out right?", 13, "semibold", Br("Ink")));
                content.Children.Add(Action("Yes", "hi-thumb-up", false, () => App.Shared.Thumbs(up: true)));
                content.Children.Add(Action("No", "hi-thumb-down", false, () => App.Shared.Thumbs(up: false)));
                break;
            case "taste":
                content.Children.Add(Ui.Icon("hi-sparkles", 18, Br("Gold")));
                content.Children.Add(Ui.Text(app.NoticeText, 13, "semibold", Br("Ink")));
                content.Children.Add(Action("Upgrade", "hi-sparkles", false, () => App.Shared.OpenPage("Settings", "account")));
                break;
            case "limit":
                content.Children.Add(Ui.Icon("hi-laptop", 18, Br("AccentText")));
                content.Children.Add(Ui.Text(app.NoticeText, 13, "semibold", Br("Ink")));
                content.Children.Add(Action("Upgrade", "hi-sparkles", false, () => App.Shared.OpenPage("Settings", "account")));
                break;
            default:
                if (key.StartsWith("style-"))
                {
                    var (mode, forApp) = app.StyleSwitched;
                    var circles = Ui.Row(4);
                    foreach (var m in Writer.Modes)
                    {
                        bool on = m == mode;
                        circles.Children.Add(new Border
                        {
                            Width = 24, Height = 24, CornerRadius = new CornerRadius(12), Background = Br(on ? "Accent" : "PillSunken"),
                            Child = Ui.Icon(Writer.Icon(m), 13, Br(on ? "OnAccent" : "Muted")),
                        });
                    }
                    content.Children.Add(circles);
                    content.Children.Add(Ui.Text(Writer.ShortTitle(mode), 13, "semibold", Br("Ink")));
                    content.Children.Add(Ui.Text(forApp != null ? $"for {forApp}" : $"Ctrl + Alt + {Array.IndexOf(Writer.Modes, mode) + 1}", 12, "regular", Br("Muted")));
                }
                else if (key.StartsWith("update-"))
                {
                    // An important update is ready, or this version is too old to dictate with.
                    bool ready = Updates.Now == Updates.State.Ready;
                    content.Children.Add(Ui.Icon("hi-download", 18, Br("AccentText")));
                    content.Children.Add(Ui.Text(Updates.Required ? "Update Sayd to keep dictating" : "Important update ready", 13, "semibold", Br("Ink")));
                    if (ready) content.Children.Add(Action("Restart", "hi-refresh", true, Updates.Restart));
                    else content.Children.Add(Ui.Text(Updates.Now == Updates.State.Downloading ? $"{Updates.Progress}%" : "", 12, "regular", Br("Muted")));
                }
                else if (key.StartsWith("celebrate-"))
                {
                    content.Children.Add(Ui.Icon(app.NoticeIcon.Length > 0 ? app.NoticeIcon : "hi-star", 18, Br("Gold")));
                    content.Children.Add(Ui.Text(app.NoticeText, 13, "semibold", Br("Ink")));
                    content.Children.Add(Ui.Icon("hi-sparkles", 15, Br("Gold")));
                }
                else if (error)
                {
                    content.Children.Add(Ui.Icon(app.NoticeText.ToLowerInvariant().Contains("hear") ? "hi-mic" : "hi-info", 18, Br("WarnText")));
                    var t = Ui.Text(app.NoticeText, 13, "semibold", Br("Ink"));
                    t.MaxWidth = 340;
                    content.Children.Add(t);
                }
                break;
        }
        row.Children.Add(content);
        // The new content springs in: opacity and 85% scale, spring(0.4, 0.35).
        if (!Motion.ReducedMotion)
        {
            content.Loaded += (_, _) =>
            {
                var v = Motion.VisualOf(content);
                v.CenterPoint = new Vector3((float)content.ActualWidth / 2, (float)content.ActualHeight / 2, 0);
                v.Scale = new Vector3(0.85f, 0.85f, 1);
                v.Opacity = 0;
                Motion.Spring(content, "Scale", Vector3.One, 0.4, 0.35);
                Motion.Ease(content, "Opacity", 1, 0.2);
            };
        }
    }

    private void UpdateClock()
    {
        if (clockText == null || App.Shared.RecordingStartedAt is not DateTime started) return;
        int s = Math.Max(0, (int)(DateTime.Now - started).TotalSeconds);
        clockText.Text = $"{s / 60}:{s % 60:00}";
    }

    /// A small button on the pill, like Undo or Done.
    private Button Action(string label, string icon, bool primary, Action run)
    {
        var ink = Br(primary ? "OnAccent" : "Ink");
        var body = new Border
        {
            Height = 28, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(14),
            Background = Br(primary ? "Accent" : "PillSunken"),
            Child = Ui.Row(5, Ui.Icon(icon, 13, ink), Ui.Text(label, 12, "semibold", ink)),
        };
        var b = Ui.Plain(body, run);
        b.VerticalAlignment = VerticalAlignment.Center;
        return b;
    }

    /// A soft light sweeping across a bar while Sayd writes: 92 x 6, 1.1 s, forever.
    private FrameworkElement Shimmer()
    {
        var track = new Grid { Width = 92, Height = 6, VerticalAlignment = VerticalAlignment.Center };
        track.Children.Add(new Border { CornerRadius = new CornerRadius(3), Background = Br("PillSunken") });
        var accent = ((SolidColorBrush)Br("Accent")).Color;
        var clear = Windows.UI.Color.FromArgb(0, accent.R, accent.G, accent.B);
        var sweep = new Border
        {
            Width = 92 * 0.6, CornerRadius = new CornerRadius(3), HorizontalAlignment = HorizontalAlignment.Left,
            Background = new LinearGradientBrush
            {
                StartPoint = new Windows.Foundation.Point(0, 0.5), EndPoint = new Windows.Foundation.Point(1, 0.5),
                GradientStops = { new GradientStop { Color = clear, Offset = 0 }, new GradientStop { Color = accent, Offset = 0.5 }, new GradientStop { Color = clear, Offset = 1 } },
            },
        };
        track.Children.Add(sweep);
        track.Clip = new RectangleGeometry { Rect = new Windows.Foundation.Rect(0, 0, 92, 6) };
        sweep.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            ElementCompositionPreview.SetIsTranslationEnabled(sweep, true);
            var v = Motion.VisualOf(sweep);
            var c = v.Compositor;
            var a = c.CreateScalarKeyFrameAnimation();
            a.InsertKeyFrame(0, -92, c.CreateLinearEasingFunction());
            a.InsertKeyFrame(1, 92, c.CreateLinearEasingFunction());
            a.Duration = TimeSpan.FromSeconds(1.1);
            a.IterationBehavior = AnimationIterationBehavior.Forever;
            v.StartAnimation("Translation.X", a);
        };
        return track;
    }
}

internal static class TextBlockExtensions
{
    /// Digits of equal width, so the clock doesn't wobble (.monospacedDigit()).
    public static void FontFeatures(this TextBlock t) => Microsoft.UI.Xaml.Documents.Typography.SetNumeralAlignment(t, Microsoft.UI.Xaml.FontNumeralAlignment.Tabular);
}
