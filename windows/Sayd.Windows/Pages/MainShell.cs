using System;
using System.Collections.Generic;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;

namespace Sayd;

/// The main Sayd window once you're set up: tabs across the top (design B1, Evergreen), then the page (MainWindow.swift).
internal sealed class MainShell : UserControl
{
    private static readonly string[] Tabs = { "Home", "History", "Dictionary", "Progress" };
    private static readonly string[] TabIcons = { "hi-home", "hi-history", "hi-dictionary", "hi-chart" };

    private readonly Grid root = new();
    private readonly Grid pageHost = new();
    private readonly Grid overlay = new();
    private readonly Action reload;
    private Segments? tabs;
    private Pill? streak, level;
    private Border? settingsButton;
    private Image? wordmark;
    private string page = "Home";
    private SettingsPage? settingsPage;
    private string? pendingPane;

    private void OnPageRequest(string to, string? pane)
    {
        pendingPane = pane;
        if (to == "Settings" && page == "Settings" && pane != null) settingsPage?.Go(pane);
        else Go(to);
        pendingPane = null;
    }

    private void OpenSearch()
    {
        if (System.Linq.Enumerable.Any(System.Linq.Enumerable.OfType<FrameworkElement>(overlay.Children), c => c.Tag as string == "search")) return;
        Overlays.Search(overlay, Go);
    }

    private void OnLimitSheet()
    {
        App.Shared.LimitSheetPending = false;
        DispatcherQueue.TryEnqueue(() => Overlays.LimitSheet(overlay));
    }

    /// Too old to dictate: the update card covers the window until the update is installed.
    private void OnUpdates() { if (Updates.Required) Overlays.UpdateRequired(overlay); }

    /// Something already over the window (a celebration, the limit sheet, search, a dialog): the week question waits.
    private bool Busy() => overlay.Children.Count > 0;

    private void OnFeedback() => DispatcherQueue.TryEnqueue(() =>
    {
        if (App.Shared.PendingFeedback is not FeedbackSheet sheet) return;
        App.Shared.PendingFeedback = null;
        // One feedback screen at a time: a new one replaces the old.
        foreach (var old in System.Linq.Enumerable.ToList(System.Linq.Enumerable.OfType<FrameworkElement>(overlay.Children)))
            if (old.Tag as string == "feedback") overlay.Children.Remove(old);
        FeedbackSheets.Show(overlay, sheet);
    });

    private void OnCelebrations() => DispatcherQueue.TryEnqueue(() => Overlays.NextCelebration(overlay));
    private void OnShare() => DispatcherQueue.TryEnqueue(() =>
    {
        if (App.Shared.PendingShare is not ShareRequest r) return;
        App.Shared.PendingShare = null;
        ShareStudio.Show(overlay, r);
    });

