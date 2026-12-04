using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// History: everything you said, by day, with what you said next to what Sayd wrote (HistoryScreen.swift).
internal sealed class HistoryPage : UserControl
{
    private readonly Panel overlayHost;
    private readonly Grid root = new();
    private readonly StackPanel listPanel = new() { Spacing = 2, Padding = new Thickness(0, 0, 14, 20) };
    private readonly Grid listArea = new();
    private readonly Border detail = new() { Width = 440 };
    private readonly Grid filters = new();
    private TextBox? search;
    private string query = "";
    private string? appFilter;
    private Guid? selectedId;
    private bool showRaw;
    private bool risen;
    /// A restyled version on show, not saved until you press Keep this (Pro).
    private (Guid Id, string Mode, string Text)? restyled;
    private (Guid Id, string Mode)? restyling;
    private Guid? restyleFailed;

    /// Set by Home's Recent rows: the dictation to show when History opens (cdb74e3 on the Mac).
    public static Guid? OpenAt;
    private bool scrollToSelected;

    public HistoryPage(Panel overlayHost)
    {
        this.overlayHost = overlayHost;
        if (OpenAt is Guid id) { selectedId = id; scrollToSelected = true; OpenAt = null; }
        Content = root;
        Loaded += (_, _) => { FailedStore.Prune(); Build(); Store.Changed += Refresh; FailedStore.Changed += Refresh; };
        Unloaded += (_, _) => { Store.Changed -= Refresh; FailedStore.Changed -= Refresh; };
        Ui.RebuildOnTheme(this, Build);
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private void Refresh() => DispatcherQueue.TryEnqueue(() => { PaintList(); PaintDetail(); });

    private List<HistoryEntry> Filtered => Store.History.Where(e =>
        (appFilter == null || e.AppName == appFilter)
        && (query.Length == 0 || e.Cleaned.Contains(query, StringComparison.CurrentCultureIgnoreCase) || e.Raw.Contains(query, StringComparison.CurrentCultureIgnoreCase))).ToList();

    private HistoryEntry? Selected
    {
        get { var list = Filtered; return list.FirstOrDefault(e => e.Id == selectedId) ?? list.FirstOrDefault(); }
    }

    private void Build()
    {
        root.Children.Clear();
        root.ColumnDefinitions.Clear();
        root.ColumnDefinitions.Add(new ColumnDefinition());
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1) });
        root.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var week = Stats.Now.Summary();
        var title = Ui.Text("History", 34, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.8, 34);
        var wordsPill = new Pill { Icon = "hi-wave", Text = $"{week.Words:N0} words this week" };
        wordsPill.Fill = Br("AccentSoft"); wordsPill.IconBrush = Br("AccentText"); wordsPill.TextBrush = Br("AccentText");
        var savedPill = new Pill { Icon = "hi-flash", Text = $"{Stats.Duration(week.SavedMinutes)} saved" };
        savedPill.IconBrush = Br("Gold");
        var head = new Grid();
        head.Children.Add(title);
        var pills = Ui.Row(6, wordsPill, savedPill);
        pills.HorizontalAlignment = HorizontalAlignment.Right; pills.VerticalAlignment = VerticalAlignment.Bottom;
        head.Children.Add(pills);

        // Search and app filters.
        search = new TextBox { Style = (Style)Ui.Res("PlainFieldStyle"), PlaceholderText = "Search what you said", FontFamily = Ui.Font("Geist"), FontSize = 13, Foreground = Br("Ink"), Text = query };
        search.TextChanged += (_, _) => { query = search.Text; PaintList(); PaintDetail(); };
        var clear = Ui.Plain(Ui.Icon("hi-close", 14, Br("Muted")), () => { search.Text = ""; });
        var fieldGrid = new Grid { ColumnSpacing = 8 };
        fieldGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        fieldGrid.ColumnDefinitions.Add(new ColumnDefinition());
        fieldGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        fieldGrid.Children.Add(Ui.Icon("hi-search", 16, Br("Muted")));
        Grid.SetColumn(search, 1); fieldGrid.Children.Add(search);
        Grid.SetColumn(clear, 2); fieldGrid.Children.Add(clear);
        var field = Widgets.Box(fieldGrid, this, "Surface", 10, new Thickness(12, 0, 12, 0), line: true);
        field.Height = 36;

        var top = new Grid { ColumnSpacing = 8 };
        top.ColumnDefinitions.Add(new ColumnDefinition());
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.Children.Add(field);
        Grid.SetColumn(filters, 1);
        Ui.Attach(top, filters);
        PaintFilters();

        listArea.Children.Clear();
        listArea.Children.Add(Ui.ScrollAround(listPanel));

        var left = new Grid { RowSpacing = 18, Padding = new Thickness(32, 28, 32, 0) };
        left.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        left.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        left.RowDefinitions.Add(new RowDefinition());
        left.Children.Add(head);
        Grid.SetRow(top, 1); left.Children.Add(top);
        Grid.SetRow(listArea, 2); Ui.Attach(left, listArea);
        root.Children.Add(left);

        var line = new Border { Background = Br("Line") };
        Grid.SetColumn(line, 1); root.Children.Add(line);
        detail.Background = Br("Surface");
        Grid.SetColumn(detail, 2); Ui.Attach(root, detail);

        PaintList();
        PaintDetail();
    }

    private void PaintFilters()
    {
        var row = Ui.Row(4);
        Button button(string? app, UIElement icon, string label)
        {
            bool on = appFilter == app;
            var content = Ui.Row(6, icon);
            if (label.Length > 0) content.Children.Add(Ui.Text(label, 12, "semibold", Br(on ? "Ink" : "Muted")));
            var body = new Border { Height = 30, Padding = new Thickness(9, 0, 9, 0), CornerRadius = new CornerRadius(8), Child = content,
                                    Background = on ? Br("Surface") : new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
            return Ui.Plain(body, () => { appFilter = app; PaintFilters(); PaintList(); PaintDetail(); }, app ?? "All apps");
        }
        row.Children.Add(button(null, Ui.Icon("hi-history", 15, Br(appFilter == null ? "Ink" : "Muted")), "All"));
        foreach (var (name, exe, _) in Stats.Now.TopApps(5)) row.Children.Add(button(name, Ui.AppIcon(exe, 18, this), ""));
        filters.Children.Clear();
        filters.Children.Add(Widgets.Box(row, this, "Sunken", 10, new Thickness(3)));
    }

    private void PaintList()
    {
        var list = Filtered;
        listPanel.Children.Clear();
        if (listArea.Children.Count > 1) listArea.Children.RemoveAt(1);
        // Failed dictations come first, so they're easy to try again (hidden while searching, they have no text).
        var failed = query.Length == 0 && appFilter == null ? FailedStore.Items.ToList() : new List<FailedDictation>();
        if (list.Count == 0 && failed.Count == 0) { listArea.Children.Add(Empty()); return; }
        if (failed.Count > 0)
        {
            listPanel.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = "DIDN'T GO THROUGH", Margin = new Thickness(10, 10, 10, 4) });
            foreach (var item in failed) listPanel.Children.Add(FailedRow(item));
        }
        string? last = null;
        int index = 0;
        bool rise = !risen;
        risen = true;
        foreach (var entry in list.Take(400))
        {
            string label = entry.Date.Date == DateTime.Today ? "Today" : entry.Date.Date == DateTime.Today.AddDays(-1) ? "Yesterday" : entry.Date.ToString("dddd d MMMM");
            if (label != last)
            {
                var section = new TextBlock { Style = Ui.Style("SectionLabel"), Text = label.ToUpperInvariant(), Margin = new Thickness(10, 10, 10, 4) };
                listPanel.Children.Add(section);
                last = label;
                index = 0;
            }
            var row = Row(entry);
            if (rise) Motion.SetRise(row, Math.Min(index, 10) * 0.03);
            index++;
            listPanel.Children.Add(row);
        }
    }

    private FrameworkElement Row(HistoryEntry entry)
    {
        bool on = entry.Id == Selected?.Id;
        var grid = new Grid { ColumnSpacing = 12, Padding = new Thickness(10) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(64) });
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
        var hover = Widgets.HoverRow(grid, this);
        var frame = new Border
        {
            CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(1), Child = hover,
            Background = on ? Br("Surface") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
            BorderBrush = on ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
        };
        var b = Ui.Plain(frame, () => { selectedId = entry.Id; showRaw = false; PaintList(); PaintDetail(); });
        b.HorizontalAlignment = HorizontalAlignment.Stretch;
        b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        if (on && scrollToSelected)
        {
            scrollToSelected = false;
            b.Loaded += (_, _) => b.StartBringIntoView(new BringIntoViewOptions { AnimationDesired = false, VerticalAlignmentRatio = 0.3 });
        }
        return b;
    }

    private FrameworkElement FailedRow(FailedDictation item)
    {
        var grid = new Grid { ColumnSpacing = 12, Padding = new Thickness(10) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(Ui.AppIcon(item.ExePath, 28, this));
        int secs = (int)Math.Round(item.SpeakSeconds ?? 0);
        var title = Ui.Text($"Your {secs / 60}:{secs % 60:00} recording", 13, "regular", Br("Ink"));
        bool offline = item.Reason is "No internet connection" or "No internet";
        var sub = Ui.Text(offline ? "No internet connection. Check your Wi-Fi, then try again. Kept on this PC until you do."
                                  : $"{item.Reason}. Kept on this PC until you try again or delete it.", 11.5, "regular", Br("Muted"));
        sub.TextTrimming = TextTrimming.CharacterEllipsis;
        var texts = Ui.Column(2, title, sub);
        Grid.SetColumn(texts, 1); grid.Children.Add(texts);
        var time = Ui.Text(item.Date.ToString("t"), 12, "regular", Br("Muted"));
        time.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(time, 2); grid.Children.Add(time);
        var again = Ui.Plain(new Border
        {
            Height = 28, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(14), Background = Br("AccentSoft"),
            Child = Ui.Row(5, Ui.Icon("hi-refresh", 14, Br("AccentText")), Ui.Text("Try again", 12, "semibold", Br("AccentText"))),
        }, () => App.Shared.Retry(item.Id, fromPill: false));
        again.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(again, 3); grid.Children.Add(again);
        var delete = Ui.Plain(new Border { Width = 28, Height = 28, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = Ui.Icon("hi-trash", 15, Br("Muted")) },
            () => App.Shared.DeleteFailed(item.Id), "Delete the recording");
        // Listen to it, or save it to Downloads (3 Dec 2026): it's the only copy of what was said.
        if (FailedStore.PathOf(item) is string failedPath)
        {
            var playBox = new Border { Width = 28, Height = 28, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
            void paint() => playBox.Child = Ui.Icon(RecordingPlayer.Playing == failedPath ? "hi-pause" : "hi-play", 15, Br("AccentText"));
            paint();
            var play = Ui.Plain(playBox, () => { RecordingPlayer.Toggle(failedPath); paint(); }, "Play the recording");
            Action repaint = () => paint();
            RecordingPlayer.Changed += repaint;
            play.Unloaded += (_, _) => RecordingPlayer.Changed -= repaint;
            var save = Ui.Plain(new Border { Width = 28, Height = 28, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = Ui.Icon("hi-download", 15, Br("Muted")) },
                () => App.Shared.Flash(Recordings.SaveToDownloads(failedPath, item.Date) ? "Saved to Downloads" : "Couldn't save to Downloads."), "Save the recording to Downloads");
            var extra = Ui.Row(0, play, save);
            extra.VerticalAlignment = VerticalAlignment.Center;
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            Grid.SetColumn(extra, 6); grid.Children.Add(extra);
        }
        delete.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(delete, 4); grid.Children.Add(delete);
        if (!offline)
        {
            var tell = Ui.Plain(new Border { Width = 28, Height = 28, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = Ui.Icon("hi-message", 15, Br("Muted")) },
                () => App.Shared.OpenFeedback(Feedback.Source.Failed, style: item.Mode, app: item.AppName), "Tell us what went wrong");
            tell.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(tell, 5); grid.Children.Add(tell);
        }
        return new Border
        {
            CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(1), Child = grid, Margin = new Thickness(0, 0, 0, 4),
            Background = Ui.Alpha("WarnBg", this, 0.55), BorderBrush = Ui.Alpha("WarnText", this, 0.18),
        };
    }

    /// A kept recording: play and pause, its length, and Save to Downloads.
    private FrameworkElement RecordingRow(string path, double? secs, DateTime date)
    {
        var grid = new Grid { ColumnSpacing = 12 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var playBox = new Border { Width = 32, Height = 32, CornerRadius = new CornerRadius(16), Background = Br("Accent") };
        void paint() => playBox.Child = Ui.Icon(RecordingPlayer.Playing == path ? "hi-pause" : "hi-play", 15, Br("OnAccent"));
        paint();
        var play = Ui.Plain(playBox, () => { RecordingPlayer.Toggle(path); paint(); }, "Play your recording");
        play.VerticalAlignment = VerticalAlignment.Center;
        Action repaint = () => paint();
        RecordingPlayer.Changed += repaint;
        play.Unloaded += (_, _) => { RecordingPlayer.Changed -= repaint; if (RecordingPlayer.Playing == path) RecordingPlayer.Stop(); };
        grid.Children.Add(play);
        var label = Ui.Text(secs is double s && s > 0 ? $"Your recording, {Recordings.Length(s)}" : "Your recording", 13, "regular", Br("Ink"));
        label.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(label, 1); grid.Children.Add(label);
        var save = new Button { Style = Ui.Style("SecondaryButton"), Content = Ui.Row(6, Ui.Icon("hi-download", 15, Br("Ink")), Ui.Text("Save", 13, "semibold", Br("Ink"))) };
        Motion.SetLift(save, true);
        ToolTipService.SetToolTip(save, "Save the recording to Downloads");
        save.Click += (_, _) => App.Shared.Flash(Recordings.SaveToDownloads(path, date) ? "Saved to Downloads" : "Couldn't save to Downloads.");
        Grid.SetColumn(save, 2); grid.Children.Add(save);
        return Widgets.Box(grid, this, "Sunken", 12, new Thickness(8, 6, 6, 6));
    }

    private FrameworkElement Empty()
    {
        bool searching = query.Length > 0;
        var title = Ui.Text(searching ? "No match for that" : "Nothing said yet", 30, "serif", Br("Ink"));
        title.HorizontalAlignment = HorizontalAlignment.Center;
        var text = Ui.Text(searching ? "Try fewer words, or pick a different app."
            : "Every dictation is kept here on your PC, with what you said next to what Sayd wrote.", 13, "regular", Br("Muted"), wrap: true);
        text.TextAlignment = TextAlignment.Center; text.MaxWidth = 380; text.HorizontalAlignment = HorizontalAlignment.Center;
        var col = Ui.Column(14, Widgets.Circle(searching ? "hi-search" : "hi-history", 40, 96, "AccentSoft", "AccentText", this), title, text);
        ((FrameworkElement)col.Children[0]).HorizontalAlignment = HorizontalAlignment.Center;
        if (searching || appFilter != null)
        {
            var clear = new Button { Style = Ui.Style("PrimaryButton"), Content = "Clear search", Background = Br("Ink"), Foreground = Br("Bg"), HorizontalAlignment = HorizontalAlignment.Center };
            Motion.SetLift(clear, true);
            clear.Click += (_, _) => { appFilter = null; query = ""; if (search != null) search.Text = ""; PaintFilters(); PaintList(); PaintDetail(); };
            col.Children.Add(clear);
        }
        var empty = Widgets.Empty(col, this);
        empty.Margin = new Thickness(0, 0, 0, 24);
        return empty;
    }

    // MARK: Detail

    private void PaintDetail()
    {
        var entry = Selected;
        if (entry == null) { detail.Child = null; return; }

        var head = new Grid { ColumnSpacing = 10 };
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.ColumnDefinitions.Add(new ColumnDefinition());
        head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        head.Children.Add(Ui.AppIcon(entry.ExePath, 34, this));
        var names = Ui.Column(2, Ui.Text(entry.AppName ?? "Unknown app", 14, "semibold", Br("Ink")), Ui.Text(When(entry), 12, "regular", Br("Muted")));
        Grid.SetColumn(names, 1); head.Children.Add(names);
        if (entry.Mode is string mode)
        {
            var pill = new Pill { Icon = Writer.Icon(mode), Text = Writer.ShortTitle(mode), VerticalAlignment = VerticalAlignment.Center };
            pill.Fill = Br("AccentSoft"); pill.IconBrush = Br("AccentText"); pill.TextBrush = Br("AccentText");
            Grid.SetColumn(pill, 2); head.Children.Add(pill);
        }

        var toggle = new Segments(new List<(string?, string, string)> { ("hi-sparkles", "Sayd", ""), ("hi-mic", "What you said", "") },
                                  showRaw ? 1 : 0, i => { showRaw = i == 1; PaintDetail(); }) { HorizontalAlignment = HorizontalAlignment.Left };

        var body = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 15, LineHeight = 23, Foreground = Br("Ink"), TextWrapping = TextWrapping.Wrap, IsTextSelectionEnabled = true };
        var shown = restyled is { } r && r.Id == entry.Id ? r : ((Guid, string, string)?)null;
        if (showRaw) Ui.Diff(body, entry.Raw, entry.Cleaned, this); else body.Text = shown?.Item3 ?? entry.Cleaned;
        var textBox = new Border
        {
            CornerRadius = new CornerRadius(14), BorderThickness = new Thickness(1), Background = Br("Bg"), BorderBrush = Br(shown == null ? "Line" : "Accent"),
            Child = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Content = new Border { Padding = new Thickness(18), Child = body } },
        };

        var stats = new Grid { ColumnSpacing = 8 };
        int removed = Math.Max(0, Stats.Words(entry.Raw) - Stats.Words(entry.Cleaned));
        string talk = entry.SpeakSeconds is double s ? $"{(int)Math.Round(s)}s" : $"~{Math.Max(1, (int)Math.Round(Stats.Words(entry.Raw) / 150.0 * 60))}s";
        (string, string, string, string)[] items =
        {
            ("hi-flash", entry.Seconds is double w ? $"{w:0.0}s" : "–", "to write", "Gold"),
            ("hi-check", removed.ToString(), "slips removed", "AccentText"),
            ("hi-mic", talk, "of talking", "Muted"),
        };
        for (int i = 0; i < 3; i++)
        {
            stats.ColumnDefinitions.Add(new ColumnDefinition());
            var (icon, value, label, color) = items[i];
            var box = Widgets.Box(Ui.Column(4, Ui.Row(6, Ui.Icon(icon, 15, Br(color)), Ui.Text(value, 17, "semibold", Br("Ink"))), Ui.Text(label, 11, "regular", Br("Muted"))),
                                  this, "Sunken", 12, new Thickness(12, 10, 12, 10));
            Grid.SetColumn(box, i);
            stats.Children.Add(box);
        }

        var buttons = new Grid { ColumnSpacing = 8 };
        buttons.ColumnDefinitions.Add(new ColumnDefinition());
        buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        buttons.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var copy = CopyButton("Copy", "hi-copy", true, () => shown?.Item3 ?? entry.Cleaned);
        copy.HorizontalAlignment = HorizontalAlignment.Stretch;
        buttons.Children.Add(copy);
        var original = CopyButton("Copy original", "hi-mic", false, () => entry.Raw);
        Grid.SetColumn(original, 1); buttons.Children.Add(original);
        var delete = new Button { Style = Ui.Style("SecondaryButton"), Content = Ui.Icon("hi-trash", 16, Br("WarnText")) };
        Motion.SetLift(delete, true);
        ToolTipService.SetToolTip(delete, "Delete");
        delete.Click += (_, _) => Widgets.Confirm(overlayHost, "Delete this dictation?",
            "It's removed from this PC, and its words stop counting toward your streak and progress. This can't be undone.", "Delete",
            () => { Store.Delete(entry); App.Shared.Flash("Dictation deleted"); });
        Grid.SetColumn(delete, 2); buttons.Children.Add(delete);

        var partList = new List<UIElement> { head, toggle, textBox, RestyleBar(entry, shown) };
        if (Summaries.WorthIt(entry)) partList.Add(new NoteSummaryView(entry));
        partList.Add(stats);
        partList.Add(buttons);
        // The recording sits at the top, under the app and time, so it's always in reach however long the dictation
        // (4 Dec 2026). The text scrolls in its own box. Kept on this PC for the chosen time (Settings, AI and privacy).
        if (Recordings.PathFor(entry.Id) is string recording) partList.Insert(1, RecordingRow(recording, entry.SpeakSeconds, entry.Date));
        var grid = new Grid { RowSpacing = 16, Padding = new Thickness(28) };
        foreach (var _ in partList) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        grid.RowDefinitions[partList.IndexOf(textBox)].Height = new GridLength(1, GridUnitType.Star);
        var parts = partList.ToArray();
        for (int i = 0; i < parts.Length; i++) { Grid.SetRow((FrameworkElement)parts[i], i); grid.Children.Add(parts[i]); }
        detail.Child = grid;
    }

    // MARK: Restyle (Pro)

    /// "Restyle" with the other styles. Picking one writes the dictation again from what you said (not from the old
    /// result, so Pidgin can still be translated); Keep this saves it in History, Back shows the saved version again.
    private FrameworkElement RestyleBar(HistoryEntry entry, (Guid, string, string)? shown)
    {
        if (shown is { } r)
        {
            var g = new Grid { ColumnSpacing = 8 };
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.Children.Add(Ui.Row(8, Ui.Icon(Writer.Icon(r.Item2), 15, Br("AccentText")), Ui.Text($"Restyled as {Writer.ShortTitle(r.Item2)}", 13, "semibold", Br("AccentText"))));
            var back = new Button { Style = Ui.Style("SoftButton"), Content = "Back" };
            Motion.SetLift(back, true);
            back.Click += (_, _) => { restyled = null; PaintDetail(); };
            Grid.SetColumn(back, 1); g.Children.Add(back);
            var keep = new Button { Style = Ui.Style("PrimaryButton"), Content = Ui.Row(6, Ui.Icon("hi-check", 14, Br("OnAccent")), Ui.Text("Keep this", 13, "semibold", Br("OnAccent"))) };
            Motion.SetLift(keep, true);
            keep.Click += (_, _) =>
            {
                restyled = null;
                bool cloud = Settings.Current.CloudEnabled && Account.CanUseCloud;
                Store.Restyle(entry, r.Item3, r.Item2, Writer.UsesAI(r.Item2) && cloud ? "Sayd cloud" : null);
                App.Shared.Flash($"Saved as {Writer.ShortTitle(r.Item2)}");
            };
            Grid.SetColumn(keep, 2); g.Children.Add(keep);
            return g;
        }

        bool pro = Account.IsPro;
        var row = Ui.Row(6, Ui.Text("Restyle", 12, "semibold", Br("Muted")));
        foreach (var mode in Writer.Modes.Where(m => m != (entry.Mode ?? "instant")))
        {
            bool busy = restyling is { } w && w.Id == entry.Id && w.Mode == mode;
            var content = Ui.Row(5, busy ? new Spinner { Color = Br("AccentText") } : (UIElement)Ui.Icon(Writer.Icon(mode), 13, Br("Ink")), Ui.Text(Writer.ShortTitle(mode), 12, "semibold", Br("Ink")));
            var chip = new Border { Height = 28, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(14), Background = Br("Sunken"), Child = content };
            var pick = mode;
            var b = Ui.Plain(chip, () => Restyle(entry, pick), pro ? $"Write it again as {Writer.Title(mode)}" : "Restyling is part of Pro");
            b.IsEnabled = restyling == null;
            row.Children.Add(b);
        }
        if (!pro) row.Children.Add(new ProBadge { VerticalAlignment = VerticalAlignment.Center });
        if (restyleFailed == entry.Id) row.Children.Add(Ui.Text("Couldn't restyle this time.", 12, "regular", Br("WarnText")));
        return row;
    }

    private async void Restyle(HistoryEntry entry, string mode)
    {
        if (!Account.IsPro) { App.Shared.OpenPage("Settings", "account"); return; }
        restyling = (entry.Id, mode);
        restyleFailed = null;
        PaintDetail();
        try
        {
            var text = TextCleaner.Clean(entry.Raw);
            if (Writer.UsesAI(mode))
            {
                bool cloud = Settings.Current.CloudEnabled && Account.CanUseCloud;
                if (!cloud && !PrivateWriter.IsReady) throw new InvalidOperationException("No writing model");
                text = TextCleaner.Tidy(Store.ApplyDictionary(await Writer.Rewrite(text, mode, onDevice: !cloud, program: entry.Program)));
            }
            restyled = (entry.Id, mode, text);
        }
        catch (Exception e) { App.Log(e); restyleFailed = entry.Id; }
        restyling = null;
        PaintDetail();
    }

    /// Copy and Copy original: the icon turns into a tick with a bounce and the label says Copied, then back.
    private Button CopyButton(string label, string icon, bool primary, Func<string> text)
    {
        var ic = Ui.Icon(icon, 16, Br(primary ? "OnAccent" : "Ink"));
        var tx = Ui.Text(label, 13, "semibold", Br(primary ? "OnAccent" : "Ink"));
        var b = new Button { Style = Ui.Style(primary ? "PrimaryButton" : "SecondaryButton"), Content = Ui.Row(7, ic, tx) };
        Motion.SetLift(b, true);
        b.Click += (_, _) =>
        {
            App.Shared.Copy(text());
            ic.Icon = "hi-check"; tx.Text = "Copied";
            Motion.VisualOf(ic).CenterPoint = new Vector3(8, 8, 0);
            Motion.Spring(ic, "Scale", new Vector3(1.2f, 1.2f, 1), 0.35, 0.5);
            Motion.After(b, 1.4, () => { ic.Icon = icon; tx.Text = label; Motion.Spring(ic, "Scale", Vector3.One, 0.3, 0); });
        };
        return b;
    }

    private static string When(HistoryEntry e)
    {
        string day = e.Date.Date == DateTime.Today ? "Today" : e.Date.ToString("d MMM");
        var parts = new List<string> { $"{day}, {e.Date:t}" };
        if (e.Engine != null) parts.Add("Cloud");
        else if (e.Mode != null && e.Mode != "instant") parts.Add("This PC");
        return string.Join("  ·  ", parts);
    }
}
