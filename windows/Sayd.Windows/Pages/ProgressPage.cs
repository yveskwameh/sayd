using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// Progress: the weekly recap and speaking coach up front, then level, words a day and badges (ProgressScreen.swift).
internal sealed class ProgressPage : UserControl
{
    private readonly ScrollViewer scroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollMode = ScrollMode.Disabled };
    private int weeksAgo;
    private bool risen;

    public ProgressPage()
    {
        Content = scroll;
        Loaded += (_, _) => { Build(); Store.Changed += Rebuild; };
        Unloaded += (_, _) => Store.Changed -= Rebuild;
        Ui.RebuildOnTheme(this, Build);
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private void Rebuild() => DispatcherQueue.TryEnqueue(Build);

    private void Build()
    {
        var stats = Stats.Now;
        var week = stats.Summary(weeksAgo);
        var lastWeek = stats.Summary(weeksAgo + 1);
        bool firstWeek = Store.History.Count < 3;
        bool rise = !risen;
        risen = true;

        var page = new StackPanel { Spacing = 14, Padding = new Thickness(28, 22, 28, 22) };
        var top = new Grid { ColumnSpacing = 14 };
        top.ColumnDefinitions.Add(new ColumnDefinition());
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(340) });
        var hero = firstWeek ? FirstWeek() : Recap(stats, week);
        Motion.SetHoverLift(hero, true);
        if (rise) Motion.SetRise(hero, 0);
        top.Children.Add(hero);
        var level = Level(stats);
        if (rise) Motion.SetRise(level, 0.07);
        Grid.SetColumn(level, 1);
        top.Children.Add(level);
        page.Children.Add(top);

        // Your week in brief (Pro), for the week shown in the recap, so past weeks can be summed up too.
        if (!firstWeek)
        {
            var days = stats.Week(weeksAgo);
            var brief = new WeekBriefCard(stats.Entries(days), days[0], weeksAgo == 0, weeksAgo);
            if (rise) Motion.SetRise(brief, 0.1);
            page.Children.Add(brief);
        }

        var middle = new Grid { ColumnSpacing = 14 };
        middle.ColumnDefinitions.Add(new ColumnDefinition());
        middle.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(340) });
        var coach = Coach(stats, week, lastWeek);
        if (rise) Motion.SetRise(coach, 0.12);
        middle.Children.Add(coach);
        var words = WordsADay(week);
        if (rise) Motion.SetRise(words, 0.17);
        Grid.SetColumn(words, 1);
        middle.Children.Add(words);
        page.Children.Add(middle);

        var badges = Badges(stats);
        if (rise) Motion.SetRise(badges, 0.22);
        page.Children.Add(badges);
        scroll.Content = page;
    }

    // MARK: Recap

    private FrameworkElement Recap(Stats stats, Stats.WeekSummary week)
    {
        var days = stats.Week(weeksAgo);
        var white = Ui.White();
        string range = $"{days[0]:MMM d} to {days[^1]:MMM d}";
        var back = HeroButton(true, () => { weeksAgo++; Build(); });
        var next = HeroButton(false, () => { weeksAgo = Math.Max(0, weeksAgo - 1); Build(); });
        next.Opacity = weeksAgo == 0 ? 0.4 : 1;
        next.IsEnabled = weeksAgo > 0;
        var rangeText = Ui.Text(range, 13, "semibold", white);
        rangeText.Margin = new Thickness(8, 0, 8, 0);
        var navRow = Ui.Row(4, back, rangeText, next);
        // Share your week (1ecdd9e on the Mac): only the numbers, never what you said.
        int sharing = weeksAgo;
        var shareButton = Ui.Plain(new Border
        {
            Height = 30, Padding = new Thickness(12, 0, 12, 0), CornerRadius = new CornerRadius(15), Background = Ui.White(0.14),
            Child = Ui.Row(6, Ui.Icon("hi-download", 14, white), Ui.Text("Share your week", 12, "semibold", white)),
        }, () => App.Shared.Share(SharePlace.Week, sharing), "Only your numbers are shared, never what you said");
        shareButton.HorizontalAlignment = HorizontalAlignment.Right;
        var nav = new Grid();
        nav.Children.Add(navRow);
        nav.Children.Add(shareButton);

        var lead = Ui.Text(weeksAgo == 0 ? "This week, by talking instead of typing" : "That week, by talking instead of typing", 13, "regular", white);
        lead.Opacity = 0.8;
        var big = Ui.Text($"You saved {Stats.Duration(week.SavedMinutes)}", 50, "serif", white);
        big.CharacterSpacing = Ui.Tracking(-1.5, 50);

        var heroStats = new Grid { ColumnSpacing = 10 };
        (string, string, string)[] items =
        {
            ("hi-wave", week.Words.ToString("N0"), "words spoken"),
            ("hi-speed", $"{week.Pace} wpm", week.Pace > 0 ? $"about {Math.Max(1, week.Pace / 40)}x your typing" : "talking speed"),
            ("hi-fire", $"{stats.Streak} days", "streak"),
            ("hi-sparkles", week.Apps.ToString(), "apps used"),
        };
        for (int i = 0; i < items.Length; i++)
        {
            heroStats.ColumnDefinitions.Add(new ColumnDefinition());
            var (icon, value, label) = items[i];
            var l = Ui.Text(label, 11, "regular", white);
            l.Opacity = 0.8;
            var box = new Border
            {
                Padding = new Thickness(12, 10, 12, 10), CornerRadius = new CornerRadius(12), Background = Ui.White(0.12),
                Child = Ui.Column(3, Ui.Row(6, Ui.Icon(icon, 15, white), Ui.Text(value, 19, "semibold", white)), l),
            };
            Grid.SetColumn(box, i);
            heroStats.Children.Add(box);
        }
        return new Border
        {
            Padding = new Thickness(24), CornerRadius = new CornerRadius(20), Background = Br("Hero"),
            Child = Ui.Column(16, nav, Ui.Column(4, lead, big), heroStats),
        };
    }

    private Button HeroButton(bool flipped, Action run)
    {
        var icon = Ui.Icon("hi-arrow", 15, Ui.White());
        if (flipped) icon.RenderTransform = new RotateTransform { Angle = 180, CenterX = 7.5, CenterY = 7.5 };
        return Ui.Plain(new Border { Width = 28, Height = 28, CornerRadius = new CornerRadius(8), Background = Ui.White(0.12), Child = icon }, run);
    }

    private FrameworkElement FirstWeek()
    {
        var white = Ui.White();
        var title = Ui.Text("Your first recap is on Monday", 40, "serif", white, wrap: true);
        title.CharacterSpacing = Ui.Tracking(-1, 40);
        var text = Ui.Text("Talk on three days this week to unlock your speaking coach.", 13, "regular", white, wrap: true);
        text.Opacity = 0.8;
        var tile = new Border { Width = 44, Height = 44, CornerRadius = new CornerRadius(12), Background = Ui.White(0.12), Child = Ui.Icon("hi-calendar", 22, white), HorizontalAlignment = HorizontalAlignment.Left };
        return new Border { Padding = new Thickness(24), MinHeight = 220, CornerRadius = new CornerRadius(20), Background = Br("Hero"), Child = Ui.Column(14, tile, title, text) };
    }

    // MARK: Level

    private FrameworkElement Level(Stats stats)
    {
        var ring = new Grid { Width = 120, Height = 120, HorizontalAlignment = HorizontalAlignment.Center };
        ring.Children.Add(new Ring(120, stats.LevelProgress, "Gold", 9));
        var number = Ui.Text(stats.Level.ToString(), 32, "serif", Br("Ink"));
        number.HorizontalAlignment = HorizontalAlignment.Center;
        var inner = Ui.Column(0, Ui.Icon("hi-crown", 24, Br("Gold")), number);
        inner.VerticalAlignment = VerticalAlignment.Center;
        ring.Children.Add(inner);
        var title = Ui.Text(stats.LevelTitle, 15, "semibold", Br("Ink"));
        title.HorizontalAlignment = HorizontalAlignment.Center;
        var next = Ui.Text($"{stats.XpToNext:N0} XP to Level {stats.Level + 1}", 12, "regular", Br("Muted"));
        next.HorizontalAlignment = HorizontalAlignment.Center;
        var card = Widgets.Card(Ui.Column(12, ring, title, next), padding: 20);
        card.VerticalAlignment = VerticalAlignment.Stretch;
        return card;
    }

    // MARK: Speaking coach

    private FrameworkElement Coach(Stats stats, Stats.WeekSummary week, Stats.WeekSummary last)
    {
        var fillers = stats.TopFillers(weeksAgo);
        var head = new Grid();
        head.Children.Add(Ui.Row(8, Ui.Tile("hi-speed", 16, 28, 8, Br("AccentSoft"), Br("AccentText")), Ui.Text("Speaking coach", 14, "semibold", Br("Ink"))));
        var cmp = Ui.Text("Compared with the week before", 12, "regular", Br("Muted"));
        cmp.HorizontalAlignment = HorizontalAlignment.Right;
        head.Children.Add(cmp);

        var metrics = new Grid { ColumnSpacing = 10 };
        for (int i = 0; i < 3; i++) metrics.ColumnDefinitions.Add(new ColumnDefinition());
        var pace = week.Pace;
        var m1 = Metric("Fillers a minute", week.FillersPerMinute.ToString("0.0"), last.FillersPerMinute > 0 ? $"was {last.FillersPerMinute:0.0}" : "",
                        (0, 0.3), Math.Min(week.FillersPerMinute / 10, 1), Change(week.FillersPerMinute, last.FillersPerMinute, true));
        var m2 = Metric("Pace", pace.ToString(), "words a minute", (0.4, 0.7), Math.Min(pace / 250.0, 1),
                        pace >= 130 && pace <= 170 ? ("In the clear zone", "hi-check", true) : (pace > 170 ? "A little fast" : "Take your time", "hi-info", false));
        var m3 = Metric("Slips fixed", week.Removed.ToString(), "this week", (0, 0.3), Math.Min(week.Removed / 300.0, 1), Change(week.Removed, last.Removed, true));
        Grid.SetColumn(m2, 1); Grid.SetColumn(m3, 2);
        metrics.Children.Add(m1); metrics.Children.Add(m2); metrics.Children.Add(m3);

        var tip = new Grid { ColumnSpacing = 12 };
        tip.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        tip.ColumnDefinitions.Add(new ColumnDefinition());
        tip.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        tip.Children.Add(Ui.Icon("hi-idea", 18, Br("Gold")));
        var tipText = Ui.Text(fillers.Count > 0 ? $"You say \"{fillers[0].Word}\" the most. Try a short pause instead. Sayd removes it either way."
                                                : "Barely any fillers this week. Keep it up.", 13, "regular", Br("Ink"), wrap: true);
        Grid.SetColumn(tipText, 1); tip.Children.Add(tipText);
        var chips = Ui.Row(6);
        foreach (var (word, count) in fillers)
            chips.Children.Add(new Border
            {
                Padding = new Thickness(8, 4, 8, 4), CornerRadius = new CornerRadius(11), BorderThickness = new Thickness(1),
                Background = Br("Surface"), BorderBrush = Br("Line"), Child = Ui.Text($"{word} {count}", 12, "semibold", Br("Ink")),
            });
        Grid.SetColumn(chips, 2); tip.Children.Add(chips);
        var tipBox = Widgets.Box(tip, this, "Sunken", 14, new Thickness(14, 12, 14, 12));

        return Widgets.Card(Ui.Column(14, head, metrics, tipBox));
    }

    private static (string, string, bool) Change(double now, double before, bool lowerIsBetter)
    {
        if (before <= 0) return ("New this week", "hi-star", true);
        int pct = (int)(Math.Abs(now - before) / before * 100);
        bool better = lowerIsBetter ? now <= before : now >= before;
        return ($"{pct}% {(now <= before ? "fewer" : "more")}", now <= before ? "hi-down" : "hi-up", better);
    }

    private FrameworkElement Metric(string label, string value, string unit, (double lo, double hi) zone, double position, (string text, string icon, bool good) delta)
    {
        var valueRow = Ui.Row(6, Ui.Text(value, 32, "serif", Br("Ink")), Ui.Text(unit, 12, "regular", Br("Muted")));
        ((FrameworkElement)valueRow.Children[1]).VerticalAlignment = VerticalAlignment.Bottom;
        ((FrameworkElement)valueRow.Children[1]).Margin = new Thickness(0, 0, 0, 7);

        var track = new Grid { Height = 12 };
        var bg = new Border { Height = 6, CornerRadius = new CornerRadius(3), Background = Br("Sunken") };
        var zoneBar = new Border { Height = 6, CornerRadius = new CornerRadius(3), Background = Br("AccentSoft"), HorizontalAlignment = HorizontalAlignment.Left };
        var dot = new Ellipse { Width = 12, Height = 12, Fill = Br("Accent"), Stroke = Br("Surface"), StrokeThickness = 2, HorizontalAlignment = HorizontalAlignment.Left };
        track.Children.Add(bg); track.Children.Add(zoneBar); track.Children.Add(dot);
        track.SizeChanged += (_, e) =>
        {
            double w = e.NewSize.Width;
            zoneBar.Width = w * (zone.hi - zone.lo);
            zoneBar.Margin = new Thickness(w * zone.lo, 0, 0, 0);
            dot.Margin = new Thickness(Math.Clamp(w * position - 6, -6, w - 6), 0, 0, 0);
        };
        var color = Br(delta.good ? "AccentText" : "WarnText");
        var deltaRow = Ui.Row(5, Ui.Icon(delta.icon, 14, color), Ui.Text(delta.text, 12, "semibold", color));
        return Widgets.Box(Ui.Column(8, Ui.Text(label, 12, "regular", Br("Muted")), valueRow, track, deltaRow), this, "Bg", 14, new Thickness(14), line: true);
    }

    // MARK: Words a day

    private FrameworkElement WordsADay(Stats.WeekSummary week)
    {
        int goal = Settings.Current.DailyGoal;
        // A little room above the tallest bar or the goal, so the goal line always sits inside the chart (030bbb8 on the Mac).
        double top = Math.Max(Math.Max(week.Daily.DefaultIfEmpty(0).Max(), goal), 1) * 1.08;
        var head = new Grid();
        head.Children.Add(Widgets.Label("hi-chart", "Words a day", this, size: 14));
        var g = Ui.Text($"Goal {goal:N0}", 12, "regular", Br("Muted"));
        g.HorizontalAlignment = HorizontalAlignment.Right;
        head.Children.Add(g);

        const double height = 190, labels = 22, chart = height - labels;
        var area = new Grid { Height = height };
        var bars = new Grid { ColumnSpacing = 8 };
        string[] names = { "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun" };
        for (int i = 0; i < week.Daily.Count; i++)
        {
            bars.ColumnDefinitions.Add(new ColumnDefinition());
            int words = week.Daily[i];
            var bar = new Border
            {
                CornerRadius = new CornerRadius(6), VerticalAlignment = VerticalAlignment.Bottom,
                Height = Math.Max(3, chart * words / top), Margin = new Thickness(0, 0, 0, labels),
                Background = Br(words >= goal ? "Accent" : words > 0 ? "AccentSoft" : "Sunken"),
            };
            ToolTipService.SetToolTip(bar, $"{words:N0} words");
            var day = Ui.Text(names[i], 11, "regular", Br("Muted"));
            day.HorizontalAlignment = HorizontalAlignment.Center; day.VerticalAlignment = VerticalAlignment.Bottom; day.Height = 16;
            var cell = new Grid();
            cell.Children.Add(bar); cell.Children.Add(day);
            Grid.SetColumn(cell, i);
            bars.Children.Add(cell);
        }
        var goalLine = new Border { Height = 2, Background = Br("Line"), VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(0, 0, 0, labels + Math.Min(chart * goal / top, chart - 2)) };
        area.Children.Add(goalLine);
        area.Children.Add(bars);
        return Widgets.Card(Ui.Column(12, head, area));
    }

    // MARK: Badges

    private FrameworkElement Badges(Stats stats)
    {
        var row = Ui.Row(10);
        var label = Ui.Text("Badges", 12, "semibold", Br("Muted"));
        label.Width = 60;
        row.Children.Add(label);
        foreach (var badge in stats.Badges)
        {
            var circle = new Border
            {
                Width = 26, Height = 26, CornerRadius = new CornerRadius(13), Background = Br(badge.Earned ? "AccentSoft" : "Sunken"),
                Child = Ui.Icon(badge.Icon, 15, Br(badge.Earned ? "AccentText" : "Muted")),
            };
            var pill = new Border
            {
                Padding = new Thickness(7, 7, 12, 7), CornerRadius = new CornerRadius(20), BorderThickness = new Thickness(1), BorderBrush = Br("Line"),
                Background = badge.Earned ? Br("Surface") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
                Opacity = badge.Earned ? 1 : 0.55,
                Child = Ui.Row(8, circle, Ui.Text(badge.Title, 12, "semibold", Br("Ink"))),
            };
            row.Children.Add(pill);
        }
        return new ScrollViewer { HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, HorizontalScrollMode = ScrollMode.Auto, VerticalScrollMode = ScrollMode.Disabled, Content = row };
    }
}
