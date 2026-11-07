using System;
using System.Linq;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// The panel that opens from the tray icon (MenuPanel in SaydApp.swift): status and today's goal, the writing style,
/// the last dictation, then Open Sayd, Microphone, AI, Cloud words, Pause and Quit. It closes when you click elsewhere.
internal sealed class TrayPanel : Window
{
    private readonly Grid root = new();
    private readonly StackPanel col = new() { Spacing = 6, Padding = new Thickness(6), Width = 320 };
    private bool showMics;
    private readonly IntPtr hwnd;

    public TrayPanel()
    {
        Title = "Sayd";
        root.Children.Add(col);
        Content = root;
        hwnd = WinRT.Interop.WindowNative.GetWindowHandle(this);
        var presenter = OverlappedPresenter.Create();
        presenter.SetBorderAndTitleBar(true, false);
        presenter.IsResizable = false; presenter.IsMaximizable = false; presenter.IsMinimizable = false; presenter.IsAlwaysOnTop = true;
        AppWindow.SetPresenter(presenter);
        AppWindow.IsShownInSwitchers = false;
        long ex = Native.GetWindowLongPtr(hwnd, Native.GWL_EXSTYLE).ToInt64();
        Native.SetWindowLongPtr(hwnd, Native.GWL_EXSTYLE, new IntPtr((ex | Native.WS_EX_TOOLWINDOW) & ~Native.WS_EX_APPWINDOW));
        root.RequestedTheme = App.Shared.Theme;
        Activated += (_, e) => { if (e.WindowActivationState == WindowActivationState.Deactivated) Close(); };
        root.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Escape) Close(); };
        App.Shared.Changed += Repaint;
        Closed += (_, _) => App.Shared.Changed -= Repaint;
        Build();
    }

    private Brush Br(string k) => Ui.Br(k, root);
    private void Repaint() => DispatcherQueue.TryEnqueue(Build);

    /// Opens above the tray, near the pointer, on the screen the pointer is on.
    public void ShowNearTray()
    {
        Native.GetCursorPos(out var mouse);
        var area = DisplayArea.GetFromPoint(new Windows.Graphics.PointInt32(mouse.X, mouse.Y), DisplayAreaFallback.Primary).WorkArea;
        double scale = Native.GetDpiForWindow(hwnd) / 96.0;
        if (scale <= 0) scale = 1;
        col.Measure(new Windows.Foundation.Size(320, double.PositiveInfinity));
        int w = (int)Math.Round(320 * scale), h = (int)Math.Round((col.DesiredSize.Height + 2) * scale);
        int x = Math.Clamp(mouse.X - w / 2, area.X + 8, area.X + area.Width - w - 8);
        int y = area.Y + area.Height - h - (int)(12 * scale);
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(x, y, w, h));
        Activate();
        Native.SetForegroundWindow(hwnd);
    }

    private void Resize()
    {
        double scale = Native.GetDpiForWindow(hwnd) / 96.0;
        if (scale <= 0) scale = 1;
        col.Measure(new Windows.Foundation.Size(320, double.PositiveInfinity));
        var pos = AppWindow.Position;
        int oldH = AppWindow.Size.Height;
        int h = (int)Math.Round((col.DesiredSize.Height + 2) * scale);
        AppWindow.MoveAndResize(new Windows.Graphics.RectInt32(pos.X, pos.Y + oldH - h, AppWindow.Size.Width, h));
    }

    private void Build()
    {
        var app = App.Shared;
        var stats = Stats.Now;
        root.Background = Br("Bg");
        col.Children.Clear();

        // Status and today's goal
        bool needsAccess = !Settings.Current.MicAllowed || app.MicFailed;
        string status = needsAccess ? "Needs access" : app.Paused ? "Paused" : app.CurrentPhase switch
        {
            App.Phase.Listening => "Listening", App.Phase.Working => app.Polishing ? "Polishing" : "Writing", _ => "Ready",
        };
        string dot = needsAccess ? "WarnText" : app.Paused ? "Gold" : app.CurrentPhase == App.Phase.Listening ? "Record" : "Accent";
        var ring = new Grid { Width = 44, Height = 44 };
        ring.Children.Add(new Ring(44, stats.GoalProgress, "Accent", 4));
        ring.Children.Add(Ui.Icon("hi-mic", 18, Br("Ink")));
        var line1 = Ui.Row(6, new Microsoft.UI.Xaml.Shapes.Ellipse { Width = 7, Height = 7, Fill = Br(dot), VerticalAlignment = VerticalAlignment.Center }, Ui.Text(status, 13, "semibold", Br("Ink")));
        var line2 = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 12, Foreground = Br("Muted") };
        line2.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "Hold " });
        line2.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = app.TalkKeyShort, FontFamily = Ui.Font("GeistSemiBold"), Foreground = Br("AccentText") });
        line2.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = " and talk" });
        var streak = new Pill { Icon = "hi-fire", Text = stats.Streak.ToString(), VerticalAlignment = VerticalAlignment.Center };
        streak.IconBrush = Br("Fire");
        ToolTipService.SetToolTip(streak, "Day streak");
        var head = new Grid { ColumnSpacing = 12, Padding = new Thickness(10) };
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition());
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.Children.Add(ring);
        var texts = Ui.Column(3, line1, line2);
        texts.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(texts, 1); head.Children.Add(texts);
        Grid.SetColumn(streak, 2); head.Children.Add(streak);
        col.Children.Add(head);
        if (UpdateCard.Visible)
        {
            var card = UpdateCard.Make(root, compact: true);
            card.Margin = new Thickness(6, 0, 6, 4);
            col.Children.Add(card);
        }

        // Writing style
        var styles = new Grid { ColumnSpacing = 4, Padding = new Thickness(4), CornerRadius = new CornerRadius(10), Margin = new Thickness(6, 0, 6, 0), Background = Br("Sunken") };
        for (int i = 0; i < Writer.Modes.Length; i++)
        {
            styles.ColumnDefinitions.Add(new ColumnDefinition());
            var mode = Writer.Modes[i];
            bool on = Settings.Current.WritingMode == mode;
            var label = Ui.Text(Writer.ShortTitle(mode), 10, "semibold", Br(on ? "Ink" : "Muted"));
            label.HorizontalAlignment = HorizontalAlignment.Center;
            var body = new Border
            {
                Height = 42, CornerRadius = new CornerRadius(8), Background = on ? Br("Surface") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
                Child = Ui.Column(3, Ui.Icon(Writer.Icon(mode), 16, Br(on ? "Ink" : "Muted")), label),
            };
            ((StackPanel)body.Child).VerticalAlignment = VerticalAlignment.Center;
            var b = Ui.Plain(body, () => { Settings.Current.WritingMode = mode; Settings.Current.Save(); Build(); }, Writer.Title(mode));
            b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            Grid.SetColumn(b, i);
            styles.Children.Add(b);
        }
        col.Children.Add(styles);

        // Last dictation
        if (Store.History.FirstOrDefault() is HistoryEntry last)
        {
            var top = new Grid();
            top.Children.Add(Ui.Row(5, Ui.AppIcon(last.ExePath, 16, root), Ui.Text($"Last, in {last.AppName ?? "an app"}", 11, "regular", Br("Muted"))));
            var time = Ui.Text(last.Date.ToString("t"), 11, "regular", Br("Muted"));
            time.HorizontalAlignment = HorizontalAlignment.Right;
            top.Children.Add(time);
            var text = new TextBlock { Text = last.Cleaned, FontFamily = Ui.Font("Geist"), FontSize = 13, LineHeight = 18, MaxLines = 3, TextWrapping = TextWrapping.Wrap, TextTrimming = TextTrimming.CharacterEllipsis, Foreground = Br("Ink") };
            var buttons = new Grid { ColumnSpacing = 6 };
            buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
            var copy = MenuButton("hi-copy", "Copy", true, () => { App.Shared.Copy(last.Cleaned); Close(); });
            var again = MenuButton("hi-undo", "Paste again", false, () => { Close(); App.Shared.PasteAgain(last.Cleaned); });
            Grid.SetColumn(again, 1);
            buttons.Children.Add(copy); buttons.Children.Add(again);
            var card = Widgets.Box(Ui.Column(8, top, text, buttons), root, "Surface", 10, new Thickness(12), line: true);
            card.Margin = new Thickness(6, 2, 6, 0);
            col.Children.Add(card);
        }

        col.Children.Add(Divider());
        var rows = new StackPanel();
        if (needsAccess) rows.Children.Add(MenuRow("hi-mic", "Allow microphone", null, null, warn: true, () => { Close(); App.Shared.OpenPage("Settings", "general"); }));
        rows.Children.Add(MenuRow("hi-home", "Open Sayd", null, null, false, () => { Close(); App.Shared.OpenPage("Home"); }));
        string micName = Settings.Current.MicrophoneId.Length == 0 ? "Automatic" : Recorder.DeviceName;
        rows.Children.Add(MenuRow("hi-mic", "Microphone", micName, showMics ? "hi-up" : "hi-down", false, () => { showMics = !showMics; Build(); Resize(); }));
        if (showMics)
        {
            var mics = new StackPanel { Margin = new Thickness(26, 0, 0, 0) };
            mics.Children.Add(MicChoice("", "Automatic", "Windows' default, fastest"));
            foreach (var m in Recorder.Microphones()) mics.Children.Add(MicChoice(m.Id, m.Name, "Connected"));
            rows.Children.Add(mics);
        }
        var recent = Store.History.Take(20).Where(e => e.Engine != null && e.Seconds != null).Select(e => e.Seconds!.Value).ToList();
        string place = Settings.Current.CloudEnabled && Account.CanUseCloud ? "Cloud" : "Instant only";
        string ai = recent.Count > 0 ? $"{place}, {recent.Average():0.0}s" : place;
        rows.Children.Add(MenuRow(Settings.Current.CloudEnabled ? "hi-cloud" : "hi-laptop", "AI", ai, null, false, () => { Close(); App.Shared.OpenPage("Settings", "ai"); }));
        string plan = Account.IsPro ? "Unlimited" : Account.LimitReached ? "Private until Monday" : $"{Account.CloudLeft:N0} left this week";
        rows.Children.Add(MenuRow(Account.IsPro ? "hi-sparkles" : "hi-crown", Account.IsPro ? "Sayd Pro" : "Cloud words", plan, null, false, () => { Close(); App.Shared.OpenPage("Settings", "account"); }));
        col.Children.Add(rows);
        col.Children.Add(Divider());
        if (app.Paused) col.Children.Add(MenuRow("hi-play", "Resume Sayd", $"Paused until {Settings.Current.PausedUntil:t}", null, false, () => { App.Shared.Resume(); Build(); }));
        else col.Children.Add(MenuRow("hi-pause", "Pause for 1 hour", null, null, false, () => { App.Shared.Pause(1); Close(); }));
        col.Children.Add(MenuRow("hi-logout", "Quit Sayd", null, null, false, () => { Close(); App.Shared.QuitApp(); }));
    }

    private Border Divider() => new() { Height = 1, Background = Br("Line"), Margin = new Thickness(8, 2, 8, 2) };

    private Button MenuButton(string icon, string text, bool primary, Action run)
    {
        var ink = Br(primary ? "OnAccent" : "Ink");
        var row = Ui.Row(5, Ui.Icon(icon, 14, ink), Ui.Text(text, 12, "semibold", ink));
        row.HorizontalAlignment = HorizontalAlignment.Center;
        var b = Ui.Plain(new Border { Height = 28, CornerRadius = new CornerRadius(7), Background = Br(primary ? "Accent" : "Sunken"), Child = row }, run);
        b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }

    /// One row: icon, title, a note on the right. Turns green under the pointer (MenuRow).
    private Button MenuRow(string icon, string title, string? meta, string? chevron, bool warn, Action run)
    {
        var bg = new Border { CornerRadius = new CornerRadius(7) };
        var ic = Ui.Icon(icon, 16, Br(warn ? "WarnText" : "Muted"));
        var t = Ui.Text(title, 13, "regular", Br(warn ? "WarnText" : "Ink"));
        var grid = new Grid { Height = 32, Padding = new Thickness(10, 0, 10, 0), ColumnSpacing = 10 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(ic);
        Grid.SetColumn(t, 1); grid.Children.Add(t);
        TextBlock? m = null;
        if (meta != null) { m = Ui.Text(meta, 12, "regular", Br("Muted")); m.MaxWidth = 150; Grid.SetColumn(m, 2); grid.Children.Add(m); }
        HugeIcon? ch = null;
        if (chevron != null) { ch = Ui.Icon(chevron, 12, Br("Muted")); Grid.SetColumn(ch, 3); grid.Children.Add(ch); }
        var host = new Grid { Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
        host.Children.Add(bg); host.Children.Add(grid);
        host.PointerEntered += (_, _) =>
        {
            bg.Background = Br("Accent");
            var on = Br("OnAccent");
            ic.Foreground = on; t.Foreground = on; if (m != null) m.Foreground = Ui.Alpha("OnAccent", root, 0.85); if (ch != null) ch.Foreground = on;
        };
        host.PointerExited += (_, _) =>
        {
            bg.Background = null;
            ic.Foreground = Br(warn ? "WarnText" : "Muted"); t.Foreground = Br(warn ? "WarnText" : "Ink"); if (m != null) m.Foreground = Br("Muted"); if (ch != null) ch.Foreground = Br("Muted");
        };
        var b = Ui.Plain(host, run);
        b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }

    private FrameworkElement MicChoice(string id, string name, string sub)
    {
        bool on = Settings.Current.MicrophoneId == id;
        var row = new Grid { Height = 34, Padding = new Thickness(10, 0, 10, 0), ColumnSpacing = 10 };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition());
        row.Children.Add(SettingsParts.Radio(root, on));
        var texts = Ui.Column(0, Ui.Text(name, 12, on ? "semibold" : "regular", Br("Ink")), Ui.Text(sub, 10, "regular", Br("Muted")));
        texts.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(texts, 1); row.Children.Add(texts);
        var b = Ui.Plain(Widgets.HoverRow(row, root, 7), () => { Settings.Current.MicrophoneId = id; Settings.Current.Save(); showMics = false; Build(); Resize(); });
        b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }
}
