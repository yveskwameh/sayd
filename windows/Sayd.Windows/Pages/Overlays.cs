using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// Things that sit over the main window: the limit sheet, search, and celebrations.
internal static class Overlays
{
    private static Grid Dim(Panel host, double opacity, Action close)
    {
        var dim = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb((byte)(255 * opacity), 0, 0, 0)), Opacity = 0 };
        Grid.SetRowSpan(dim, 99); Grid.SetColumnSpan(dim, 99);
        dim.Tapped += (_, e) => { if (ReferenceEquals(e.OriginalSource, dim)) close(); };
        dim.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Escape) { e.Handled = true; close(); } };
        host.Children.Add(dim);
        Motion.FadeTo(dim, 1, 0.18);
        return dim;
    }

    private static void Close(Panel host, Grid dim, double seconds = 0.16, Action? then = null)
    {
        Motion.FadeTo(dim, 0, seconds);
        Motion.After(dim, seconds, () => { host.Children.Remove(dim); then?.Invoke(); });
    }

    /// A card that springs in: from a smaller size and lower down.
    private static void SpringIn(FrameworkElement card, float scale, float y, double duration, double bounce)
    {
        card.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(card);
            v.CenterPoint = new Vector3((float)card.ActualWidth / 2, (float)card.ActualHeight / 2, 0);
            v.Scale = new Vector3(scale, scale, 1);
            ElementCompositionPreview.SetIsTranslationEnabled(card, true);
            v.Properties.InsertVector3("Translation", new Vector3(0, y, 0));
            Motion.Spring(card, "Scale", Vector3.One, duration, bounce);
            Motion.Spring(card, "Translation", Vector3.Zero, duration, bounce);
        };
    }

    // MARK: Limit sheet

    /// This week's cloud words are used up (LimitSheet in AccountViews.swift).
    public static void LimitSheet(Panel host)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        void close() => Close(host, dim);
        dim = Dim(host, 0.38, close);

        var ring = new Grid { Width = 80, Height = 80, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 0, 0, 14) };
        ring.Children.Add(new Ring(80, 1, "Accent", 7));
        var count = Ui.Text(Pricing.FreeCloudWordsText, 15, "semibold", Br("Ink"));
        count.HorizontalAlignment = HorizontalAlignment.Center;
        ring.Children.Add(count);
        var title = Ui.Text("This week's cloud words\nare used up", 26, "serif", Br("Ink"), wrap: true);
        title.TextAlignment = TextAlignment.Center; title.HorizontalAlignment = HorizontalAlignment.Center;
        title.CharacterSpacing = Ui.Tracking(-0.4, 26); title.Margin = new Thickness(0, 0, 0, 10);
        bool privateReady = PrivateSpeech.IsReady;
        var message = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 14, Foreground = Br("Muted"), TextWrapping = TextWrapping.Wrap, TextAlignment = TextAlignment.Center, LineHeight = 20, Margin = new Thickness(0, 0, 0, 18) };
        if (privateReady)
        {
            message.Inlines.Add(new Run { Text = "Sayd switched to " });
            message.Inlines.Add(new Run { Text = "private mode", Foreground = Br("Ink"), FontFamily = Ui.Font("GeistSemiBold") });
            message.Inlines.Add(new Run { Text = " on your PC, so you can keep talking. Cloud words come back on " });
        }
        else
        {
            message.Inlines.Add(new Run { Text = "Download " });
            message.Inlines.Add(new Run { Text = "private mode", Foreground = Br("Ink"), FontFamily = Ui.Font("GeistSemiBold") });
            message.Inlines.Add(new Run { Text = " in Settings, AI and privacy, to keep talking on your PC. Cloud words come back on " });
        }
        message.Inlines.Add(new Run { Text = "Monday", Foreground = Br("Ink"), FontFamily = Ui.Font("GeistSemiBold") });
        message.Inlines.Add(new Run { Text = "." });

        FrameworkElement compare(string icon, string name, bool pro, string text)
        {
            var nameRow = Ui.Row(6, Ui.Text(name, 13, "semibold", Br("Ink")));
            if (pro) nameRow.Children.Add(new ProBadge { VerticalAlignment = VerticalAlignment.Center });
            var tile = Ui.Tile(icon, 15, 28, 8, Br(pro ? "AccentSoft" : "Sunken"), Br(pro ? "AccentText" : "Ink"));
            tile.HorizontalAlignment = HorizontalAlignment.Left; tile.Margin = new Thickness(0, 0, 0, 4);
            var col = Ui.Column(4, tile, nameRow, Ui.Text(text, 12, "regular", Br("Muted"), wrap: true));
            if (pro) col.Children.Add(Ui.Row(4, Ui.Icon("hi-shield", 11, Br("Muted")), Ui.Text(Pricing.GuaranteeText, 11, "regular", Br("Muted"))));
            return new Border { Padding = new Thickness(12), CornerRadius = new CornerRadius(14), BorderThickness = new Thickness(1), BorderBrush = Br(pro ? "Accent" : "Line"), Child = col };
        }
        var cards = new Grid { ColumnSpacing = 10, Margin = new Thickness(0, 0, 0, 18) };
        cards.ColumnDefinitions.Add(new ColumnDefinition()); cards.ColumnDefinitions.Add(new ColumnDefinition());
        var a = compare("hi-laptop", "Private mode", false, "Free, on your PC. A little slower, lighter polish.");
        var b = compare("hi-cloud", "Sayd", true, "Unlimited cloud words, fastest models, every style.");
        Grid.SetColumn(b, 1);
        cards.Children.Add(a); cards.Children.Add(b);

        var upgrade = new Button { Style = Ui.Style("BigGreenButton"), Content = $"Upgrade to Pro, {Pricing.MonthlyText}", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(upgrade, true);
        upgrade.Click += (_, _) => Close(host, dim, then: () => App.Shared.OpenPage("Settings", "account"));
        var keep = Ui.Plain(Ui.Text(privateReady ? "Keep going in private mode" : "Set up private mode", 13.5, "semibold", Br("Muted")),
                            () => { if (privateReady) close(); else Close(host, dim, then: () => App.Shared.OpenPage("Settings", "ai")); });
        keep.HorizontalAlignment = HorizontalAlignment.Center; keep.Margin = new Thickness(0, 10, 0, 0); keep.Height = 36;

        var card = new Border
        {
            Width = 440, Padding = new Thickness(28), CornerRadius = new CornerRadius(22), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Column(0, ring, title, message, cards, upgrade, keep),
        };
        dim.Children.Add(card);
        SpringIn(card, 0.88f, 24, 0.42, 0.32);
        card.Loaded += (_, _) => upgrade.Focus(FocusState.Programmatic);
    }

    // MARK: Update required

    /// This version is too old to work with Sayd's server: a card over the window that can't be closed, until the
    /// update is installed. It follows the download and ends with Restart to update.
    public static void UpdateRequired(Panel host)
    {
        foreach (var c in host.Children) if (c is FrameworkElement f && f.Tag as string == "update-required") return;
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        var dim = Dim(host, 0.38, () => { }); // Esc and clicking outside do nothing here
        dim.Tag = "update-required";
        var body = new StackPanel { Spacing = 0 };
        var card = new Border
        {
            Width = 420, Padding = new Thickness(28), CornerRadius = new CornerRadius(22), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = body,
        };
        string shown = "";
        void paint()
        {
            var key = $"{Updates.Now}{(Updates.Now == Updates.State.Downloading ? Updates.Progress / 5 : 0)}";
            if (key == shown) return;
            shown = key;
            body.Children.Clear();
            var circle = Widgets.Circle("hi-download", 30, 72, "AccentSoft", "AccentText", theme);
            circle.HorizontalAlignment = HorizontalAlignment.Center; circle.Margin = new Thickness(0, 0, 0, 16);
            var title = Ui.Text("Update Sayd to keep dictating", 26, "serif", Br("Ink"), wrap: true);
            title.TextAlignment = TextAlignment.Center; title.HorizontalAlignment = HorizontalAlignment.Center;
            title.CharacterSpacing = Ui.Tracking(-0.4, 26); title.Margin = new Thickness(0, 0, 0, 10);
            var text = Ui.Text("This version is too old to work with Sayd's servers. The update is free and takes a few seconds. Your history, words and settings stay.",
                               14, "regular", Br("Muted"), wrap: true);
            text.TextAlignment = TextAlignment.Center; text.Margin = new Thickness(0, 0, 0, 20);
            body.Children.Add(circle); body.Children.Add(title); body.Children.Add(text);
            switch (Updates.Now)
            {
                case Updates.State.Ready:
                    var restart = new Button { Style = Ui.Style("BigGreenButton"), Content = "Restart to update", HorizontalAlignment = HorizontalAlignment.Stretch };
                    Motion.SetLift(restart, true);
                    restart.Click += (_, _) => Updates.Restart();
                    body.Children.Add(restart);
                    break;
                case Updates.State.Failed:
                case Updates.State.UpToDate:
                case Updates.State.Idle:
                    var retry = new Button { Style = Ui.Style("BigGreenButton"), Content = "Try again", HorizontalAlignment = HorizontalAlignment.Stretch };
                    retry.Click += (_, _) => _ = Updates.Check(manual: true);
                    body.Children.Add(retry);
                    var site = Ui.Plain(Ui.Text("Or download it from getsayd.xyz", 13, "semibold", Br("Muted")),
                                        () => _ = Windows.System.Launcher.LaunchUriAsync(new Uri("https://getsayd.xyz")));
                    site.HorizontalAlignment = HorizontalAlignment.Center; site.Margin = new Thickness(0, 10, 0, 0);
                    body.Children.Add(site);
                    break;
                default:
                    var label = Ui.Text(Updates.Now == Updates.State.Downloading ? $"Downloading, {Updates.Progress}%" : "Getting the update...", 13, "semibold", Br("Ink"));
                    label.HorizontalAlignment = HorizontalAlignment.Center; label.Margin = new Thickness(0, 0, 0, 8);
                    body.Children.Add(label);
                    body.Children.Add(Widgets.Bar(Updates.Progress / 100.0, theme, height: 6));
                    break;
            }
        }
        void changed() => dim.DispatcherQueue.TryEnqueue(paint);
        Updates.Changed += changed;
        dim.Unloaded += (_, _) => Updates.Changed -= changed;
        paint();
        dim.Children.Add(card);
        SpringIn(card, 0.88f, 24, 0.42, 0.32);
    }

    // MARK: Search

    /// Ctrl + K: search everything you said, or run a quick action (SearchPalette.swift). Arrows move, Enter opens, Esc closes.
    public static void Search(Panel host, Action<string> go)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        void close() => Close(host, dim, 0.12);
        dim = Dim(host, 0.35, close);
        dim.Tag = "search";

        var field = new TextBox { Style = Ui.Style("PlainFieldStyle"), PlaceholderText = "Search what you said, or type a command", FontFamily = Ui.Font("Geist"), FontSize = 17, Foreground = Br("Ink") };
        var esc = new Border { Padding = new Thickness(7, 3, 7, 3), CornerRadius = new CornerRadius(6), BorderThickness = new Thickness(1), BorderBrush = Br("Line"), Child = Ui.Text("Esc", 11, "semibold", Br("Muted")) };
        var top = new Grid { ColumnSpacing = 12, Height = 56, Padding = new Thickness(18, 0, 18, 0) };
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.ColumnDefinitions.Add(new ColumnDefinition());
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.Children.Add(Ui.Icon("hi-search", 18, Br("Muted")));
        Grid.SetColumn(field, 1); top.Children.Add(field);
        Grid.SetColumn(esc, 2); top.Children.Add(esc);

        var results = new StackPanel { Spacing = 2, Padding = new Thickness(8) };
        var footer = new Grid { Height = 38, Padding = new Thickness(18, 0, 18, 0), Background = Br("Bg") };
        footer.Children.Add(Ui.Row(16, Ui.Row(4, Ui.Icon("hi-up", 12, Br("Muted")), Ui.Icon("hi-down", 12, Br("Muted")), Ui.Text("Move", 11, "regular", Br("Muted"))),
                                    Ui.Text("Enter to open", 11, "regular", Br("Muted"))));
        var copyNote = Ui.Row(5, Ui.Icon("hi-mic", 12, Br("Muted")), Ui.Text("Results copy to your clipboard", 11, "regular", Br("Muted")));
        copyNote.HorizontalAlignment = HorizontalAlignment.Right;
        footer.Children.Add(copyNote);

        var card = new Border
        {
            Width = 640, CornerRadius = new CornerRadius(18), BorderThickness = new Thickness(1), Background = Br("Surface"), BorderBrush = Br("Line"),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 96, 0, 0),
            Child = Ui.Column(0, top, Ui.Hairline(theme), results, footer),
        };
        dim.Children.Add(card);

        var items = new List<(string Title, string Meta, string? Icon, HistoryEntry? Entry, string[] Keys, Action Run)>();
        int selection = 0;

        void build()
        {
            string q = field.Text.Trim();
            items.Clear();
            var said = (q.Length == 0 ? Store.History.Take(2)
                : Store.History.Where(e => e.Cleaned.Contains(q, StringComparison.CurrentCultureIgnoreCase) || e.Raw.Contains(q, StringComparison.CurrentCultureIgnoreCase)).Take(4)).ToList();
            foreach (var e in said)
                items.Add((e.Cleaned.Replace("\n", " "), string.Join(", ", new[] { e.AppName, e.Date.ToString("d MMM, t") }.Where(x => x != null)), null, e, Array.Empty<string>(),
                           () => { App.Shared.Copy(e.Cleaned); close(); }));
            var actions = Writer.Modes.Select(m => ($"Switch style to {Writer.Title(m)}", "Writing style", (string?)Writer.Icon(m), (HistoryEntry?)null, Array.Empty<string>(),
                (Action)(() => { Settings.Current.WritingMode = m; Settings.Current.Save(); App.Shared.Flash($"Writing style is {Writer.Title(m)}"); close(); }))).ToList();
            actions.Add(("Copy last dictation", "Puts it on your clipboard", "hi-copy", null, Array.Empty<string>(),
                () => { if (Store.History.Count > 0) App.Shared.Copy(Store.History[0].Cleaned); close(); }));
            actions.Add(("Add a word to Dictionary", "Dictionary", "hi-dictionary", null, Array.Empty<string>(), () => { go("Dictionary"); close(); }));
            actions.Add(("See your progress", "Weekly recap and speaking coach", "hi-chart", null, Array.Empty<string>(), () => { go("Progress"); close(); }));
            actions.Add(("Open Settings", "Settings", "hi-settings", null, new[] { "Ctrl", "," }, () => { go("Settings"); close(); }));
            var shownActions = q.Length == 0 ? actions.Take(4).ToList() : actions.Where(a => a.Item1.Contains(q, StringComparison.CurrentCultureIgnoreCase)).ToList();
            items.AddRange(shownActions);
            selection = Math.Min(selection, Math.Max(items.Count - 1, 0));
            paint(said.Count, q.Length == 0);
        }

        void paint(int saidCount, bool empty)
        {
            results.Children.Clear();
            if (items.Count == 0)
            {
                var none = Ui.Text("Nothing found. Try another word.", 13, "regular", Br("Muted"));
                none.Margin = new Thickness(18);
                results.Children.Add(none);
                return;
            }
            for (int i = 0; i < items.Count; i++)
            {
                if (i == 0 && saidCount > 0 || i == saidCount)
                    results.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = (i == 0 && saidCount > 0 ? (empty ? "RECENT" : "WHAT YOU SAID") : "ACTIONS"), Margin = new Thickness(10, 8, 10, 4) });
                var item = items[i];
                bool on = i == selection;
                var row = new Grid { ColumnSpacing = 12, Padding = new Thickness(10, 8, 10, 8), CornerRadius = new CornerRadius(10),
                                     Background = on ? Br("AccentSoft") : new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                row.ColumnDefinitions.Add(new ColumnDefinition());
                row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                if (item.Entry != null) row.Children.Add(Ui.AppIcon(item.Entry.ExePath, 28, theme));
                else if (item.Icon != null) row.Children.Add(Ui.Tile(item.Icon, 16, 30, 8, Br(on ? "Accent" : "Sunken"), Br(on ? "OnAccent" : "Ink")));
                var texts = Ui.Column(1, Ui.Text(item.Title, 13, "regular", Br("Ink")), Ui.Text(item.Meta, 11, "regular", Br("Muted")));
                Grid.SetColumn(texts, 1); row.Children.Add(texts);
                var keys = Ui.Row(4);
                foreach (var k in item.Keys)
                {
                    var kt = Ui.Text(k, 11, "semibold", Br("Muted")); kt.HorizontalAlignment = HorizontalAlignment.Center;
                    keys.Children.Add(new Border { MinWidth = 22, MinHeight = 22, Padding = new Thickness(4, 0, 4, 0), CornerRadius = new CornerRadius(6), BorderThickness = new Thickness(1), BorderBrush = Br("Line"), Child = kt });
                }
                Grid.SetColumn(keys, 2); row.Children.Add(keys);
                int index = i;
                var b = Ui.Plain(row, () => items[index].Run());
                b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                b.PointerEntered += (_, _) => { if (selection != index) { selection = index; paint(saidCount, empty); } };
                results.Children.Add(b);
            }
        }

        field.TextChanged += (_, _) => { selection = 0; build(); };
        field.KeyDown += (_, e) =>
        {
            switch (e.Key)
            {
                case Windows.System.VirtualKey.Down: e.Handled = true; selection = Math.Min(selection + 1, Math.Max(items.Count - 1, 0)); build(); break;
                case Windows.System.VirtualKey.Up: e.Handled = true; selection = Math.Max(selection - 1, 0); build(); break;
                case Windows.System.VirtualKey.Enter: e.Handled = true; if (selection < items.Count) items[selection].Run(); break;
                case Windows.System.VirtualKey.Escape: e.Handled = true; close(); break;
            }
        };
        build();
        card.Loaded += (_, _) => field.Focus(FocusState.Programmatic);
    }

    // MARK: Celebrations

    /// Shows the next waiting moment: the full-window modal for big ones, a corner card for badges and goals.
    public static void NextCelebration(Panel host)
    {
        var app = App.Shared;
        if (app.Celebrations.Count == 0 || host.Children.OfType<FrameworkElement>().Any(c => c.Tag as string == "celebration")) return;
        var moment = app.Celebrations[0];
        app.Celebrations.RemoveAt(0);
        void done() => host.DispatcherQueue.TryEnqueue(() => NextCelebration(host));
        if (moment.Kind == "pro") ProWelcome(host, moment, done);
        else if (moment.Kind == "gift" && moment.Gift is Account.GiftOpened gift) GiftOpened(host, gift, done);
        else if (moment.IsBig) Modal(host, moment, done);
        else CornerCard(host, moment, done);
    }

    /// Pieces of confetti that burst from the top and tumble down once.
    private static Canvas Confetti(FrameworkElement theme, double width, double height)
    {
        var canvas = new Canvas { IsHitTestVisible = false };
        Brush[] colors = { Ui.Br("Accent", theme), Ui.Br("Gold", theme), Ui.Br("Fire", theme), Ui.Hex(0x4ADE80), Ui.White() };
        for (int i = 0; i < 46; i++)
        {
            bool tall = i % 3 == 0;
            var piece = new Rectangle { Width = tall ? 6 : 10, Height = tall ? 14 : 6, RadiusX = i % 4 == 0 ? 3 : 1, RadiusY = i % 4 == 0 ? 3 : 1, Fill = colors[i % colors.Length] };
            double x = (i * 137 % 1000) / 1000.0 * width, drift = (i * 53 % 120) - 60;
            double startY = -20 - (i % 7) * 18;
            Canvas.SetLeft(piece, x); Canvas.SetTop(piece, startY);
            canvas.Children.Add(piece);
            int index = i;
            piece.Loaded += (_, _) =>
            {
                if (Motion.ReducedMotion) return;
                var v = Motion.VisualOf(piece);
                v.CenterPoint = new Vector3((float)piece.Width / 2, (float)piece.Height / 2, 0);
                var c = v.Compositor;
                var easeIn = c.CreateCubicBezierEasingFunction(new Vector2(0.42f, 0), new Vector2(1, 1));
                double seconds = 1.6 + (index % 5) * 0.25, delay = (index % 9) * 0.04;
                ElementCompositionPreview.SetIsTranslationEnabled(piece, true);
                var move = c.CreateVector3KeyFrameAnimation();
                move.InsertKeyFrame(1, new Vector3((float)drift, (float)(height + 60 - startY), 0), easeIn);
                move.Duration = TimeSpan.FromSeconds(seconds); move.DelayTime = TimeSpan.FromSeconds(delay);
                v.StartAnimation("Translation", move);
                var spin = c.CreateScalarKeyFrameAnimation();
                spin.InsertKeyFrame(0, index * 37); spin.InsertKeyFrame(1, index * 47 % 720 + 360, easeIn);
                spin.Duration = TimeSpan.FromSeconds(seconds); spin.DelayTime = TimeSpan.FromSeconds(delay);
                v.StartAnimation("RotationAngleInDegrees", spin);
            };
        }
        return canvas;
    }

    /// The full-window moment with confetti, for a new level or a streak milestone (CelebrationModal).
    private static void Modal(Panel host, Celebration moment, Action done)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        void close() => Close(host, dim, then: done);
        dim = Dim(host, 0.45, close);
        dim.Tag = "celebration";
        dim.Children.Add(Confetti(theme, host.ActualWidth, host.ActualHeight));

        FrameworkElement hero;
        var content = Ui.Column(8);
        if (moment.Kind == "level")
        {
            var g = new Grid { Width = 128, Height = 128, HorizontalAlignment = HorizontalAlignment.Center };
            g.Children.Add(new Ellipse { Fill = Ui.Alpha("Gold", theme, 0.14) });
            var ring = new Ring(112, 1, "Gold", 8) { HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            g.Children.Add(ring);
            var n = Ui.Text(moment.Number.ToString(), 46, "serif", Br("Ink")); n.HorizontalAlignment = HorizontalAlignment.Center;
            var inner = Ui.Column(0, Ui.Icon("hi-crown", 22, Br("Gold")), n);
            inner.VerticalAlignment = VerticalAlignment.Center;
            g.Children.Add(inner);
            hero = g;
            var t = Ui.Text(moment.Title, 36, "serif", Br("Ink")); t.CharacterSpacing = Ui.Tracking(-0.8, 36); t.HorizontalAlignment = HorizontalAlignment.Center;
            var stats = Stats.Now;
            var sub = Ui.Text($"You reached Level {moment.Number}. {stats.XpToNext:N0} XP to Level {moment.Number + 1}.", 13, "regular", Br("Muted"), wrap: true);
            sub.TextAlignment = TextAlignment.Center; sub.HorizontalAlignment = HorizontalAlignment.Center;
            content.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = "LEVEL UP", HorizontalAlignment = HorizontalAlignment.Center });
            content.Children.Add(t); content.Children.Add(sub);
        }
        else
        {
            hero = new Border { Width = 120, Height = 120, CornerRadius = new CornerRadius(60), Background = Ui.Alpha("Fire", theme, 0.14), HorizontalAlignment = HorizontalAlignment.Center,
                                Child = Ui.Icon("hi-fire", 52, Br("Fire")) };
            content.Spacing = 12;
            var t = Ui.Text($"{moment.Number} days in a row", 36, "serif", Br("Ink")); t.CharacterSpacing = Ui.Tracking(-0.8, 36); t.HorizontalAlignment = HorizontalAlignment.Center;
            var days = Ui.Row(6);
            days.HorizontalAlignment = HorizontalAlignment.Center;
            for (int i = 0; i < 7; i++)
            {
                bool last = i == 6;
                var sq = new Border { Width = 32, Height = 32, CornerRadius = new CornerRadius(9), Background = Br(last ? "Fire" : "Accent"), Child = Ui.Icon(last ? "hi-fire" : "hi-check", 14, Ui.White()) };
                days.Children.Add(sq);
                double delay = 0.25 + i * 0.06;
                sq.Loaded += (_, _) =>
                {
                    if (Motion.ReducedMotion) return;
                    var v = Motion.VisualOf(sq); v.CenterPoint = new Vector3(16, 16, 0); v.Scale = new Vector3(0.2f, 0.2f, 1);
                    Motion.Spring(sq, "Scale", Vector3.One, 0.45, 0.5, delay);
                };
            }
            var sub = Ui.Text(moment.Number >= 7 ? $"You've talked every day for {moment.Number} days. Keep it going tomorrow." : $"You've talked {moment.Number} days running. Keep it going tomorrow.",
                              13, "regular", Br("Muted"), wrap: true);
            sub.TextAlignment = TextAlignment.Center; sub.HorizontalAlignment = HorizontalAlignment.Center;
            content.Children.Add(new TextBlock { Style = Ui.Style("SectionLabel"), Text = "STREAK", HorizontalAlignment = HorizontalAlignment.Center });
            content.Children.Add(t); content.Children.Add(days); content.Children.Add(sub);
        }
        var keep = new Button { Style = Ui.Style("PrimaryButton"), Content = "Keep going", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(keep, true);
        keep.Click += (_, _) => close();
        // Levels and streaks can be shared from their celebration (1ecdd9e on the Mac).
        var share = new Button { Style = Ui.Style("SecondaryButton"), HorizontalAlignment = HorizontalAlignment.Stretch,
                                 Content = Ui.Row(6, Ui.Icon("hi-download", 14, Br("Ink")), Ui.Text("Share", 13, "semibold", Br("Ink"))) };
        ((StackPanel)share.Content).HorizontalAlignment = HorizontalAlignment.Center;
        Motion.SetLift(share, true);
        var place = moment.Kind == "level" ? SharePlace.Level : SharePlace.Streak;
        share.Click += (_, _) => Close(host, dim, then: () => { done(); App.Shared.Share(place); });
        var buttons = new Grid { ColumnSpacing = 10 };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(keep, 1);
        buttons.Children.Add(share); buttons.Children.Add(keep);
        var card = new Border
        {
            Width = 420, Padding = new Thickness(32), CornerRadius = new CornerRadius(28), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Column(18, hero, content, buttons),
        };
        dim.Children.Add(card);
        SpringIn(card, 0.8f, 40, 0.5, 0.3);
        // The badge pops in with a turn: spring(0.7, 0.55) after 0.15 s.
        hero.Loaded += (_, _) =>
        {
            keep.Focus(FocusState.Programmatic);
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(hero); v.CenterPoint = new Vector3((float)hero.ActualWidth / 2, (float)hero.ActualHeight / 2, 0);
            v.Scale = new Vector3(0.3f, 0.3f, 1); v.RotationAngleInDegrees = -30;
            Motion.Spring(hero, "Scale", Vector3.One, 0.7, 0.55, 0.15);
            Motion.SpringScalar(hero, "RotationAngleInDegrees", 0, 0.7, 0.55, 0.15);
        };
    }

    /// A card that slides in at the top right for a new badge or today's goal, then leaves on its own (CelebrationToast).
    private static void CornerCard(Panel host, Celebration moment, Action done)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        bool goal = moment.Kind == "goal";
        var icon = new Border { Width = 44, Height = 44, CornerRadius = new CornerRadius(22), Background = Br(goal ? "Accent" : "Gold"), Child = Ui.Icon(moment.Icon, 20, Ui.White()) };
        string title = goal ? $"{moment.Number:N0} words today" : moment.Title;
        string text = goal ? (moment.Streak > 1 ? $"Streak safe. Day {moment.Streak} is locked in." : "Your streak starts today.")
            : moment.Title switch { "Zero fillers" => "A long dictation with no um, like or so.", "First words" => "Your first dictation with Sayd.", _ => "Added to your badges in Progress." };
        var kicker = Ui.Text(goal ? "DAILY GOAL HIT" : "NEW BADGE", 10, "semibold", Br(goal ? "AccentText" : "Gold"));
        kicker.CharacterSpacing = Ui.Tracking(0.6, 10);
        var texts = Ui.Column(2, kicker, Ui.Text(title, 15, "semibold", Br("Ink")), Ui.Text(text, 12, "regular", Br("Muted"), wrap: true));
        texts.VerticalAlignment = VerticalAlignment.Center;
        var grid = new Grid { ColumnSpacing = 14 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.Children.Add(icon);
        Grid.SetColumn(texts, 1); grid.Children.Add(texts);
        var card = new Border
        {
            Width = 340, Padding = new Thickness(14), CornerRadius = new CornerRadius(18), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top,
            Margin = new Thickness(0, 66, 20, 0), Child = grid, Tag = "celebration",
        };
        Grid.SetRowSpan(card, 99); Grid.SetColumnSpan(card, 99);
        Cursor.SetHand(card);
        bool gone = false;
        void dismiss()
        {
            if (gone) return;
            gone = true;
            if (!Motion.ReducedMotion) Motion.Spring(card, "Translation", new Vector3(380, 0, 0), 0.25, 0);
            Motion.After(card, 0.22, () => { host.Children.Remove(card); done(); });
        }
        card.Tapped += (_, _) => dismiss();
        host.Children.Add(card);
        card.Loaded += (_, _) =>
        {
            ElementCompositionPreview.SetIsTranslationEnabled(card, true);
            if (!Motion.ReducedMotion)
            {
                Motion.VisualOf(card).Properties.InsertVector3("Translation", new Vector3(380, 0, 0));
                Motion.Spring(card, "Translation", Vector3.Zero, 0.5, 0.3);
                var v = Motion.VisualOf(icon); v.CenterPoint = new Vector3(22, 22, 0); v.Scale = new Vector3(0.3f, 0.3f, 1); v.RotationAngleInDegrees = -40;
                Motion.Spring(icon, "Scale", Vector3.One, 0.6, 0.55, 0.2);
                Motion.SpringScalar(icon, "RotationAngleInDegrees", 0, 0.6, 0.55, 0.2);
            }
            Motion.After(card, 4.5, dismiss);
        };
    }

    /// Shown once after paying (ProWelcomeModal): filler words fade and the words that matter are set in white blocks.
    private static void ProWelcome(Panel host, Celebration moment, Action done)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        void close() => Close(host, dim, then: done);
        dim = Dim(host, 0.45, close);
        dim.Tag = "celebration";
        dim.Children.Add(Confetti(theme, host.ActualWidth, host.ActualHeight));

        bool founder = moment.Founder;
        string[] kept = founder ? new[] { "Pro", "for", "life" } : new[] { "You're", "on", "Pro" };
        (string, bool)[] words = { ("um", false), (kept[0], true), ("so", false), (kept[1], true), ("like", false), (kept[2], true) };
        var band = Ui.Row(10);
        band.HorizontalAlignment = HorizontalAlignment.Center; band.VerticalAlignment = VerticalAlignment.Center;
        for (int i = 0; i < words.Length; i++)
        {
            var (word, isKept) = words[i];
            if (isKept)
            {
                var t = Ui.Text(word, 28, "serif", Br("Ink")); t.CharacterSpacing = Ui.Tracking(-0.6, 28);
                var block = new Border { Padding = new Thickness(12, 7, 12, 7), CornerRadius = new CornerRadius(10), Background = Br("Surface"), Child = t, Opacity = 0 };
                band.Children.Add(block);
                double delay = 0.25 + i * 0.07;
                block.Loaded += (_, _) =>
                {
                    ElementCompositionPreview.SetIsTranslationEnabled(block, true);
                    var v = Motion.VisualOf(block);
                    v.Properties.InsertVector3("Translation", new Vector3(0, -18, 0));
                    Motion.Spring(block, "Translation", Vector3.Zero, 0.5, 0.4, delay + 0.25);
                    Motion.Ease(block, "Opacity", 1, 0.3, delay: delay + 0.25);
                };
            }
            else
            {
                var t = Ui.Text(word, 22, "serif", Br("AccentText"));
                t.Opacity = 0.8;
                t.RenderTransform = new RotateTransform { Angle = word == "so" ? 6 : -5 };
                band.Children.Add(t);
                t.Loaded += (_, _) => Motion.Ease(t, "Opacity", 0.35f, 0.6, delay: 0.45);
            }
        }
        var bandBox = new Grid { Height = 150, Background = Br("AccentSoft"), CornerRadius = new CornerRadius(24, 24, 0, 0) };
        bandBox.Children.Add(band);

        var badgeRow = Ui.Row(8, new ProBadge { VerticalAlignment = VerticalAlignment.Center });
        if (founder && moment.Seat is int seat) badgeRow.Children.Add(Ui.Text($"Founding member No. {seat}", 12, "medium", Br("Muted")));
        var title = Ui.Text(founder ? "You're a founding member" : "Welcome to Pro", 30, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.8, 30); title.Margin = new Thickness(0, 12, 0, 0);
        var lead = Ui.Text(founder ? "Pro is yours for life. Thank you for backing Sayd from the start." : "Thank you for backing Sayd. Everything in Pro is on now.", 13, "regular", Br("Muted"), wrap: true);
        lead.Margin = new Thickness(0, 8, 0, 0);
        var features = Ui.Column(10);
        features.Margin = new Thickness(0, 18, 0, 0);
        foreach (var (icon, text) in new[] { ("hi-cloud", "Unlimited cloud words"), ("hi-styles", "Polish, Structure and your own styles"), ("hi-note", "AI summaries of your dictations"), ("hi-flash", "Priority speed") })
            features.Children.Add(Ui.Row(12, Ui.Tile(icon, 15, 30, 9, Br("AccentSoft"), Br("AccentText")), Ui.Text(text, 13, "medium", Br("Ink"))));
        var tryPolish = new Button { Style = Ui.Style("SecondaryButton"), Content = "Try Polish now", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(tryPolish, true);
        tryPolish.Click += (_, _) => Close(host, dim, then: () => { Settings.Current.WritingMode = "polish"; Settings.Current.Save(); App.Shared.Flash("Polish is your style now. Hold your talk key and try it"); done(); });
        var start = new Button { Style = Ui.Style("PrimaryButton"), Content = "Start talking", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(start, true);
        start.Click += (_, _) => close();
        var buttons = new Grid { ColumnSpacing = 10, Margin = new Thickness(0, 22, 0, 0) };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(start, 1);
        buttons.Children.Add(tryPolish); buttons.Children.Add(start);
        var body = Ui.Column(0, badgeRow, title, lead, features, buttons);
        body.Padding = new Thickness(28, 24, 28, 26);

        var card = new Border
        {
            Width = 440, CornerRadius = new CornerRadius(24), BorderThickness = new Thickness(1), Background = Br("Surface"), BorderBrush = Br("Line"),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, Child = Ui.Column(0, bandBox, body),
        };
        dim.Children.Add(card);
        SpringIn(card, 0.9f, 30, 0.5, 0.25);
        card.Loaded += (_, _) => start.Focus(FocusState.Programmatic);
    }

    // MARK: Gifts (2c78ddb on the Mac, Yves 9 Nov 2026)

    /// Plan and account, "Have a code?": a gift code or a free Pro code from Sayd, and Pro starts (GiftCodeDialog).
    public static void GiftCode(Panel host)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        bool opening = false;
        Grid dim = null!;
        void close() { if (!opening) Close(host, dim, 0.14); }
        dim = Dim(host, 0.38, close);

        var icon = new Border { Width = 60, Height = 60, CornerRadius = new CornerRadius(30), Background = Br("AccentSoft"), HorizontalAlignment = HorizontalAlignment.Center,
                                Child = Ui.Icon("hi-gift", 26, Br("AccentText")) };
        var title = Ui.Text("Enter a code", 28, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.5, 28); title.HorizontalAlignment = HorizontalAlignment.Center;
        var lead = Ui.Text("Type the code from your gift email, or a code someone gave you. Pro starts straight away.", 13, "regular", Br("Muted"), wrap: true);
        lead.TextAlignment = TextAlignment.Center; lead.HorizontalAlignment = HorizontalAlignment.Center;

        var field = new TextBox
        {
            Style = Ui.Style("SaydField"), PlaceholderText = "Your code", MaxLength = 40, Height = 46,
            FontFamily = Ui.Font("GeistSemiBold"), FontSize = 17, CharacterSpacing = Ui.Tracking(1.5, 17), TextAlignment = TextAlignment.Center,
            CharacterCasing = CharacterCasing.Upper, HorizontalAlignment = HorizontalAlignment.Stretch,
        };
        var problem = Ui.Text("", 12.5, "regular", Br("Record"), wrap: true);
        problem.TextAlignment = TextAlignment.Center; problem.HorizontalAlignment = HorizontalAlignment.Center;
        problem.Visibility = Visibility.Collapsed;

        var cancel = new Button { Style = Ui.Style("SecondaryButton"), Content = "Cancel", HorizontalAlignment = HorizontalAlignment.Stretch };
        cancel.Click += (_, _) => close();
        var openLabel = Ui.Row(7, Ui.Icon("hi-gift", 15, Br("OnAccent")), Ui.Text("Use code", 13.5, "semibold", Br("OnAccent")));
        openLabel.HorizontalAlignment = HorizontalAlignment.Center;
        var open = new Button { Style = Ui.Style("PrimaryButton"), Content = openLabel, HorizontalAlignment = HorizontalAlignment.Stretch, IsEnabled = false };
        Motion.SetLift(open, true);
        var buttons = new Grid { ColumnSpacing = 10, Margin = new Thickness(0, 4, 0, 0) };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(open, 1);
        buttons.Children.Add(cancel); buttons.Children.Add(open);

        bool ready() => field.Text.Trim().Length >= 3;
        field.TextChanged += (_, _) => { problem.Visibility = Visibility.Collapsed; open.IsEnabled = ready() && !opening; };
        async void go()
        {
            if (opening || !ready()) return;
            opening = true;
            open.IsEnabled = false; cancel.IsEnabled = false;
            openLabel.Children.Clear();
            openLabel.Children.Add(new Spinner { Color = Br("OnAccent") });
            openLabel.Children.Add(Ui.Text("Opening…", 13.5, "semibold", Br("OnAccent")));
            try
            {
                // Success closes this dialog; the gift moment shows from Account.GiftWasOpened.
                await Account.OpenGift(field.Text);
                opening = false;
                Close(host, dim, 0.14);
                return;
            }
            catch (Exception e) { problem.Text = e.Message; problem.Visibility = Visibility.Visible; }
            opening = false;
            cancel.IsEnabled = true; open.IsEnabled = ready();
            openLabel.Children.Clear();
            openLabel.Children.Add(Ui.Icon("hi-gift", 15, Br("OnAccent")));
            openLabel.Children.Add(Ui.Text("Use code", 13.5, "semibold", Br("OnAccent")));
        }
        open.Click += (_, _) => go();
        field.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Enter) { e.Handled = true; go(); } };

        var card = new Border
        {
            Width = 400, Padding = new Thickness(28), CornerRadius = new CornerRadius(24), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Column(18, icon, Ui.Column(8, title, lead), Ui.Column(8, field, problem), buttons),
        };
        dim.Children.Add(card);
        SpringIn(card, 0.88f, 24, 0.42, 0.32);
        icon.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(icon); v.CenterPoint = new Vector3(30, 30, 0); v.Scale = new Vector3(0.4f, 0.4f, 1); v.RotationAngleInDegrees = -25;
            Motion.Spring(icon, "Scale", Vector3.One, 0.42, 0.32);
            Motion.SpringScalar(icon, "RotationAngleInDegrees", 0, 0.42, 0.32);
        };
        card.Loaded += (_, _) => field.Focus(FocusState.Programmatic);
    }

    /// Shown when a gift is opened: who it's from and how long Pro runs (GiftOpenedModal).
    private static void GiftOpened(Panel host, Account.GiftOpened g, Action done)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        void close() => Close(host, dim, 0.14, then: done);
        dim = Dim(host, 0.42, close);
        dim.Tag = "celebration";
        string until = g.EndsAt.ToString("d MMMM yyyy");

        // The gift card, as on the website: evergreen, the wordmark, how long and who it's from.
        var light = Ui.Hex(0xEEF6F0); var sage = Ui.Hex(0x9FB7A7);
        var top = new Grid();
        top.Children.Add(new Image { Height = 20, HorizontalAlignment = HorizontalAlignment.Left, Source = new SvgImageSource(new Uri("ms-appx:///Assets/Brand/Wordmark-dark.svg")) });
        var tag = new Border { Height = 22, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(11), Background = new SolidColorBrush(Windows.UI.Color.FromArgb(41, 0x4A, 0xDE, 0x80)),
                               HorizontalAlignment = HorizontalAlignment.Right, Child = Ui.Text("Gift", 11, "semibold", Ui.Hex(0x6EE7A0)) };
        top.Children.Add(tag);
        var months = Ui.Text($"{g.Months} months of Pro", 32, "serif", light);
        months.CharacterSpacing = Ui.Tracking(-0.5, 32);
        var from = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 12.5, Foreground = sage };
        from.Inlines.Add(new Run { Text = "From " });
        from.Inlines.Add(new Run { Text = g.From, FontFamily = Ui.Font("GeistSemiBold"), Foreground = light });
        var inner = new Grid();
        inner.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        inner.RowDefinitions.Add(new RowDefinition());
        inner.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        inner.Children.Add(top);
        var bottom = Ui.Column(4, Ui.Text("A Pro pass", 12, "regular", sage), months, from);
        Grid.SetRow(bottom, 2); inner.Children.Add(bottom);
        var giftCard = new Border
        {
            Width = 320, Height = 196, Padding = new Thickness(22), CornerRadius = new CornerRadius(20), Background = Ui.Hex(0x13301F),
            HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 0, 0, 26), Child = inner,
        };

        var title = Ui.Text($"A gift from {g.From}", 30, "serif", Br("Ink"), wrap: true);
        title.CharacterSpacing = Ui.Tracking(-0.5, 30); title.TextAlignment = TextAlignment.Center; title.HorizontalAlignment = HorizontalAlignment.Center;
        var lead = Ui.Text(g.Extended
            ? $"{g.Months} more months of Pro are on your pass. It now runs until {until}."
            : $"Pro is on until {until}: unlimited cloud words, every writing style and the fastest models. Nothing renews.", 13.5, "regular", Br("Muted"), wrap: true);
        lead.TextAlignment = TextAlignment.Center; lead.HorizontalAlignment = HorizontalAlignment.Center; lead.Margin = new Thickness(0, 8, 0, 0);

        var shareLabel = Ui.Row(6, Ui.Icon("hi-download", 14, Br("Ink")), Ui.Text("Share", 13, "semibold", Br("Ink")));
        shareLabel.HorizontalAlignment = HorizontalAlignment.Center;
        var share = new Button { Style = Ui.Style("SecondaryButton"), Content = shareLabel, HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(share, true);
        share.Click += (_, _) => Close(host, dim, 0.14, then: () => { done(); App.Shared.Share(SharePlace.Gift, gift: g); });
        var start = new Button { Style = Ui.Style("PrimaryButton"), Content = "Start talking", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(start, true);
        start.Click += (_, _) => close();
        var buttons = new Grid { ColumnSpacing = 10, Margin = new Thickness(0, 22, 0, 0) };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(start, 1);
        buttons.Children.Add(share); buttons.Children.Add(start);

        var card = new Border
        {
            Width = 420, Padding = new Thickness(32), CornerRadius = new CornerRadius(26), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Column(0, giftCard, title, lead, buttons),
        };
        dim.Children.Add(card);
        SpringIn(card, 0.9f, 24, 0.45, 0.3);
        // The gift card lifts and turns straight: spring(0.7, 0.35) after 0.12 s.
        giftCard.Loaded += (_, _) =>
        {
            start.Focus(FocusState.Programmatic);
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(giftCard);
            v.CenterPoint = new Vector3(160, 98, 0);
            v.RotationAngleInDegrees = -4; v.Scale = new Vector3(0.94f, 0.94f, 1);
            ElementCompositionPreview.SetIsTranslationEnabled(giftCard, true);
            v.Properties.InsertVector3("Translation", new Vector3(0, 18, 0));
            Motion.SpringScalar(giftCard, "RotationAngleInDegrees", 0, 0.7, 0.35, 0.12);
            Motion.Spring(giftCard, "Scale", Vector3.One, 0.7, 0.35, 0.12);
            Motion.Spring(giftCard, "Translation", Vector3.Zero, 0.7, 0.35, 0.12);
        };
    }
}
