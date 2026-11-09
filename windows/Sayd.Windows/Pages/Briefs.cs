using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// Progress, under the recap: "Your week in brief" (WeekSummaryCard in Summaries.swift). Pro.
internal sealed class WeekBriefCard : UserControl
{
    private readonly List<HistoryEntry> entries;
    private readonly DateTime monday;
    private readonly bool thisWeek;
    private readonly int weeksAgo;
    private WeekSummary? summary;
    private bool working;
    private string? error;
    private readonly StackPanel column = new() { Spacing = 14 };

    public WeekBriefCard(List<HistoryEntry> entries, DateTime monday, bool thisWeek, int weeksAgo)
    {
        this.entries = entries; this.monday = monday; this.thisWeek = thisWeek; this.weeksAgo = weeksAgo;
        summary = Summaries.Week(monday);
        Content = Widgets.Card(column, padding: 20);
        Loaded += (_, _) => Paint();
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private bool Enough => entries.Count >= 3;

    private Button Secondary(string icon, string text, Action run, string? tip = null)
    {
        var b = new Button { Style = Ui.Style("SecondaryButton"), Content = Ui.Row(6, Ui.Icon(icon, 14, Br("Ink")), Ui.Text(text, 13, "semibold", Br("Ink"))) };
        Motion.SetLift(b, true);
        b.Click += (_, _) => run();
        if (tip != null) ToolTipService.SetToolTip(b, tip);
        return b;
    }

    private void Paint()
    {
        column.Children.Clear();
        bool pro = Account.IsPro;

        var head = new Grid { ColumnSpacing = 10 };
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition());
        head.Children.Add(Ui.Tile("hi-note", 16, 28, 8, Br("AccentSoft"), Br("AccentText")));
        var title = Ui.Text(thisWeek ? "Your week in brief" : "That week in brief", 14, "semibold", Br("Ink"));
        Grid.SetColumn(title, 1); head.Children.Add(title);
        var badge = new ProBadge { VerticalAlignment = VerticalAlignment.Center };
        Grid.SetColumn(badge, 2); head.Children.Add(badge);
        if (pro && summary is WeekSummary s && !working)
        {
            var actions = Ui.Row(8);
            actions.HorizontalAlignment = HorizontalAlignment.Right;
            if (entries.Count > s.Dictations) actions.Children.Add(Ui.Text($"{entries.Count - s.Dictations} new since", 12, "regular", Br("Muted")));
            actions.Children.Add(Secondary("hi-copy", "Copy", () => Copy(s)));
            actions.Children.Add(Secondary("hi-download", "Share", () => App.Shared.Share(SharePlace.Brief, weeksAgo), "Share it as an image. Your to-dos stay off unless you add them"));
            actions.Children.Add(Secondary("hi-refresh", "Refresh", Make, "Write it again with your latest dictations"));
            Grid.SetColumn(actions, 3); head.Children.Add(actions);
        }
        column.Children.Add(head);

        if (!pro) column.Children.Add(Line("Pro reads your week and sums it up: what it was about, the main topics, and the things you said you'd do.",
                                           Secondary("hi-sparkles", "See Pro", () => App.Shared.OpenPage("Settings", "account"))));
        else if (working) column.Children.Add(Ui.Row(10, new Spinner { Color = Br("AccentText") }, Ui.Text($"Reading {entries.Count} dictations", 13, "regular", Br("Muted"))));
        else if (summary is WeekSummary done) column.Children.Add(Result(done));
        else if (error != null)
        {
            var again = Secondary("hi-refresh", "Try again", Make);
            column.Children.Add(Line(error, again, "hi-info"));
        }
        else if (!Enough) column.Children.Add(Ui.Text(thisWeek ? "Dictate a few more times this week, then Sayd can sum it up." : "Not enough dictations that week to sum up.", 13, "regular", Br("Muted"), wrap: true));
        else
        {
            var start = new Button
            {
                Style = Ui.Style("PrimaryButton"),
                Content = Ui.Row(6, Ui.Icon("hi-sparkles", 14, Br("OnAccent")), Ui.Text(thisWeek ? "Sum up my week" : "Sum up that week", 13, "semibold", Br("OnAccent"))),
                IsEnabled = Summaries.Available,
            };
            Motion.SetLift(start, true);
            start.Click += (_, _) => Make();
            column.Children.Add(Line($"{entries.Count} dictations {(thisWeek ? "so far this week" : "that week")}. Sayd reads them and writes a short summary with your to-dos.", start));
        }
    }

    /// A sentence on the left and a button on the right.
    private FrameworkElement Line(string text, FrameworkElement button, string? icon = null)
    {
        var g = new Grid { ColumnSpacing = 14 };
        g.ColumnDefinitions.Add(new ColumnDefinition());
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var t = Ui.Text(text, 13, "regular", Br("Muted"), wrap: true);
        g.Children.Add(icon == null ? t : (UIElement)Ui.Row(10, Ui.Icon(icon, 15, Br("WarnText")), t));
        button.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(button, 1); g.Children.Add(button);
        return g;
    }