    public MainShell(Action reload)
    {
        this.reload = reload;
        Content = root;
        Loaded += (_, _) =>
        {
            Build();
            Store.Changed += Refresh; App.Shared.Toast += ShowToast; App.Shared.PageRequest += OnPageRequest;
            App.Shared.LimitSheet += OnLimitSheet; App.Shared.CelebrationsChanged += OnCelebrations; App.Shared.ShareRequested += OnShare;
            App.Shared.FeedbackRequested += OnFeedback;
            Updates.Changed += OnUpdates;
            OnUpdates();
            // The week question at a success moment, a moment after the window opens (Feedback.MomentNow).
            Motion.After(this, 1.5, () => { if (page == "Home" && !Busy()) App.Shared.AskWeekIfDue(); });
            OnFeedback();
            // Waiting moments and the limit sheet show when the window opens.
            if (App.Shared.LimitSheetPending) OnLimitSheet();
            OnCelebrations();
            OnShare();
        };
        Unloaded += (_, _) =>
        {
            Store.Changed -= Refresh; App.Shared.Toast -= ShowToast; App.Shared.PageRequest -= OnPageRequest;
            App.Shared.LimitSheet -= OnLimitSheet; App.Shared.CelebrationsChanged -= OnCelebrations; App.Shared.ShareRequested -= OnShare;
            App.Shared.FeedbackRequested -= OnFeedback;
            Updates.Changed -= OnUpdates;
        };
        Ui.RebuildOnTheme(this, Build);
        // Ctrl + , opens Settings (the Mac's Command + comma).
        var settingsKey = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = (Windows.System.VirtualKey)0xBC, Modifiers = Windows.System.VirtualKeyModifiers.Control };
        settingsKey.Invoked += (_, e) => { e.Handled = true; Go("Settings"); };
        KeyboardAccelerators.Add(settingsKey);
        // Ctrl + K opens search from anywhere in the window (the Mac's Command + K).
        var searchKey = new Microsoft.UI.Xaml.Input.KeyboardAccelerator { Key = Windows.System.VirtualKey.K, Modifiers = Windows.System.VirtualKeyModifiers.Control };
        searchKey.Invoked += (_, e) => { e.Handled = true; OpenSearch(); };
        KeyboardAccelerators.Add(searchKey);
        // Windows otherwise pops up "Ctrl+," tooltips over the page when these shortcuts exist.
        KeyboardAcceleratorPlacementMode = Microsoft.UI.Xaml.Input.KeyboardAcceleratorPlacementMode.Hidden;
    }

    private Brush Br(string k) => Ui.Br(k, this);

    private void Build()
    {
        root.Children.Clear();
        root.RowDefinitions.Clear();
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(52) });
        root.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1) });
        root.RowDefinitions.Add(new RowDefinition());
        root.Background = Br("Bg");
        root.RequestedTheme = App.Shared.Theme;

        var header = new Grid { Padding = new Thickness(16, 0, 16, 0) };
        header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(260) });
        header.ColumnDefinitions.Add(new ColumnDefinition());
        header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(260) });

        // The Mac keeps this corner for its window buttons; Windows has them in the title bar, so the wordmark sits here.
        wordmark = new Image { Height = 18, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center,
                               Source = new SvgImageSource(new Uri("ms-appx:///Assets/Brand/" + (ActualTheme == ElementTheme.Dark ? "Wordmark-dark.svg" : "Wordmark-light.svg"))) };
        header.Children.Add(wordmark);

        var options = new List<(string?, string, string)>();
        for (int i = 0; i < Tabs.Length; i++) options.Add((TabIcons[i], Tabs[i], ""));
        tabs = new Segments(options, Array.IndexOf(Tabs, page), i => Go(Tabs[i]), tabs: true) { HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        Grid.SetColumn(tabs, 1);
        header.Children.Add(tabs);

        var stats = Stats.Now;
        streak = new Pill { Icon = "hi-fire", Text = stats.Streak.ToString(), VerticalAlignment = VerticalAlignment.Center };
        streak.IconBrush = Br("Fire");
        ToolTipService.SetToolTip(streak, "Day streak");
        level = new Pill { Icon = "hi-crown", Text = $"Lv {stats.Level}", VerticalAlignment = VerticalAlignment.Center };
        level.IconBrush = Br("Gold");
        ToolTipService.SetToolTip(level, stats.LevelTitle);
        var search = HeaderButton("hi-search", "Search  Ctrl + K", false, OpenSearch, out _);
        var settings = HeaderButton("hi-settings", "Settings  Ctrl + ,", page == "Settings", () => Go("Settings"), out settingsButton);
        var right = Ui.Row(6, streak, level, search, settings);
        right.HorizontalAlignment = HorizontalAlignment.Right;
        right.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(right, 2);
        header.Children.Add(right);
        root.Children.Add(header);

        var line = new Border { Background = Br("Line") };
        Grid.SetRow(line, 1);
        root.Children.Add(line);
        Grid.SetRow(pageHost, 2);
        Ui.Attach(root, pageHost);
        Grid.SetRowSpan(overlay, 3);
        Ui.Attach(root, overlay);
        // A redraw (light or dark switched) keeps the Settings section you were on.
        if (page == "Settings" && pendingPane == null) pendingPane = settingsPage?.Pane;
        ShowPage(false);
        pendingPane = null;
    }

    private Button HeaderButton(string icon, string tip, bool on, Action run, out Border box)
    {
        box = new Border
        {
            Width = 32, Height = 32, CornerRadius = new CornerRadius(8),
            Background = on ? Br("Sunken") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
            Child = Ui.Icon(icon, 18, Br(on ? "Ink" : "Muted")),
        };
        return Ui.Plain(box, run, tip);
    }

    private void Refresh() => DispatcherQueue.TryEnqueue(() =>
    {
        var stats = Stats.Now;
        if (streak != null) streak.Text = stats.Streak.ToString();
        if (level != null) level.Text = $"Lv {stats.Level}";
    });

    public void Go(string to)
    {
        if (to == page) return;
        page = to;
        int index = Array.IndexOf(Tabs, to);
        tabs?.Select(index, false);
        if (settingsButton != null)
        {
            bool on = to == "Settings";
            settingsButton.Background = on ? Br("Sunken") : new SolidColorBrush(Microsoft.UI.Colors.Transparent);
            if (settingsButton.Child is HugeIcon ic) ic.Foreground = Br(on ? "Ink" : "Muted");
        }
        ShowPage(true);
    }

    /// The new page comes in from a little below, fading in from 98%: spring(0.45, 0.2). The old one simply goes.
    private void ShowPage(bool animate)
    {
        FrameworkElement view = page switch
        {
            "History" => new HistoryPage(overlay),
            "Dictionary" => new DictionaryPage(),
            "Progress" => new ProgressPage(),
            "Settings" => settingsPage = new SettingsPage(reload, overlay, pendingPane),
            _ => new HomePage(Go),
        };
        pageHost.Children.Clear();
        pageHost.Children.Add(view);
        if (!animate || Motion.ReducedMotion) return;
        view.Loaded += (_, _) =>
        {
            var v = Motion.VisualOf(view);
            ElementCompositionPreview.SetIsTranslationEnabled(view, true);
            v.CenterPoint = new Vector3((float)view.ActualWidth / 2, (float)view.ActualHeight / 2, 0);
            v.Opacity = 0;
            v.Scale = new Vector3(0.98f, 0.98f, 1);
            v.Properties.InsertVector3("Translation", new Vector3(0, 14, 0));
            Motion.Spring(view, "Translation", Vector3.Zero, 0.45, 0.2);
            Motion.Spring(view, "Scale", Vector3.One, 0.45, 0.2);
            Motion.Ease(view, "Opacity", 1, 0.25);
        };
    }

    /// The toast at the bottom: slides up and fades in, snappy(0.22), and goes after 2 seconds.
    private void ShowToast(string text)
    {
        var toast = new Toast { Text = text, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, 28) };
        overlay.Children.Add(toast);
        toast.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            ElementCompositionPreview.SetIsTranslationEnabled(toast, true);
            var v = Motion.VisualOf(toast);
            v.Opacity = 0;
            v.Properties.InsertVector3("Translation", new Vector3(0, 40, 0));
            Motion.Spring(toast, "Translation", Vector3.Zero, 0.22, 0.15);
            Motion.Ease(toast, "Opacity", 1, 0.18);
        };
        Motion.After(toast, 2.2, () =>
        {
            if (!Motion.ReducedMotion) { Motion.Spring(toast, "Translation", new Vector3(0, 40, 0), 0.22, 0); Motion.Ease(toast, "Opacity", 0, 0.18); }
            Motion.After(overlay, 0.25, () => overlay.Children.Remove(toast));
        });
    }
}
