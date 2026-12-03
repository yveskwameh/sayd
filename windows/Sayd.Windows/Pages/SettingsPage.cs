using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using static Sayd.SettingsParts;

namespace Sayd;

/// Settings: seven sections down the left, the chosen one on the right (SettingsScreen.swift).
/// The Mac's hidden Developer section (your own API keys, test mode) is for Sayd's admins and isn't on Windows.
internal sealed class SettingsPage : UserControl
{
    private static readonly (string Id, string Title, string Icon, string Sub)[] Panes =
    {
        ("general", "General", "hi-settings", "The basics"),
        ("appearance", "Appearance", "hi-brush", "Light, dark, or follow Windows"),
        ("shortcuts", "Shortcuts", "hi-keyboard", "Every key Sayd listens for"),
        ("microphone", "Microphone", "hi-mic", "Pick what Sayd hears you through"),
        ("styles", "Writing styles", "hi-styles", "Each app can get its own style"),
        ("ai", "AI and privacy", "hi-shield", "Where your words are polished, and what is kept"),
        ("account", "Plan and account", "hi-crown", "Your plan, version and feedback"),
    };

    private readonly Action reload;
    private readonly Panel overlay;
    private readonly Grid root = new();
    private readonly StackPanel sideItems = new() { Spacing = 2 };
    private readonly Border sideIndicator = new() { Height = 34, CornerRadius = new CornerRadius(9), VerticalAlignment = VerticalAlignment.Top };
    private readonly ScrollViewer scroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollMode = ScrollMode.Disabled, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
    private string pane;
    private bool shown;

