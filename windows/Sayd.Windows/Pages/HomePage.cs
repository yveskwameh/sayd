using System;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// Home: the talk button is your daily goal ring. Recent dictations below, streak or weekly recap on the right (HomeScreen.swift).
internal sealed class HomePage : UserControl
{
    private readonly Action<string> go;
    private readonly ScrollViewer scroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollMode = ScrollMode.Disabled, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
    private Border? micCircle;
    private Ellipse? pulse;
    private bool wasListening;
    /// Things rise in when Home first shows; later redraws (a new dictation) stay still.
    private bool risen;

    public HomePage(Action<string> go)
    {
        this.go = go;
        Content = scroll;
        Loaded += (_, _) => { Build(); Store.Changed += Rebuild; App.Shared.Changed += OnApp; Updates.Changed += OnUpdates; Account.Changed += OnTaste; };
        Unloaded += (_, _) => { Store.Changed -= Rebuild; App.Shared.Changed -= OnApp; Updates.Changed -= OnUpdates; Account.Changed -= OnTaste; };
        Ui.RebuildOnTheme(this, Build);
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private void Rebuild() => DispatcherQueue.TryEnqueue(Build);

    private string updateKey = "";
    private void OnUpdates() { if (UpdateCard.Key != updateKey) Rebuild(); }

    private void OnApp()
    {
        bool listening = App.Shared.CurrentPhase == App.Phase.Listening;
        if (listening == wasListening) return;
        wasListening = listening;
        PaintMic(listening);
    }

    private void Build()
    {
        var stats = Stats.Now;
        var empty = Store.History.Count == 0;
        bool rise = !risen;
        risen = true;
        var page = new StackPanel { Spacing = 28, MaxWidth = 1200, Padding = new Thickness(56, 36, 56, 28) };

        // An update waiting to be installed comes first.
        updateKey = UpdateCard.Key;
        if (UpdateCard.Visible)
        {
            var card = UpdateCard.Make(this);
            if (rise) Motion.SetRise(card, 0);
            page.Children.Add(card);
        }

        var hero = Hero(stats, empty);
        if (rise) Motion.SetRise(hero, 0);
        page.Children.Add(hero);

        var lower = new Grid { ColumnSpacing = 12 };
        lower.ColumnDefinitions.Add(new ColumnDefinition());
        lower.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(360) });
        var recent = Recent(empty);
        if (rise) Motion.SetRise(recent, 0.08);
        lower.Children.Add(recent);
        var side = new StackPanel { Spacing = 12 };
        var first = ShowRecap(stats) ? Recap(stats) : StreakCard(stats);
        if (rise) Motion.SetRise(first, 0.14);
        var week = WeekCard(stats);
        if (rise) Motion.SetRise(week, 0.2);
        side.Children.Add(first);
        side.Children.Add(week);
        Grid.SetColumn(side, 1);
        lower.Children.Add(side);
        page.Children.Add(lower);
        scroll.Content = Ui.Centered(page, 1200 + 112); // the Mac caps the content at 1200, then adds 56 each side
    }

    // MARK: Talk button, title and styles

    private FrameworkElement Hero(Stats stats, bool empty)
    {
        var ring = new Grid { Width = 168, Height = 168, HorizontalAlignment = HorizontalAlignment.Center };
        if (empty)
            ring.Children.Add(new Ellipse
            {
                Stroke = Br("Sunken"), StrokeThickness = 8, StrokeDashArray = new DoubleCollection { 0.25, 1.5 },
                StrokeDashCap = PenLineCap.Round, Margin = new Thickness(4),
            });
        else ring.Children.Add(new Ring(168, stats.GoalProgress));
        ring.Children.Add(MicHero());
        ToolTipService.SetToolTip(ring, $"Hold {App.Shared.TalkKeyShort} in any app to talk");

        var title = new TextBlock
        {
            FontFamily = Ui.Font("GeistSerif"), FontSize = 40, CharacterSpacing = Ui.Tracking(-1, 40), Foreground = Br("Ink"),
            HorizontalAlignment = HorizontalAlignment.Center,
        };
        if (empty) title.Text = "Day one. Say anything.";
        else
        {
            title.Inlines.Add(new Run { Text = "Hold " });
            title.Inlines.Add(new Run { Text = App.Shared.TalkKeyShort, Foreground = Br("AccentText") });
            title.Inlines.Add(new Run { Text = " and talk" });
        }
        int goal = Settings.Current.DailyGoal, today = stats.WordsToday;
        var sub = Ui.Text(empty ? $"Hold {App.Shared.TalkKeyShort} in any app, talk, let go."
            : today >= goal ? $"Goal hit. {today:N0} words today" : $"{today:N0} of {goal:N0} words today", 13, "regular", Br("Muted"));
        sub.HorizontalAlignment = HorizontalAlignment.Center;

        string[] modes = { "instant", "polish", "structure", "pidgin" };
        var styles = new Segments(modes.Select(m => ((string?)Writer.Icon(m), Writer.ShortTitle(m), Writer.ShortTitle(m))).ToList(),
            Array.IndexOf(modes, Settings.Current.WritingMode), i => { Settings.Current.WritingMode = modes[i]; Settings.Current.Save(); PaintTaste(); })
        { HorizontalAlignment = HorizontalAlignment.Center };

        tasteNote = new Grid { HorizontalAlignment = HorizontalAlignment.Center };
        PaintTaste();
        return Ui.Column(16, ring, Ui.Column(6, title, sub), Ui.Column(10, styles, tasteNote));
    }

    /// Free: the weekly taste of Pro, counted down under the styles (ProStyleNote on the Mac, compact).
    private Grid tasteNote = new();
    private void OnTaste() => DispatcherQueue.TryEnqueue(PaintTaste);

    private void PaintTaste()
    {
        tasteNote.Children.Clear();
        var mode = Settings.Current.WritingMode;
        if (Account.IsPro || mode == "instant") return;
        var see = Ui.Plain(Ui.Text("See Pro", 12, "semibold", Br("AccentText")), () => App.Shared.OpenPage("Settings", "account"), "See what Pro adds");
        tasteNote.Children.Add(Ui.Row(8, new ProBadge { VerticalAlignment = VerticalAlignment.Center }, Ui.Text(TasteText(mode), 12, "regular", Br("Muted")), see));
    }

    /// How many Pro words are left this week, or what happens until Monday.
    internal static string TasteText(string mode)
    {
        int left = Account.TasteLeft;
        string after = mode == "pidgin" ? "plain Pidgin to English" : "Instant";
        if (left > 0) return $"{left:N0} of {Account.WeeklyProTaste:N0} Pro words left this week, then {after} until Monday.";
        return mode == "pidgin" ? "Pro words used for this week. Pidgin is a plain translation until Monday."
                                : $"{Writer.ShortTitle(mode)} is part of Pro. Your Pro words for this week are used, so Sayd writes with Instant until Monday.";
    }

    /// The big talk button. Lifts a little on hover and pulses red while Sayd listens.
    private FrameworkElement MicHero()
    {
        var grid = new Grid { Width = 124, Height = 124, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        pulse = new Ellipse { Width = 124, Height = 124, StrokeThickness = 3, Opacity = 0 };
        var shadowHost = new Border { CornerRadius = new CornerRadius(62) };
        micCircle = new Border { Width = 124, Height = 124, CornerRadius = new CornerRadius(62), Child = Ui.Icon("hi-mic", 40, Br("Bg")) };
        grid.Children.Add(pulse);
        grid.Children.Add(shadowHost);
        grid.Children.Add(micCircle);
        Shadow? shadow = null;
        grid.Loaded += (_, _) => { shadow = new Shadow(shadowHost, 62, blur: 15, offsetY: 10); shadow.To(0.18f, 0.01, 0); };
        grid.PointerEntered += (_, _) =>
        {
            Motion.VisualOf(micCircle).CenterPoint = new Vector3(62, 62, 0);
            Motion.Spring(micCircle, "Scale", new Vector3(1.04f, 1.04f, 1), 0.35, 0.3);
            shadow?.To(0.26f, 0.35, 0.3);
        };
        grid.PointerExited += (_, _) => { Motion.Spring(micCircle, "Scale", Vector3.One, 0.35, 0.3); shadow?.To(0.18f, 0.35, 0.3); };
        wasListening = App.Shared.CurrentPhase == App.Phase.Listening;
        PaintMic(wasListening);
        return grid;
    }

    private void PaintMic(bool listening)
    {
        if (micCircle == null || pulse == null) return;
        micCircle.Background = Br(listening ? "Record" : "Ink");
        pulse.Stroke = Ui.Alpha("Record", this, 0.55);
        var v = Motion.VisualOf(pulse);
        if (!listening || Motion.ReducedMotion) { v.StopAnimation("Scale"); v.StopAnimation("Opacity"); v.Opacity = 0; return; }
        v.CenterPoint = new Vector3(62, 62, 0);
        var c = v.Compositor;
        var ease = c.CreateCubicBezierEasingFunction(new Vector2(0, 0), new Vector2(0.58f, 1));
        var scale = c.CreateVector3KeyFrameAnimation();
        scale.InsertKeyFrame(0, Vector3.One); scale.InsertKeyFrame(1, new Vector3(1.3f, 1.3f, 1), ease);
        scale.Duration = TimeSpan.FromSeconds(1.2); scale.IterationBehavior = AnimationIterationBehavior.Forever;
        var fade = c.CreateScalarKeyFrameAnimation();
        fade.InsertKeyFrame(0, 1); fade.InsertKeyFrame(1, 0, ease);
        fade.Duration = TimeSpan.FromSeconds(1.2); fade.IterationBehavior = AnimationIterationBehavior.Forever;
        pulse.Opacity = 1;
        v.StartAnimation("Scale", scale);
        v.StartAnimation("Opacity", fade);
    }

    // MARK: Recent

    private FrameworkElement Recent(bool empty)
    {
        var list = new StackPanel { Spacing = 4 };
        var header = new Grid { Padding = new Thickness(12, 8, 12, 4) };
        header.Children.Add(Widgets.Label("hi-history", "Recent", this));
        if (!empty)
        {
            var all = Widgets.Link("See all", () => go("History"), this);
            all.HorizontalAlignment = HorizontalAlignment.Right;
            header.Children.Add(all);
        }
        list.Children.Add(header);

        if (empty) list.Children.Add(FirstTries());
        else foreach (var entry in Store.History.Take(7)) list.Children.Add(Row(entry));

        return new Border
        {
            Padding = new Thickness(8, 8, 8, 14), CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), Child = list, VerticalAlignment = VerticalAlignment.Stretch,
        };
    }

    private FrameworkElement Row(HistoryEntry entry)
    {
        var grid = new Grid { ColumnSpacing = 12, Padding = new Thickness(12, 7, 12, 7) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(64) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(Ui.AppIcon(entry.ExePath, 28, this));
        var text = Ui.Text(entry.Cleaned.Replace("\n", " "), 13, "regular", Br("Ink"));
        Grid.SetColumn(text, 1); grid.Children.Add(text);
        if (entry.Mode is string mode)
        {
            var icon = Ui.Icon(Writer.Icon(mode), 15, Br("AccentText"));
            ToolTipService.SetToolTip(icon, Writer.Title(mode));
            Grid.SetColumn(icon, 2); grid.Children.Add(icon);
        }
        var time = Ui.Text(entry.Date.ToString("t"), 12, "regular", Br("Muted"));
        time.HorizontalAlignment = HorizontalAlignment.Right;
        Grid.SetColumn(time, 3); grid.Children.Add(time);
        var copy = Widgets.CopyIcon(() => entry.Cleaned, this);
        Grid.SetColumn(copy, 4); grid.Children.Add(copy);
        var row = Widgets.HoverRow(grid, this, 10);
        // The row opens that dictation in History. The copy button keeps its own click.
        row.Tapped += (_, e) =>
        {
            for (var el = e.OriginalSource as DependencyObject; el != null && el != row; el = VisualTreeHelper.GetParent(el))
                if (el is ButtonBase) return;
            HistoryPage.OpenAt = entry.Id;
            go("History");
        };
        ToolTipService.SetToolTip(row, "Open in History");
        Cursor.SetHand(row);
        return row;
    }

    private FrameworkElement FirstTries()
    {
        var cards = new Grid { ColumnSpacing = 10 };
        for (int i = 0; i < 3; i++) cards.ColumnDefinitions.Add(new ColumnDefinition());
        (string, string, string)[] tries =
        {
            ("hi-mail", "An email", "Say it the way you would explain it out loud."),
            ("hi-ai", "An AI prompt", "Talk through what you want from Claude or ChatGPT."),
            ("hi-note", "A note", "Get an idea out before it is gone."),
        };
        for (int i = 0; i < 3; i++)
        {
            var (icon, title, text) = tries[i];
            var body = Ui.Column(8, Ui.Tile(icon, 16, 30, 8, Br("AccentSoft"), Br("AccentText")), Ui.Text(title, 13, "semibold", Br("Ink")),
                                 Ui.Text(text, 12, "regular", Br("Muted"), wrap: true));
            ((FrameworkElement)body.Children[0]).HorizontalAlignment = HorizontalAlignment.Left;
            var card = Widgets.Box(body, this, "Bg", 12, new Thickness(14), line: true);
            Grid.SetColumn(card, i);
            cards.Children.Add(card);
        }
        var col = Ui.Column(10, Ui.Text("Your dictations land here. Try one of these first:", 13, "regular", Br("Muted"), wrap: true), cards);
        col.Padding = new Thickness(12, 0, 12, 0);
        return col;
    }

    // MARK: Streak

    private FrameworkElement StreakCard(Stats stats)
    {
        int streak = stats.Streak, best = stats.BestStreak;
        var head = new Grid();
        head.Children.Add(Widgets.Label("hi-fire", streak > 0 ? $"{streak}-day streak" : "Start your streak", this, iconColor: "Fire"));
        if (best > 0) { var b = Ui.Text($"Best {best}", 12, "regular", Br("Muted")); b.HorizontalAlignment = HorizontalAlignment.Right; head.Children.Add(b); }

        var days = new Grid { ColumnSpacing = 6 };
        var week = stats.Week();
        string[] letters = { "M", "T", "W", "T", "F", "S", "S" };
        for (int i = 0; i < 7; i++)
        {
            days.ColumnDefinitions.Add(new ColumnDefinition());
            var day = week[i];
            int words = stats.WordsOn(day);
            bool isToday = day.Date == DateTime.Today, future = day.Date > DateTime.Today;
            var square = new Border { Width = 30, Height = 30, CornerRadius = new CornerRadius(8), Background = Br(words > 0 ? "Accent" : "Sunken") };
            if (words > 0) square.Child = Ui.Icon("hi-check", 15, Br("OnAccent"));
            else if (isToday) square.Child = Ui.Icon("hi-fire", 15, Br("Fire"));
            else if (future) square.Child = Ui.Icon("hi-lock", 13, Br("Muted"));
            var letter = Ui.Text(letters[i], 11, isToday ? "bold" : "regular", Br(isToday ? "Ink" : "Muted"));
            letter.HorizontalAlignment = HorizontalAlignment.Center;
            var col = Ui.Column(5, square, letter);
            col.HorizontalAlignment = HorizontalAlignment.Center;
            Grid.SetColumn(col, i);
            days.Children.Add(col);
        }

        var goalRow = new Grid { ColumnSpacing = 10 };
        goalRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        goalRow.ColumnDefinitions.Add(new ColumnDefinition());
        goalRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        goalRow.Children.Add(Ui.Tile("hi-trophy", 18, 36, 10, Br("AccentSoft"), Br("AccentText")));
        var mid = Ui.Column(5, Ui.Text("Hit your daily goal", 12, "semibold", Br("Ink")), Widgets.Bar(stats.GoalProgress, this));
        mid.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(mid, 1); goalRow.Children.Add(mid);
        var pct = Ui.Text($"{(int)(stats.GoalProgress * 100)}%", 12, "regular", Br("Muted"));
        Grid.SetColumn(pct, 2); goalRow.Children.Add(pct);

        return Widgets.Card(Ui.Column(14, head, days, Ui.Hairline(this), goalRow));
    }

    // MARK: This week

    private FrameworkElement WeekCard(Stats stats)
    {
        var week = stats.Summary();
        var head = new Grid();
        head.Children.Add(Widgets.Label("hi-chart", "This week", this));
        var link = Widgets.Link("Progress", () => go("Progress"), this);
        link.HorizontalAlignment = HorizontalAlignment.Right;
        head.Children.Add(link);

        var minis = new Grid { ColumnSpacing = 8 };
        (string, string)[] values = { (week.Words.ToString("N0"), "words"), (Stats.Duration(week.SavedMinutes), "saved"), (week.Pace > 0 ? week.Pace.ToString() : "–", "words a minute") };
        for (int i = 0; i < 3; i++)
        {
            minis.ColumnDefinitions.Add(new ColumnDefinition());
            var box = Widgets.Box(Ui.Column(2, Ui.Text(values[i].Item1, 16, "semibold", Br("Ink")), Ui.Text(values[i].Item2, 11, "regular", Br("Muted"))),
                                  this, "Sunken", 10, new Thickness(10, 8, 10, 8));
            Grid.SetColumn(box, i);
            minis.Children.Add(box);
        }
        var col = Ui.Column(14, head, minis);
        var apps = stats.TopApps(4, DateTime.Now.AddDays(-7));
        if (apps.Count > 0)
        {
            var row = Ui.Row(12);
            foreach (var (name, exe, count) in apps)
            {
                var item = Ui.Row(6, Ui.AppIcon(exe, 22, this), Ui.Text(count.ToString(), 12, "semibold", Br("Ink")));
                ToolTipService.SetToolTip(item, name);
                row.Children.Add(item);
            }
            col.Children.Add(Ui.Column(8, Ui.Text("Where you talk most", 11, "regular", Br("Muted")), row));
        }
        return Widgets.Card(col);
    }

    // MARK: Monday recap

    private static string WeekKey(Stats stats) => stats.Week()[0].ToString("yyyy-MM-dd");

    private static bool ShowRecap(Stats stats) =>
        Settings.Current.WeeklyRecap && DateTime.Today.DayOfWeek == DayOfWeek.Monday
        && Settings.Current.RecapHiddenWeek != WeekKey(stats) && stats.Summary(1).Words > 0;

    private FrameworkElement Recap(Stats stats)
    {
        var last = stats.Summary(1);
        int maxDay = Math.Max(last.Daily.DefaultIfEmpty(1).Max(), 1);
        var white = Ui.White();
        var pill = new Pill { Icon = "hi-calendar", Text = "Your week" };
        pill.IconBrush = white; pill.TextBrush = white; pill.Fill = Ui.White(0.12);
        var head = new Grid();
        head.Children.Add(pill);
        var hide = Ui.Plain(Ui.Icon("hi-close", 15, Ui.White(0.7)), () => { Settings.Current.RecapHiddenWeek = WeekKey(stats); Settings.Current.Save(); Build(); }, "Hide until next Monday");
        hide.HorizontalAlignment = HorizontalAlignment.Right;
        head.Children.Add(hide);
        var title = Ui.Text($"You saved {Stats.Duration(last.SavedMinutes)}", 30, "serif", white);
        title.CharacterSpacing = Ui.Tracking(-0.6, 30);
        var words = Ui.Text($"{last.Words:N0} words last week", 12, "regular", white);
        words.Opacity = 0.8;
        var bars = new Grid { Height = 60, ColumnSpacing = 5 };
        for (int i = 0; i < last.Daily.Count; i++)
        {
            bars.ColumnDefinitions.Add(new ColumnDefinition());
            int w = last.Daily[i];
            var bar = new Border
            {
                CornerRadius = new CornerRadius(4), VerticalAlignment = VerticalAlignment.Bottom,
                Height = Math.Max(4, 60.0 * w / maxDay), Background = w >= Settings.Current.DailyGoal ? Ui.Hex(0x4ADE80) : Ui.White(0.25),
            };
            Grid.SetColumn(bar, i);
            bars.Children.Add(bar);
        }
        var see = new Button
        {
            Style = Ui.Style("PrimaryButton"), HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = Ui.Hex(0x4ADE80), Foreground = Ui.Hex(0x08130C),
            Content = Ui.Row(6, Ui.Text("See your week", 13, "semibold", Ui.Hex(0x08130C)), Ui.Icon("hi-arrow", 14, Ui.Hex(0x08130C))),
        };
        Motion.SetLift(see, true);
        see.Click += (_, _) => go("Progress");
        return new Border
        {
            Padding = new Thickness(18), CornerRadius = new CornerRadius(16), Background = Br("Hero"),
            Child = Ui.Column(12, head, Ui.Column(4, title, words), bars, see),
        };
    }
}