    private FrameworkElement Result(WeekSummary s)
    {
        var col = new StackPanel { Spacing = 14 };
        var text = Ui.Text(s.Summary, 15, "regular", Br("Ink"), wrap: true);
        text.LineHeight = 23; text.IsTextSelectionEnabled = true;
        col.Children.Add(text);
        if (s.Topics.Count > 0)
        {
            var chips = Ui.Row(6);
            foreach (var t in s.Topics)
                chips.Children.Add(new Border { Height = 26, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(13), Background = Br("Sunken"), Child = Ui.Text(t, 12, "semibold", Br("Ink")) });
            col.Children.Add(chips);
        }
        if (s.Todos.Count > 0)
        {
            var list = new StackPanel { Spacing = 2 };
            list.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = "YOU SAID YOU'D", Margin = new Thickness(0, 0, 0, 4) });
            for (int i = 0; i < s.Todos.Count; i++) list.Children.Add(Todo(s, i));
            col.Children.Add(list);
        }
        col.Children.Add(Ui.Text(s.MadeInCloud ? "Written by Sayd's cloud. Only the text was sent, and nothing was kept." : "Written on this PC. Nothing left your PC.", 11.5, "regular", Br("Muted"), wrap: true));
        return col;
    }

    private FrameworkElement Todo(WeekSummary s, int index)
    {
        bool done = s.Done.Contains(index);
        var box = new Border
        {
            Width = 18, Height = 18, CornerRadius = new CornerRadius(6), BorderThickness = new Thickness(1.5), VerticalAlignment = VerticalAlignment.Top,
            Margin = new Thickness(0, 1, 0, 0), BorderBrush = Br(done ? "Accent" : "Line"), Background = done ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
            Child = done ? Ui.Icon("hi-check", 11, Br("OnAccent")) : null,
        };
        var text = Ui.Text(s.Todos[index], 13, "regular", Br(done ? "Muted" : "Ink"), wrap: true);
        if (done) text.TextDecorations = Windows.UI.Text.TextDecorations.Strikethrough;
        var row = new Grid { ColumnSpacing = 10, Padding = new Thickness(0, 5, 0, 5), Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
        row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        row.ColumnDefinitions.Add(new ColumnDefinition());
        row.Children.Add(box);
        Grid.SetColumn(text, 1); row.Children.Add(text);
        var b = Ui.Plain(row, () =>
        {
            if (!s.Done.Remove(index)) s.Done.Add(index);
            Summaries.SaveWeek(monday, s);
            Paint();
        });
        b.HorizontalAlignment = HorizontalAlignment.Stretch;
        b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }

    private async void Make()
    {
        if (working) return;
        working = true; error = null;
        Paint();
        try
        {
            var made = await Summaries.MakeWeek(entries);
            if (summary != null && summary.Todos.SequenceEqual(made.Todos)) made.Done = summary.Done;
            Summaries.SaveWeek(monday, made);
            summary = made;
        }
        catch (Exception e)
        {
            App.Log(e);
            error = Summaries.Available ? "Couldn't write the summary this time." : "Summaries need Fast on, or the writing model on this PC. Set one up in AI and privacy.";
        }
        working = false;
        Paint();
    }

    private static void Copy(WeekSummary s)
    {
        var text = s.Summary;
        if (s.Topics.Count > 0) text += "\n\nTopics: " + string.Join(", ", s.Topics);
        if (s.Todos.Count > 0) text += "\n\nTo do:\n" + string.Join("\n", s.Todos.Select(t => "- " + t));
        App.Shared.Copy(text);
        App.Shared.Flash("Summary copied");
    }
}

/// History, under a long dictation: "Summarize" (NoteSummaryView in Summaries.swift). Pro.
internal sealed class NoteSummaryView : UserControl
{
    private readonly HistoryEntry entry;
    private List<string>? bullets;
    private bool working, failed;

    public NoteSummaryView(HistoryEntry entry)
    {
        this.entry = entry;
        bullets = Summaries.NoteFor(entry.Id);
        Loaded += (_, _) => Paint();
    }

    private Brush Br(string k) => Ui.Br(k, this);

    private void Paint()
    {
        if (bullets != null)
        {
            var col = new StackPanel { Spacing = 8 };
            col.Children.Add(Ui.Row(6, Ui.Icon("hi-sparkles", 13, Br("AccentText")), Ui.Text("In short", 12, "semibold", Br("AccentText"))));
            foreach (var line in bullets)
            {
                var g = new Grid { ColumnSpacing = 8 };
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                g.ColumnDefinitions.Add(new ColumnDefinition());
                g.Children.Add(new Microsoft.UI.Xaml.Shapes.Ellipse { Width = 5, Height = 5, Fill = Br("Accent"), VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 7, 0, 0) });
                var t = Ui.Text(line, 13, "regular", Br("Ink"), wrap: true);
                t.IsTextSelectionEnabled = true;
                Grid.SetColumn(t, 1); g.Children.Add(t);
                col.Children.Add(g);
            }
            Content = new Border { Padding = new Thickness(14), CornerRadius = new CornerRadius(14), Background = Ui.Alpha("AccentSoft", this, 0.5), Child = col };
            return;
        }
        bool pro = Account.IsPro;
        var label = Ui.Row(7);
        label.Children.Add(working ? new Spinner { Color = Br("AccentText") } : (UIElement)Ui.Icon("hi-sparkles", 15, Br("Ink")));
        label.Children.Add(Ui.Text(working ? "Summarizing" : "Summarize", 13, "semibold", Br("Ink")));
        var button = new Button { Style = Ui.Style("SecondaryButton"), Content = label, IsEnabled = !working };
        Motion.SetLift(button, true);
        button.Click += (_, _) => { if (pro) Make(); else App.Shared.OpenPage("Settings", "account"); };
        var row = Ui.Row(10, button);
        if (!pro) row.Children.Add(new ProBadge { VerticalAlignment = VerticalAlignment.Center });
        if (failed) row.Children.Add(Ui.Text("Couldn't summarize this time.", 12, "regular", Br("WarnText")));
        Content = row;
    }

    private async void Make()
    {
        working = true; failed = false;
        Paint();
        try
        {
            var made = await Summaries.MakeNote(entry);
            Summaries.SaveNote(entry.Id, made);
            bullets = made;
        }
        catch (Exception e) { App.Log(e); failed = true; }
        working = false;
        Paint();
    }
}