    public SettingsPage(Action reload, Panel overlay, string? pane = null)
    {
        this.reload = reload;
        this.overlay = overlay;
        this.pane = pane ?? "general";
        Content = root;
        Loaded += (_, _) => { Build(); Account.Changed += AccountChanged; PrivateSpeech.Changed += SpeechChanged; PrivateWriter.Changed += SpeechChanged; };
        Unloaded += (_, _) => { Account.Changed -= AccountChanged; PrivateSpeech.Changed -= SpeechChanged; PrivateWriter.Changed -= SpeechChanged; };
        Ui.RebuildOnTheme(this, Build);
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private void AccountChanged() => DispatcherQueue.TryEnqueue(() => { if (pane == "ai") ShowPane(false); });
    private void SpeechChanged() => DispatcherQueue.TryEnqueue(() => { if (pane == "ai") ShowPane(false); });

    /// The section showing now, so a redraw (light or dark switched) stays on it.
    public string Pane => pane;

    public void Go(string to) { pane = to; PaintSide(true); ShowPane(true); }

    private void Build()
    {
        root.Children.Clear();
        root.ColumnDefinitions.Clear();
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(230) });
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1) });
        root.ColumnDefinitions.Add(new ColumnDefinition());

        // Sidebar
        var side = new Grid { Padding = new Thickness(14, 24, 14, 24) };
        side.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        side.RowDefinitions.Add(new RowDefinition());
        side.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        side.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = "SETTINGS", Margin = new Thickness(10, 0, 0, 6) });
        var itemsHost = new Grid();
        sideIndicator.Background = Br("Sunken");
        Ui.Attach(itemsHost, sideIndicator);
        Ui.Attach(itemsHost, sideItems);
        Grid.SetRow(itemsHost, 1);
        side.Children.Add(itemsHost);
        // The Mac says "Sayd 1.0 (5), by Yves Kwameh" on one line; Windows' version is longer, so the name gets its own line
        // instead of being cut off. Lined up with the sidebar icons, like the Mac.
        var credit = Ui.Column(2, Ui.Text($"Sayd {SaydApi.AppVersion}", 11, "regular", Br("Muted")),
                                  Ui.Text("by Yves Kwameh", 11, "regular", Br("Muted")));
        credit.Margin = new Thickness(10, 0, 10, 0);
        Grid.SetRow(credit, 2);
        side.Children.Add(credit);
        root.Children.Add(side);
        var line = new Border { Background = Br("Line") };
        Grid.SetColumn(line, 1); root.Children.Add(line);
        Grid.SetColumn(scroll, 2); Ui.Attach(root, scroll);
        PaintSide(false);
        ShowPane(false);
    }

    private void PaintSide(bool animate)
    {
        sideItems.Children.Clear();
        int index = 0;
        for (int i = 0; i < Panes.Length; i++)
        {
            var p = Panes[i];
            bool on = p.Id == pane;
            if (on) index = i;
            var row = new Grid { Height = 34, Padding = new Thickness(10, 0, 10, 0), ColumnSpacing = 10, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition());
            row.Children.Add(Ui.Icon(p.Icon, 16, Br(on ? "AccentText" : "Muted")));
            var t = Ui.Text(p.Title, 13, on ? "semibold" : "medium", Br(on ? "Ink" : "Muted"));
            Grid.SetColumn(t, 1); row.Children.Add(t);
            var id = p.Id;
            var b = Ui.Plain(row, () => Go(id));
            b.HorizontalAlignment = HorizontalAlignment.Stretch;
            b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            sideItems.Children.Add(b);
        }
        // The highlight glides to the chosen section: snappy(0.25).
        ElementCompositionPreview.SetIsTranslationEnabled(sideIndicator, true);
        var to = new Vector3(0, index * 36, 0);
        if (animate) Motion.Spring(sideIndicator, "Translation", to, 0.25, 0.15);
        else Motion.VisualOf(sideIndicator).Properties.InsertVector3("Translation", to);
    }

    private void ShowPane(bool animate)
    {
        var info = Panes.First(p => p.Id == pane);
        var title = Ui.Text(info.Title, 34, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.8, 34);
        var head = Ui.Column(4, title, Ui.Text(info.Sub, 13, "regular", Br("Muted")));
        // Content rises in when you open a section; redraws after a change (a switch, a download's progress) stay still.
        bool rise = animate || !shown;
        shown = true;
        if (rise) Motion.SetRise(head, 0);
        var body = pane switch
        {
            "appearance" => Appearance(),
            "shortcuts" => Shortcuts(),
            "microphone" => Microphone(),
            "styles" => Styles(),
            "ai" => Ai(),
            "account" => new PlanAccountPane(overlay, reload),
            _ => General(),
        };
        if (rise) Motion.SetRise(body, 0.08);
        var page = new StackPanel { Spacing = 20, MaxWidth = 760, Padding = new Thickness(40, 28, 40, 28), Children = { head, body } };
        scroll.Content = Ui.Centered(page, 760 + 80); // the Mac caps the content at 760, then adds 40 each side
        if (animate) scroll.ChangeView(null, 0, null, true);
    }

    private static void Save() => Settings.Current.Save();

    // MARK: General

    private FrameworkElement General()
    {
        var s = Settings.Current;
        var col = Ui.Column(20);
        col.Children.Add(Group(this, null,
            Row(this, "hi-laptop", "Open at login", "Sayd is ready the moment you sign in to Windows", Switch(App.LaunchAtLogin, v => App.LaunchAtLogin = v)),
            Row(this, "hi-home", "Open this window when Sayd starts", "Off: Sayd starts quietly in the system tray", Switch(s.OpenWindowAtLaunch, v => { s.OpenWindowAtLaunch = v; Save(); })),
            Row(this, "hi-volume", "Start and stop sounds", "A soft click when Sayd starts and stops listening", Switch(s.PlaySounds, v => { s.PlaySounds = v; Save(); })),
            Row(this, "hi-wave", "Show the pill", "See when Sayd is listening. Problems still show.", Switch(s.ShowPill, v => { s.ShowPill = v; Save(); })),
            Row(this, "hi-copy", "Copy instead of paste", "Put the text on the clipboard only", Switch(s.CopyOnly, v => { s.CopyOnly = v; Save(); })),
            Row(this, "hi-bell", "Weekly recap", "A short card on Home every Monday", Switch(s.WeeklyRecap, v => { s.WeeklyRecap = v; Save(); }), divider: false)));

        FrameworkElement talking(string mode, string icon, string title, string sub) =>
            RadioRow(this, icon, title, sub, s.WhileTalking == mode, () => { s.WhileTalking = mode; Save(); ShowPane(false); });
        var speakers = Row(this, "hi-computer", "Only when using speakers", "Music in headphones barely reaches the mic, so Sayd leaves it playing",
                           Switch(s.SpeakersOnly, v => { s.SpeakersOnly = v; Save(); ShowPane(false); }), divider: s.SpeakersOnly);
        var rows = new List<UIElement>
        {
            talking("lower", "hi-sliders", "Lower other sounds", "Music and videos keep playing, too quietly for the mic to hear"),
            talking("mute", "hi-volume", "Mute other sounds", "Silence everything until you let go"),
            talking("pause", "hi-pause", "Pause what's playing", "Music and videos pause, then carry on when you finish"),
            talking("nothing", "hi-close", "Leave my sound alone", "Sayd doesn't touch your volume or music"),
            speakers,
        };
        if (s.SpeakersOnly) rows.Add(Row(this, "hi-info", "Right now", Ducker.OutputKind(), null, divider: false));
        col.Children.Add(Group(this, "While you talk", rows.ToArray()));

        int[] goals = { 500, 1500, 3000 };
        col.Children.Add(Group(this, null, Row(this, "hi-target", "Daily word goal", "Hit it to keep your streak",
            Segmented(goals.Select(g => g.ToString("N0")).ToList(), Array.IndexOf(goals, s.DailyGoal), i => { s.DailyGoal = goals[i]; Save(); }), divider: false)));

        bool mic = s.MicAllowed && !App.Shared.MicFailed;
        col.Children.Add(Group(this, "Status",
            Row(this, "hi-mic", "Microphone access", mic ? "Sayd can hear you" : "Sayd can't hear you yet",
                mic ? Tag(this, "Allowed") : Primary("Allow", () => { App.Shared.AllowMicrophone(); App.Shared.StopMicTest(); ShowPane(false); }), divider: false)));
        return col;
    }

    // MARK: Appearance

    private FrameworkElement Appearance()
    {
        var s = Settings.Current;
        var themes = new Grid { ColumnSpacing = 12, Padding = new Thickness(16) };
        (string id, string title, string icon)[] modes = { ("light", "Light", "hi-sun"), ("dark", "Dark", "hi-moon"), ("system", "Match Windows", "hi-computer") };
        for (int i = 0; i < 3; i++)
        {
            themes.ColumnDefinitions.Add(new ColumnDefinition());
            var (id, title, icon) = modes[i];
            bool on = s.Theme == id;
            var preview = new Grid { Height = 84, CornerRadius = new CornerRadius(10), BorderThickness = new Thickness(1), BorderBrush = Br("Line") };
            if (id != "dark") preview.ColumnDefinitions.Add(new ColumnDefinition());
            if (id != "light") preview.ColumnDefinitions.Add(new ColumnDefinition());
            int c = 0;
            if (id != "dark") { var w = MiniWindow(false); Grid.SetColumn(w, c++); preview.Children.Add(w); }
            if (id != "light") { var w = MiniWindow(true); Grid.SetColumn(w, c); preview.Children.Add(w); }
            var label = new Grid();
            label.Children.Add(Ui.Row(6, Ui.Icon(icon, 15, Br("Ink")), Ui.Text(title, 13, "semibold", Br("Ink"))));
            if (on) { var tick = Ui.Icon("hi-check", 15, Br("AccentText")); tick.HorizontalAlignment = HorizontalAlignment.Right; label.Children.Add(tick); }
            var card = Choice(this, Ui.Column(10, preview, label), on, () => { App.Shared.SetTheme(id); ShowPane(false); });
            Grid.SetColumn(card, i);
            themes.Children.Add(card);
        }

        var spots = new Grid { ColumnSpacing = 12, Padding = new Thickness(16) };
        (string id, string title)[] places = { ("bottom", "Bottom centre"), ("top", "Top centre"), ("cursor", "Near the cursor") };
        for (int i = 0; i < 3; i++)
        {
            spots.ColumnDefinitions.Add(new ColumnDefinition());
            var (id, title) = places[i];
            bool on = s.PillSpot == id;
            var screen = new Grid { Height = 84, CornerRadius = new CornerRadius(10), BorderThickness = new Thickness(1), BorderBrush = Br("Line"), Background = Br("Sunken") };
            var pillShape = new Border
            {
                Width = 44, Height = 12, CornerRadius = new CornerRadius(6), Background = Br("Ink"), HorizontalAlignment = HorizontalAlignment.Center,
                VerticalAlignment = id == "top" ? VerticalAlignment.Top : VerticalAlignment.Bottom,
                Margin = id switch { "top" => new Thickness(0, 10, 0, 0), "cursor" => new Thickness(52, 0, 0, 32), _ => new Thickness(0, 0, 0, 10) },
            };
            screen.Children.Add(pillShape);
            var label = new Grid();
            label.Children.Add(Ui.Text(title, 13, "semibold", Br("Ink")));
            if (on) { var tick = Ui.Icon("hi-check", 15, Br("AccentText")); tick.HorizontalAlignment = HorizontalAlignment.Right; label.Children.Add(tick); }
            var card = Choice(this, Ui.Column(10, screen, label), on, () => { s.PillSpot = id; Save(); ShowPane(false); });
            Grid.SetColumn(card, i);
            spots.Children.Add(card);
        }
        return Ui.Column(20, Group(this, "Theme", themes), Group(this, "Where the pill shows", spots));
    }

    private static FrameworkElement MiniWindow(bool dark)
    {
        var bg = Ui.Hex(dark ? 0x09100Cu : 0xF7FAF7u);
        var card = Ui.Hex(dark ? 0x16231Au : 0xFFFFFFu);
        var ink = dark ? 0xEEF6F0u : 0x0F1A14u;
        var accent = Ui.Hex(dark ? 0x4ADE80u : 0x14804Au);
        Brush inkA(double a) => new SolidColorBrush(Windows.UI.Color.FromArgb((byte)(255 * a), (byte)(ink >> 16), (byte)(ink >> 8), (byte)ink));
        var col = new StackPanel { Spacing = 6, Padding = new Thickness(10) };
        col.Children.Add(new Border { Width = 34, Height = 5, CornerRadius = new CornerRadius(2.5), Background = inkA(0.8), HorizontalAlignment = HorizontalAlignment.Left });
        col.Children.Add(new Border { Height = 26, CornerRadius = new CornerRadius(5), Background = card });
        col.Children.Add(Ui.Row(4, new Border { Width = 20, Height = 5, CornerRadius = new CornerRadius(2.5), Background = accent },
                                    new Border { Width = 28, Height = 5, CornerRadius = new CornerRadius(2.5), Background = inkA(0.3) }));
        return new Border { Background = bg, Child = col };
    }

    // MARK: Shortcuts

    private FrameworkElement Shortcuts()
    {
        var s = Settings.Current;
        var talk = App.Shared.TalkKeyShort;
        var picker = new KeyboardPicker(36) { HorizontalAlignment = HorizontalAlignment.Center };
        var pickerBox = new Border { Padding = new Thickness(16), Child = picker };
        return Ui.Column(20,
            Group(this, null,
                Row(this, "hi-mic", "Push to talk", "Hold to talk, let go to paste.", Key(this, talk)),
                pickerBox),
            Group(this, "Anywhere",
                Row(this, "hi-lock", "Hands-free", "Tap your talk key once, then talk without holding. Press it again or click Done to finish.", Keys(this, talk, "tap")),
                Row(this, "hi-pause", "Stop hands-free after quiet", "Finishes and pastes after 10 seconds of silence", Switch(s.HandsFreeAutoStop, v => { s.HandsFreeAutoStop = v; Save(); })),
                Row(this, "hi-close", "Cancel", "Esc in hands-free. While holding, press any other key.", Key(this, "Esc")),
                Row(this, "hi-copy", "Paste last dictation", "Pastes it again where your cursor is", Keys(this, "Ctrl", "Alt", "V")),
                Row(this, "hi-styles", "Switch writing style", "1 Instant, 2 Polish, 3 Structure, 4 Pidgin. Changes the app you're in if it has its own style.", Keys(this, "Ctrl", "Alt", "1 to 4"), divider: false)),
            Group(this, "In the Sayd window",
                Row(this, "hi-search", "Search everything you said", "In the Sayd window", Keys(this, "Ctrl", "K")),
                Row(this, "hi-settings", "Open Settings", "In the Sayd window", Keys(this, "Ctrl", ","), divider: false)));
    }

    // MARK: Microphone

    private FrameworkElement Microphone()
    {
        var s = Settings.Current;
        var mics = Recorder.Microphones();
        var rows = new List<UIElement>
        {
            RadioRow(this, "hi-sparkles", "Automatic", "The one Windows uses by default. Fastest and most reliable.", s.MicrophoneId.Length == 0,
                     () => { s.MicrophoneId = ""; Save(); ShowPane(false); }, divider: mics.Count > 0),
        };
        for (int i = 0; i < mics.Count; i++)
        {
            var m = mics[i];
            bool bluetooth = m.Name.Contains("Bluetooth", StringComparison.OrdinalIgnoreCase) || m.Name.Contains("Hands-Free", StringComparison.OrdinalIgnoreCase);
            rows.Add(RadioRow(this, "hi-mic", m.Name, bluetooth ? "Bluetooth mics can add a short delay." : "Connected", s.MicrophoneId == m.Id,
                              () => { s.MicrophoneId = m.Id; Save(); ShowPane(false); }, divider: i < mics.Count - 1));
        }
        var now = Ui.Row(6, Ui.Icon("hi-check", 14, Br("AccentText")), Ui.Text($"Using {Recorder.DeviceName} now", 12, "regular", Br("Muted")));
        now.Margin = new Thickness(4, 0, 0, 0);
        return Ui.Column(20, Group(this, null, rows.ToArray()), now);
    }

    // MARK: Writing styles

    private string editing = "polish";

    private FrameworkElement Styles()
    {
        var s = Settings.Current;
        var col = Ui.Column(20);
        var modes = Writer.Modes;
        var defaultBody = Ui.Column(10,
            new Segments(modes.Select(m => ((string?)Writer.Icon(m), Writer.ShortTitle(m), Writer.ShortTitle(m))).ToList(), Array.IndexOf(modes, s.WritingMode),
                         i => { s.WritingMode = modes[i]; Save(); ShowPane(false); }) { HorizontalAlignment = HorizontalAlignment.Left },
            Ui.Text(Writer.Summary(s.WritingMode), 12, "regular", Br("Muted"), wrap: true));
        if (!Account.IsPro && s.WritingMode != "instant") defaultBody.Children.Add(ProNote(s.WritingMode));
        else if (Writer.UsesAI(s.WritingMode) && !s.CloudEnabled && !PrivateWriter.IsReady)
            defaultBody.Children.Add(Ui.Text($"Private writes with Instant until the writing model is on this PC. Download it ({PrivateWriter.DownloadSize}) in AI and privacy, or choose Fast there.", 12, "regular", Br("WarnText"), wrap: true));
        defaultBody.Padding = new Thickness(16);
        col.Children.Add(Group(this, "Default style", defaultBody));

        // Per app: apps with their own style first, then the apps you dictate into most.
        var programs = s.AppStyles.Keys.OrderBy(k => k).ToList();
        foreach (var e in Store.History)
        {
            if (programs.Count >= 8) break;
            if (e.Program != null && !programs.Contains(e.Program)) programs.Add(e.Program);
        }
        var appRows = new List<UIElement>();
        foreach (var program in programs)
        {
            var entry = Store.History.FirstOrDefault(h => h.Program == program);
            string? exe = entry?.ExePath ?? FrontApp.FindExe(program);
            string name = entry?.AppName ?? FrontApp.NameFor(program, exe);
            s.AppStyles.TryGetValue(program, out var custom);
            var options = new List<Option> { new("default", $"Default ({Writer.ShortTitle(s.WritingMode)})", "Follows your default style", "hi-sparkles") };
            options.AddRange(modes.Select(m => new Option(m, Writer.Title(m), Account.Allows(m) ? Writer.Summary(m) : "Pro. " + Writer.Summary(m), Writer.Icon(m))));
            var drop = Dropdown(this, custom != null ? Writer.ShortTitle(custom) : "Default", Writer.Icon(custom ?? s.WritingMode), options, custom ?? "default", id =>
            {
                if (id == "default") s.AppStyles.Remove(program); else s.AppStyles[program] = id;
                Save(); ShowPane(false);
            });
            var grid = new Grid { ColumnSpacing = 12, Padding = new Thickness(16, 10, 16, 10) };
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            grid.ColumnDefinitions.Add(new ColumnDefinition());
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            grid.Children.Add(Ui.AppIcon(exe, 28, this));
            var sub = custom == null ? "Uses your default style" : Account.Allows(custom) ? Writer.Summary(custom) : $"{Writer.ShortTitle(custom)} is part of Pro. Uses Instant on Free.";
            var texts = Ui.Column(2, Ui.Text(name, 13, "semibold", Br("Ink")), Ui.Text(sub, 12, "regular", Br("Muted")));
            texts.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(texts, 1); grid.Children.Add(texts);
            Grid.SetColumn(drop, 2); grid.Children.Add(drop);
            appRows.Add(Ui.Column(0, grid, new Border { Height = 1, Background = Br("Line"), Margin = new Thickness(16, 0, 0, 0) }));
        }
        var add = Ui.Plain(new Border
        {
            Padding = new Thickness(16, 12, 16, 12), Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent),
            Child = Ui.Row(10, Ui.Tile("hi-plus", 16, 28, 8, Br("Sunken"), Br("AccentText")), Ui.Text("Add an app", 13, "semibold", Br("AccentText"))),
        }, AddApp);
        add.HorizontalAlignment = HorizontalAlignment.Stretch;
        add.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        appRows.Add(add);
        col.Children.Add(Group(this, "Per app", appRows.ToArray()));

        col.Children.Add(Group(this, "Learns how you write", LearnStyleRows()));

        if (!Account.IsPro)
        {
            var note = Ui.Row(8, new ProBadge(), Ui.Text("Your own style settings below (tone, length, lists, sign-off) apply with Pro.", 12, "regular", Br("Muted")));
            note.Margin = new Thickness(4, 0, 0, -8);
            col.Children.Add(note);
        }
        col.Children.Add(StyleEditor());
        return col;
    }

    /// Sayd learns from your History on this PC how you write in each app (Pro). Shows what it has learned so far.
    private UIElement[] LearnStyleRows()
    {
        var s = Settings.Current;
        if (!Account.IsPro)
        {
            var badge = Ui.Plain(new ProBadge(), () => App.Shared.OpenPage("Settings", "account"));
            return new UIElement[] { Row(this, "hi-sparkles", "Learn how I write",
                "Sayd learns from your dictations on this PC how you write in each app, like short messages in Slack or greetings in email. Part of Pro.", badge, divider: false) };
        }
        var learn = new SaydSwitch { IsOn = s.LearnStyle, VerticalAlignment = VerticalAlignment.Center };
        learn.Toggled += on =>
        {
            s.LearnStyle = on; Save();
            if (on) StyleLearner.Learn(force: true);
            ShowPane(false);
        };
        string sub = s.LearnStyle
            ? StyleLearner.Summary(p => Store.History.FirstOrDefault(h => h.Program == p)?.AppName ?? FrontApp.NameFor(p, null))
            : "Off. Polish and Structure write the same way in every app.";
        var rows = new List<UIElement> { Row(this, "hi-sparkles", "Learn how I write", sub, learn, divider: s.LearnStyle) };
        if (s.LearnStyle)
        {
            var forget = new Button { Style = Ui.Style("SoftButton"), Content = "Forget" };
            forget.Click += (_, _) =>
            {
                StyleLearner.Reset();
                StyleLearner.Learn(force: true);
                App.Shared.Flash("Sayd will learn again from your History");
                ShowPane(false);
            };
            rows.Add(Row(this, null, "Forget what Sayd learned", "Starts again from your next dictations. Your History stays.", forget, divider: false));
        }
        return rows.ToArray();
    }

    private FrameworkElement ProNote(string mode)
    {
        var grid = new Grid { ColumnSpacing = 8 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(new ProBadge { VerticalAlignment = VerticalAlignment.Center });
        var t = Ui.Text(HomePage.TasteText(mode), 12, "regular", Br("Muted"), wrap: true);
        Grid.SetColumn(t, 1); grid.Children.Add(t);
        var see = Secondary("See Pro", () => Go("account"));
        Grid.SetColumn(see, 2); grid.Children.Add(see);
        return grid;
    }

    /// Add an app: the apps open now and the ones you've dictated into.
    private void AddApp()
    {
        var s = Settings.Current;
        var found = new Dictionary<string, (string Name, string? Exe)>();
        foreach (var p in System.Diagnostics.Process.GetProcesses())
        {
            try
            {
                if (p.MainWindowHandle == IntPtr.Zero || p.Id == Environment.ProcessId) continue;
                var program = p.ProcessName.ToLowerInvariant() + ".exe";
                if (found.ContainsKey(program) || s.AppStyles.ContainsKey(program)) continue;
                string? path = null;
                try { path = p.MainModule?.FileName; } catch { }
                string name = p.MainWindowTitle.Length > 0 && path != null ? (System.Diagnostics.FileVersionInfo.GetVersionInfo(path).FileDescription ?? p.ProcessName) : p.ProcessName;
                if (string.IsNullOrWhiteSpace(name)) name = p.ProcessName;
                found[program] = (name, path);
            }
            catch { }
            finally { p.Dispose(); }
        }
        var list = new StackPanel { Spacing = 2 };
        Grid? dim = null;
        foreach (var (program, (name, exe)) in found.OrderBy(kv => kv.Value.Name))
        {
            var row = Ui.Row(12, Ui.AppIcon(exe, 28, this), Ui.Text(name, 13, "semibold", Br("Ink")));
            row.Padding = new Thickness(10, 7, 10, 7);
            var b = Ui.Plain(Widgets.HoverRow(row, this, 10), () =>
            {
                s.AppStyles[program] = s.WritingMode;
                Save();
                if (dim != null) overlay.Children.Remove(dim);
                ShowPane(false);
            });
            b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            list.Children.Add(b);
        }
        var title = Ui.Text("Add an app", 24, "serif", Br("Ink"));
        var card = new Border
        {
            Width = 420, MaxHeight = 520, Padding = new Thickness(20), CornerRadius = new CornerRadius(20), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = new Grid
            {
                RowSpacing = 12,
                RowDefinitions = { new RowDefinition { Height = GridLength.Auto }, new RowDefinition { Height = GridLength.Auto }, new RowDefinition() },
                Children = { title },
            },
        };
        var sub = Ui.Text("Pick an app that's open now. It starts with your default style.", 12, "regular", Br("Muted"), wrap: true);
        Grid.SetRow(sub, 1);
        var sv = new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        Grid.SetRow(sv, 2);
        ((Grid)card.Child).Children.Add(sub);
        ((Grid)card.Child).Children.Add(sv);
        dim = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(97, 0, 0, 0)) };
        dim.Children.Add(card);
        dim.Tapped += (_, e) => { if (ReferenceEquals(e.OriginalSource, dim)) overlay.Children.Remove(dim); };
        dim.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Escape) overlay.Children.Remove(dim); };
        overlay.Children.Add(dim);
    }

    /// Tune each style, and try it on a real sentence (StyleEditor).
    private FrameworkElement StyleEditor()
    {
        var col = Ui.Column(20);
        var modes = Writer.Modes;
        var pickBody = Ui.Column(10,
            new Segments(modes.Select(m => ((string?)Writer.Icon(m), Writer.ShortTitle(m), Writer.ShortTitle(m))).ToList(), Array.IndexOf(modes, editing),
                         i => { editing = modes[i]; ShowPane(false); }) { HorizontalAlignment = HorizontalAlignment.Left },
            Ui.Text(editing == "instant" ? "Instant doesn't use AI. It cleans up on your PC in a split second."
                                         : $"These settings change how {Writer.Title(editing)} writes, in every app that uses it.", 12, "regular", Br("Muted"), wrap: true));
        pickBody.Padding = new Thickness(16);
        col.Children.Add(Group(this, "Tune each style", pickBody));

        if (editing == "instant")
        {
            var c = Settings.Current.Cleanup;
            col.Children.Add(Group(this, "Instant cleanup",
                Row(this, null, "Remove filler words", "The fillers you say while thinking", Switch(c.RemoveFillers, v => { c.RemoveFillers = v; Save(); })),
                Row(this, null, "Remove repeated words", "\"the the\" becomes \"the\"", Switch(c.RemoveRepeats, v => { c.RemoveRepeats = v; Save(); })),
                Row(this, null, "Spoken punctuation", "Say \"comma\", \"full stop\" or \"new line\"", Switch(c.SpokenPunctuation, v => { c.SpokenPunctuation = v; Save(); })),
                Row(this, null, "\"Scratch that\"", "Deletes the last sentence you said", Switch(c.ScratchThat, v => { c.ScratchThat = v; Save(); }), divider: false)));
            return col;
        }

        var tuning = StyleTuning.Load(editing).Copy();
        void keep() => tuning.Save(editing);
        var signOff = new TextBox { Style = Ui.Style("SaydField"), Text = tuning.SignOff, PlaceholderText = "Best, Yves", Width = 200 };
        Motion.SetField(signOff, true);
        signOff.TextChanged += (_, _) => { tuning.SignOff = signOff.Text; keep(); };
        var extra = new TextBox
        {
            Style = Ui.Style("SaydArea"), Text = tuning.Extra, PlaceholderText = "Write the way you would brief a colleague",
        };
        Motion.SetField(extra, true);
        extra.TextChanged += (_, _) => { tuning.Extra = extra.Text; keep(); };
        var reset = Secondary($"Reset {Writer.ShortTitle(editing)}", () =>
        {
            StyleTuning.Standard(editing).Save(editing);
            App.Shared.Flash($"{Writer.Title(editing)} is back to its defaults");
            ShowPane(false);
        });
        reset.IsEnabled = !tuning.Equals(StyleTuning.Standard(editing));
        reset.HorizontalAlignment = HorizontalAlignment.Right;
        var own = Ui.Column(8,
            Ui.Row(12, Ui.Tile("hi-brush", 16, 32, 9, Br("Sunken"), Br("Ink")),
                   Ui.Column(2, Ui.Text("Your own instructions", 13, "semibold", Br("Ink")),
                             Ui.Text("Anything else, in your words. For example: use British spelling, never say \"just\".", 12, "regular", Br("Muted"), wrap: true))),
            extra,
            reset);
        own.Padding = new Thickness(16);
        col.Children.Add(Group(this, $"{Writer.Title(editing)} settings",
            Row(this, "hi-text", "Tone", "How it sounds", Segmented(StyleTuning.Tones, tuning.Tone, i => { tuning.Tone = i; keep(); })),
            Row(this, "hi-sliders", "Length", "Keep it as you said it, or trim it", Segmented(StyleTuning.Lengths, tuning.Length, i => { tuning.Length = i; keep(); })),
            Row(this, "hi-note", "Make lists when I list things", "Three or more items become a list", Switch(tuning.Lists, v => { tuning.Lists = v; keep(); })),
            Row(this, "hi-star", "Allow emoji", "At most one, where it fits", Switch(tuning.Emoji, v => { tuning.Emoji = v; keep(); })),
            Row(this, "hi-mail", "Sign-off", "Added at the end of every dictation in this style", signOff),
            own));

        // Try it
        var sample = new TextBox
        {
            Style = Ui.Style("SaydArea"), MinHeight = 64,
            Text = "Um, hi Ada thanks for sending this over, I had a look and like it works for me, can we move the call to Wednesday, no, Thursday at 3",
        };
        Motion.SetField(sample, true);
        var result = new StackPanel { Spacing = 6 };
        var tryButton = new Button { Style = Ui.Style("PrimaryButton"), Content = Ui.Row(7, Ui.Icon("hi-sparkles", 15, Br("OnAccent")), Ui.Text("Try it", 13, "semibold", Br("OnAccent"))) };
        Motion.SetLift(tryButton, true);
        tryButton.Click += async (_, _) =>
        {
            tryButton.IsEnabled = false;
            tryButton.Content = Ui.Text("Writing…", 13, "semibold", Br("OnAccent"));
            result.Children.Clear();
            try
            {
                var text = await Writer.Rewrite(TextCleaner.Clean(sample.Text), editing, tuning, onDevice: !Settings.Current.CloudEnabled && PrivateWriter.IsReady);
                var box = new Border { Padding = new Thickness(14), CornerRadius = new CornerRadius(12), Background = Ui.Alpha("AccentSoft", this, 0.5),
                                       Child = new TextBlock { Text = text, FontFamily = Ui.Font("Geist"), FontSize = 15, LineHeight = 22, TextWrapping = TextWrapping.Wrap, Foreground = Br("Ink"), IsTextSelectionEnabled = true } };
                result.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = $"{Writer.Title(editing).ToUpperInvariant()} WRITES" });
                result.Children.Add(box);
            }
            catch
            {
                result.Children.Add(Ui.Text("That didn't work. Check the internet and that you're signed in, then try again.", 12, "regular", Br("WarnText"), wrap: true));
            }
            tryButton.IsEnabled = true;
            tryButton.Content = Ui.Row(7, Ui.Icon("hi-sparkles", 15, Br("OnAccent")), Ui.Text("Try it", 13, "semibold", Br("OnAccent")));
        };
        var tryBody = Ui.Column(12,
            Ui.Text($"Type or paste something the way you'd say it, then see what {Writer.Title(editing)} writes with your settings.", 12, "regular", Br("Muted"), wrap: true),
            sample,
            tryButton, result);
        tryBody.Padding = new Thickness(16);
        col.Children.Add(Group(this, "Try it", tryBody));
        return col;
    }

    // MARK: AI and privacy

    private FrameworkElement Ai()
    {
        var s = Settings.Current;
        var col = Ui.Column(20);
        string[] speech = { "cloud", "private" };
        string speechSub = s.Speech == "private"
            ? (PrivateSpeech.IsReady ? "Whisper on this PC. Private and works offline, a little slower." : "Whisper on this PC. Download it below first; until then Sayd uses the cloud.")
            : "Whisper large-v3-turbo in the cloud. Best with accents, names and fast speech.";
        col.Children.Add(Group(this, "Turning speech into words",
            Row(this, "hi-mic", "Speech engine", speechSub, Segmented(new[] { "Cloud", "This PC" }, Array.IndexOf(speech, s.Speech), i => { s.Speech = speech[i]; Save(); ShowPane(false); }), divider: false)));

        var label = new TextBlock { Style = Ui.Style("SectionLabel"), Text = "POLISHING YOUR WORDS", Margin = new Thickness(4, 0, 0, -12) };
        col.Children.Add(label);
        var cards = new Grid { ColumnSpacing = 12 };
        cards.ColumnDefinitions.Add(new ColumnDefinition()); cards.ColumnDefinitions.Add(new ColumnDefinition());
        var fast = EngineCard(true);
        var priv = EngineCard(false);
        Grid.SetColumn(priv, 1);
        cards.Children.Add(fast); cards.Children.Add(priv);
        col.Children.Add(cards);

        // On this PC: the private speech model.
        var status = PrivateSpeech.Status;
        UIElement action = status switch
        {
            PrivateSpeech.State.Ready => Secondary("Remove", () => { PrivateSpeech.Remove(); ShowPane(false); }),
            PrivateSpeech.State.Downloading => Secondary("Cancel", PrivateSpeech.CancelDownload),
            _ => Primary("Download", () => _ = PrivateSpeech.Download()),
        };
        var modelRows = new List<UIElement> { Row(this, "hi-download", "Private speech model", PrivateSpeech.StatusLine, action, divider: status == PrivateSpeech.State.Downloading) };
        if (status == PrivateSpeech.State.Downloading)
        {
            var bar = Widgets.Bar(PrivateSpeech.Progress, this, height: 6);
            bar.Margin = new Thickness(16, 0, 16, 14);
            modelRows.Add(bar);
        }
        // On this PC: the private writing model (Polish, Structure and Pidgin to English without the cloud).
        var writing = PrivateWriter.Status;
        UIElement writeAction = writing switch
        {
            PrivateWriter.State.Ready => Secondary("Remove", () => { PrivateWriter.Remove(); ShowPane(false); }),
            PrivateWriter.State.Downloading => Secondary("Cancel", PrivateWriter.CancelDownload),
            _ => Primary("Download", () => _ = PrivateWriter.Download()),
        };
        // The speech row now always has a line under it, because the writing row follows.
        modelRows[0] = Row(this, "hi-download", "Private speech model", PrivateSpeech.StatusLine, action, divider: true);
        modelRows.Add(Row(this, "hi-sparkles", "Private writing model", PrivateWriter.StatusLine, writeAction, divider: writing == PrivateWriter.State.Downloading));
        if (writing == PrivateWriter.State.Downloading)
        {
            var wbar = Widgets.Bar(PrivateWriter.Progress, this, height: 6);
            wbar.Margin = new Thickness(16, 0, 16, 14);
            modelRows.Add(wbar);
        }
        col.Children.Add(Group(this, "On this PC", modelRows.ToArray()));

        int[] keep = { 0, 30, 365, -1 };
        int count = Store.History.Count;
        var clear = Secondary("Clear", () => Widgets.Confirm(overlay, "Clear all history?",
            $"This deletes all {count} dictations and their recordings from this PC. Your streak and progress start again. This can't be undone.", "Clear history",
            () => { Store.History.Clear(); Store.SaveHistory(); FailedStore.Clear(); Recordings.DeleteAll(); ShowPane(false); }));
        clear.IsEnabled = count > 0;
        int[] recKeep = { 0, 7, 30, -1 };
        var deleteRecordings = Secondary("Delete", () => Widgets.Confirm(overlay, "Delete your recordings?",
            "The recordings kept with your dictations are deleted from this PC. What Sayd wrote stays in History. This can't be undone.", "Delete recordings",
            () => { Recordings.DeleteAll(); App.Shared.Flash("Recordings deleted"); ShowPane(false); }));
        col.Children.Add(Group(this, "History",
            Row(this, "hi-history", "Keep history for", "Stored only on this PC",
                Segmented(new[] { "Off", "30 days", "1 year", "Always" }, Array.IndexOf(keep, s.HistoryKeepDays), i => SetKeep(keep[i]))),
            // Recordings (3 Dec 2026): kept with each dictation on this PC, to play and save from History.
            Row(this, "hi-mic", "Keep recordings for", "Play or save them from History. Only on this PC.",
                Segmented(new[] { "Off", "7 days", "30 days", "Always" }, Array.IndexOf(recKeep, s.RecordingKeepDays),
                    i => { s.RecordingKeepDays = recKeep[i]; Save(); Recordings.Prune(); ShowPane(false); })),
            Row(this, "hi-trash", "Delete recordings", $"Recordings use {Recordings.Size(Recordings.BytesUsed)} on this PC. Ones that didn't go through stay.", deleteRecordings),
            Row(this, "hi-trash", "Clear history", $"{count} dictations on this PC", clear, divider: false)));
        col.Children.Add(Group(this, "Helping Sayd get better",
            Row(this, "hi-alert", "Share anonymous crash reports", "If Sayd crashes, where in Sayd's code it happened is sent to us. Nothing about you, your PC or your words.",
                Switch(s.ShareCrashReports, v => { s.ShareCrashReports = v; Save(); CrashReports.Update(); }), divider: false)));

        var privacy = new Grid { ColumnSpacing = 8, Margin = new Thickness(4, 0, 0, 0) };
        privacy.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        privacy.ColumnDefinitions.Add(new ColumnDefinition());
        privacy.Children.Add(Ui.Icon("hi-lock", 14, Br("Muted")));
        var pt = Ui.Text("Your history and dictionary never leave this PC. With Fast on, only the text of each dictation is sent to the cloud model to be polished.", 12, "regular", Br("Muted"), wrap: true);
        Grid.SetColumn(pt, 1); privacy.Children.Add(pt);
        col.Children.Add(privacy);
        return col;
    }

    private void SetKeep(int days)
    {
        int removed = days < 0 ? 0 : Store.History.Count(e => e.Date < DateTime.Now.AddDays(-days));
        void apply() { Settings.Current.HistoryKeepDays = days; Save(); App.PruneHistory(); ShowPane(false); }
        if (removed == 0) { apply(); return; }
        Widgets.Confirm(overlay, "Delete older dictations?",
            $"Keeping {(days == 0 ? "no history" : $"{days} days")} deletes {removed} {(removed == 1 ? "dictation" : "dictations")} from this PC. This can't be undone.",
            $"Delete {removed}", apply, icon: "hi-history");
    }

    private FrameworkElement EngineCard(bool cloud)
    {
        var s = Settings.Current;
        bool on = s.CloudEnabled == cloud;
        string status = cloud ? (SaydApi.Token != null ? "Fastest models, about a second" : "Not connected on this PC yet")
                              : (PrivateWriter.IsReady ? "On this PC, a few seconds" : "Download the writing model below");
        var top = new Grid();
        top.Children.Add(new Border
        {
            Width = 36, Height = 36, CornerRadius = new CornerRadius(10), HorizontalAlignment = HorizontalAlignment.Left,
            Background = Br(on ? "AccentSoft" : "Sunken"), Child = Ui.Icon(cloud ? "hi-cloud" : "hi-laptop", 18, Br(on ? "AccentText" : "Ink")),
        });
        if (on) { var tick = Ui.Icon("hi-check", 16, Br("AccentText")); tick.HorizontalAlignment = HorizontalAlignment.Right; top.Children.Add(tick); }
        var body = Ui.Column(12, top,
            Ui.Column(2, Ui.Text(cloud ? "Fast" : "Private", 15, "semibold", Br("Ink")), Ui.Text(cloud ? "Polished in the cloud" : "Polished on this PC", 12, "regular", Br("Muted"))),
            Ui.Row(6, Ui.Icon(cloud ? "hi-flash" : "hi-lock", 13, Br("Muted")), Ui.Text(status, 12, "medium", Br("Muted"))));
        body.Padding = new Thickness(6);
        return Choice(this, body, on, () => { s.CloudEnabled = cloud; Save(); ShowPane(false); });
    }
}
