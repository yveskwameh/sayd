using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// Any number animated with the Mac's spring curve, frame by frame (for widths and rings, which composition can't animate).
internal static class Tween
{
    public static void Spring(FrameworkElement owner, double from, double to, double duration, double bounce, Action<double> apply, double delay = 0)
    {
        if (Motion.ReducedMotion || Math.Abs(to - from) < 0.0001) { apply(to); return; }
        var (p, seconds) = Motion.CurveFor(duration, bounce);
        var started = DateTime.Now.AddSeconds(delay);
        var timer = owner.DispatcherQueue.CreateTimer();
        timer.Interval = TimeSpan.FromMilliseconds(16);
        Motion.Keep(timer);
        int version = Version(owner) + 1;
        Versions[owner] = version;
        timer.Tick += (_, _) =>
        {
            if (Version(owner) != version) { Motion.Release(timer); return; }
            double t = (DateTime.Now - started).TotalSeconds;
            if (t < 0) { apply(from); return; }
            if (t >= seconds) { apply(to); Motion.Release(timer); return; }
            double i = t / seconds * (p.Length - 1);
            int a = (int)i; double f = i - a;
            double progress = p[a] + (p[Math.Min(a + 1, p.Length - 1)] - p[a]) * f;
            apply(from + (to - from) * progress);
        };
        timer.Start();
    }

    private static readonly Dictionary<FrameworkElement, int> Versions = new();
    private static int Version(FrameworkElement e) => Versions.TryGetValue(e, out var v) ? v : 0;

    /// Width with the spring (Width can't run on the composition layer).
    public static void Width(FrameworkElement e, double to, double duration, double bounce)
    {
        double from = double.IsNaN(e.Width) ? to : e.Width;
        Spring(e, from, to, duration, bounce, w => e.Width = Math.Max(0, w));
    }
}

/// A row of options where one is picked (Segmented), and the header tabs. The picked one has a highlight that slides.
internal sealed class Segments : Grid
{
    private readonly Border indicator;
    private readonly StackPanel items = new() { Orientation = Orientation.Horizontal };
    private readonly List<Button> buttons = new();
    private readonly List<(HugeIcon? icon, TextBlock? label)> parts = new();
    private int selected;
    private readonly Action<int> pick;
    private readonly string onInk, offInk;
    private bool placed;

    /// tabs: the header tabs (no track, 32 tall, Geist 13 medium, icon 16, highlight sunken r9).
    /// Otherwise Segmented: a sunken track r10 with 3 padding, 30 tall items, Geist 12 semibold, icon 15, surface highlight r8 with a soft shadow.
    public Segments(IList<(string? icon, string label, string tip)> options, int selected, Action<int> pick, bool tabs = false)
    {
        this.selected = selected;
        this.pick = pick;
        onInk = "Ink"; offInk = "Muted";
        items.Spacing = 4;
        double height = tabs ? 32 : 30;
        indicator = new Border
        {
            Height = height, CornerRadius = new CornerRadius(tabs ? 9 : 8), HorizontalAlignment = HorizontalAlignment.Left,
            VerticalAlignment = VerticalAlignment.Center, Width = 0,
        };
        if (!tabs)
        {
            Padding = new Thickness(3);
            CornerRadius = new CornerRadius(10);
        }
        Children.Add(indicator);
        Children.Add(items);
        for (int i = 0; i < options.Count; i++)
        {
            var (icon, label, tip) = options[i];
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = tabs ? 7 : 6, VerticalAlignment = VerticalAlignment.Center };
            HugeIcon? ic = icon != null ? new HugeIcon { Icon = icon, Size = tabs ? 16 : 15, VerticalAlignment = VerticalAlignment.Center } : null;
            TextBlock? tx = label.Length > 0 ? new TextBlock { Text = label, FontFamily = Ui.Font(tabs ? "GeistMedium" : "GeistSemiBold"), FontSize = tabs ? 13 : 12, VerticalAlignment = VerticalAlignment.Center } : null;
            if (ic != null) row.Children.Add(ic);
            if (tx != null) row.Children.Add(tx);
            var body = new Border { Height = height, Padding = new Thickness(tabs ? 12 : 10, 0, tabs ? 12 : 10, 0), Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = row };
            int index = i;
            var b = Ui.Plain(body, () => Select(index, true), tip.Length > 0 ? tip : null);
            buttons.Add(b);
            parts.Add((ic, tx));
            items.Children.Add(b);
        }
        Loaded += (_, _) => { Paint(); Place(false); };
        items.SizeChanged += (_, _) => Place(false);
        ActualThemeChanged += (_, _) => Paint();
        tabsLook = tabs;
    }

    private readonly bool tabsLook;

    public void Select(int index, bool fromClick)
    {
        if (index == selected && fromClick) return;
        selected = index;
        Paint();
        Place(true);
        if (fromClick) pick(index);
    }

    private void Paint()
    {
        if (!tabsLook) Background = Ui.Br("Sunken", this);
        indicator.Background = Ui.Br(tabsLook ? "Sunken" : "Surface", this);
        for (int i = 0; i < parts.Count; i++)
        {
            var ink = Ui.Br(i == selected ? onInk : offInk, this);
            if (parts[i].icon is HugeIcon ic) ic.Foreground = ink;
            if (parts[i].label is TextBlock tx) tx.Foreground = ink;
        }
    }

    /// The highlight glides to the picked option: spring(0.4, 0.3) for tabs, snappy(0.25) for Segmented.
    private void Place(bool animate)
    {
        if (selected < 0 || selected >= buttons.Count) { indicator.Opacity = 0; return; }
        var b = buttons[selected];
        if (b.ActualWidth <= 0) return;
        indicator.Opacity = 1;
        double x = b.TransformToVisual(items).TransformPoint(new Windows.Foundation.Point(0, 0)).X;
        ElementCompositionPreview.SetIsTranslationEnabled(indicator, true);
        double d = tabsLook ? 0.4 : 0.25, bounce = tabsLook ? 0.3 : 0.15;
        if (!animate || !placed)
        {
            indicator.Width = b.ActualWidth;
            Motion.VisualOf(indicator).Properties.InsertVector3("Translation", new Vector3((float)x, 0, 0));
            placed = true;
            return;
        }
        Tween.Width(indicator, b.ActualWidth, d, bounce);
        Motion.Spring(indicator, "Translation", new Vector3((float)x, 0, 0), d, bounce);
    }
}

/// A progress ring that fills up when it appears and glides to new values (Ring).
internal sealed class Ring : Grid
{
    private readonly Ellipse track = new();
    private readonly Path arc = new() { StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round };
    private readonly double lineWidth;
    private double shown;
    private double progress;
    private readonly string color;

    public Ring(double size, double progress, string color = "Accent", double lineWidth = 8)
    {
        Width = size; Height = size;
        this.lineWidth = lineWidth; this.color = color; this.progress = progress;
        track.StrokeThickness = lineWidth;
        arc.StrokeThickness = lineWidth;
        Children.Add(track);
        Children.Add(arc);
        Loaded += (_, _) =>
        {
            Paint();
            Tween.Spring(this, 0, this.progress, 0.9, 0.15, Draw, delay: 0.1);
        };
        ActualThemeChanged += (_, _) => Paint();
    }

    public void SetProgress(double value)
    {
        double from = shown;
        progress = value;
        Tween.Spring(this, from, value, 0.6, 0.15, Draw);
    }

    private void Paint()
    {
        track.Stroke = Ui.Br("Sunken", this);
        arc.Stroke = Ui.Br(color, this);
        Draw(shown);
    }

    private void Draw(double value)
    {
        shown = value;
        double v = Math.Clamp(Math.Max(0.001, value), 0, 0.9999);
        double r = (Width - lineWidth) / 2, c = Width / 2;
        double angle = v * 2 * Math.PI;
        var start = new Windows.Foundation.Point(c, c - r);
        var end = new Windows.Foundation.Point(c + r * Math.Sin(angle), c - r * Math.Cos(angle));
        var figure = new PathFigure { StartPoint = start, IsClosed = false };
        figure.Segments.Add(new ArcSegment { Point = end, Size = new Windows.Foundation.Size(r, r), IsLargeArc = angle > Math.PI, SweepDirection = SweepDirection.Clockwise });
        var geo = new PathGeometry();
        geo.Figures.Add(figure);
        arc.Data = geo;
    }
}

/// Small shared pieces.
internal static class Widgets
{
    /// A card: surface, hairline, radius 16, padding 18, lifting a little on hover (Card).
    public static ContentControl Card(UIElement content, double padding = 18, bool hover = true)
    {
        var card = new ContentControl
        {
            Style = Ui.Style("Card"), Content = content, Padding = new Thickness(padding),
            HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Top,
        };
        if (hover) Motion.SetHoverLift(card, true);
        return card;
    }

    /// A rounded box with a fill and an optional hairline.
    public static Border Box(UIElement child, FrameworkElement theme, string fill, double radius, Thickness padding, bool line = false) => new()
    {
        Child = child, Background = Ui.Br(fill, theme), CornerRadius = new CornerRadius(radius), Padding = padding,
        BorderBrush = line ? Ui.Br("Line", theme) : null, BorderThickness = new Thickness(line ? 1 : 0),
    };

    /// A soft highlight behind a row while the pointer is over it, and a 4 pt nudge to the right (HoverRow).
    public static Grid HoverRow(FrameworkElement content, FrameworkElement theme, double radius = 12)
    {
        var bg = new Border { CornerRadius = new CornerRadius(radius), Background = Ui.Br("Sunken", theme), Opacity = 0 };
        var grid = new Grid { Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
        grid.Children.Add(bg);
        grid.Children.Add(content);
        grid.PointerEntered += (_, _) =>
        {
            bg.Background = Ui.Br("Sunken", theme);
            Motion.FadeTo(bg, 1, 0.15);
            ElementCompositionPreview.SetIsTranslationEnabled(content, true);
            Motion.Spring(content, "Translation", new Vector3(4, 0, 0), 0.28, 0.35);
        };
        grid.PointerExited += (_, _) =>
        {
            Motion.FadeTo(bg, 0, 0.15);
            Motion.Spring(content, "Translation", Vector3.Zero, 0.28, 0.35);
        };
        return grid;
    }

    /// A copy button whose icon turns into a tick with a bounce, then back (CopyIconButton).
    public static Button CopyIcon(Func<string> text, FrameworkElement theme, double size = 15)
    {
        var icon = Ui.Icon("hi-copy", size, Ui.Br("Muted", theme));
        var circle = new Border { Width = 28, Height = 28, CornerRadius = new CornerRadius(14), Child = icon, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent) };
        Button? b = null;
        b = Ui.Plain(circle, () =>
        {
            App.Shared.Copy(text());
            icon.Icon = "hi-check"; icon.Foreground = Ui.Br("AccentText", theme); circle.Background = Ui.Br("AccentSoft", theme);
            ToolTipService.SetToolTip(b, "Copied");
            var v = Motion.VisualOf(icon);
            v.CenterPoint = new Vector3((float)size / 2, (float)size / 2, 0);
            Motion.Spring(icon, "Scale", new Vector3(1.2f, 1.2f, 1), 0.35, 0.5);
            Motion.After(circle, 1.4, () =>
            {
                icon.Icon = "hi-copy"; icon.Foreground = Ui.Br("Muted", theme); circle.Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent);
                ToolTipService.SetToolTip(b, "Copy");
                Motion.Spring(icon, "Scale", Vector3.One, 0.3, 0);
            });
        }, "Copy");
        return b;
    }

    /// A thin progress bar (ProgressView with the accent tint): 4 tall.
    public static Grid Bar(double value, FrameworkElement theme, string fill = "Accent", double height = 4)
    {
        var grid = new Grid { Height = height, VerticalAlignment = VerticalAlignment.Center };
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(height / 2), Background = Ui.Br("Sunken", theme) });
        var bar = new Border { CornerRadius = new CornerRadius(height / 2), Background = Ui.Br(fill, theme), HorizontalAlignment = HorizontalAlignment.Left };
        grid.Children.Add(bar);
        grid.SizeChanged += (_, e) => bar.Width = Math.Max(value > 0 ? height : 0, e.NewSize.Width * Math.Clamp(value, 0, 1));
        return grid;
    }

    /// A label with an icon, like "Recent" with the history icon (Label).
    public static StackPanel Label(string icon, string text, FrameworkElement theme, double size = 13, string? iconColor = null, double iconSize = 16) =>
        Ui.Row(8, Ui.Icon(icon, iconSize, Ui.Br(iconColor ?? "Ink", theme)), Ui.Text(text, size, "semibold", Ui.Br("Ink", theme)));

    /// "See all" with an arrow, in the accent text colour.
    public static Button Link(string text, Action go, FrameworkElement theme) =>
        Ui.Plain(Ui.Row(4, Ui.Text(text, 12, "semibold", Ui.Br("AccentText", theme)), Ui.Icon("hi-arrow", 14, Ui.Br("AccentText", theme))), go);

    /// A dashed rounded outline around an empty state.
    public static Grid Empty(FrameworkElement content, FrameworkElement theme)
    {
        var grid = new Grid();
        var outline = new Rectangle { RadiusX = 20, RadiusY = 20, Stroke = Ui.Br("Line", theme), StrokeThickness = 1, StrokeDashArray = new DoubleCollection { 5, 4 } };
        grid.Children.Add(outline);
        content.HorizontalAlignment = HorizontalAlignment.Center;
        content.VerticalAlignment = VerticalAlignment.Center;
        grid.Children.Add(content);
        return grid;
    }

    public static Border Circle(string icon, double iconSize, double box, string fill, string ink, FrameworkElement theme) =>
        new() { Width = box, Height = box, CornerRadius = new CornerRadius(box / 2), Background = Ui.Br(fill, theme), Child = Ui.Icon(icon, iconSize, Ui.Br(ink, theme)) };

    /// Sayd's own confirm dialog: the window dims, a card springs in, Cancel and a clear action. Esc cancels, Enter confirms.
    public static void Confirm(Panel host, string title, string message, string confirmTitle, Action action, string icon = "hi-trash", bool destructive = true)
    {
        var theme = (FrameworkElement)host;
        var dim = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(97, 0, 0, 0)), Opacity = 0 };
        Grid.SetRowSpan(dim, 99); Grid.SetColumnSpan(dim, 99);
        var badge = new Border
        {
            Width = 60, Height = 60, CornerRadius = new CornerRadius(30), HorizontalAlignment = HorizontalAlignment.Center,
            Background = destructive ? Ui.Alpha("Record", theme, 0.12) : Ui.Br("AccentSoft", theme),
            Child = Ui.Icon(icon, 26, Ui.Br(destructive ? "Record" : "AccentText", theme)),
        };
        var t = Ui.Text(title, 28, "serif", Ui.Br("Ink", theme), wrap: true);
        t.CharacterSpacing = Ui.Tracking(-0.5, 28); t.TextAlignment = TextAlignment.Center; t.HorizontalAlignment = HorizontalAlignment.Center;
        var m = Ui.Text(message, 13, "regular", Ui.Br("Muted", theme), wrap: true);
        m.TextAlignment = TextAlignment.Center; m.HorizontalAlignment = HorizontalAlignment.Center;
        void close(bool run)
        {
            Motion.FadeTo(dim, 0, 0.14);
            Motion.After(dim, 0.14, () => { host.Children.Remove(dim); if (run) action(); });
        }
        var cancel = new Button { Style = Ui.Style("SecondaryButton"), Content = "Cancel", HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(cancel, true);
        cancel.Click += (_, _) => close(false);
        var ok = new Button
        {
            Style = Ui.Style("PrimaryButton"), HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = destructive ? Ui.Br("Record", theme) : Ui.Br("Accent", theme),
            Foreground = destructive ? Ui.White() : Ui.Br("OnAccent", theme),
            Content = destructive ? Ui.Row(7, Ui.Icon(icon, 15, Ui.White()), Ui.Text(confirmTitle, 13, "semibold", Ui.White())) : confirmTitle,
        };
        Motion.SetLift(ok, true);
        ok.Click += (_, _) => close(true);
        var buttons = new Grid { ColumnSpacing = 10, Margin = new Thickness(0, 4, 0, 0) };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(ok, 1);
        buttons.Children.Add(cancel); buttons.Children.Add(ok);
        FrameworkElement hint(string key, string label) => Ui.Row(5,
            new Border { Height = 18, Padding = new Thickness(5, 0, 5, 0), CornerRadius = new CornerRadius(5), BorderThickness = new Thickness(1), BorderBrush = Ui.Br("Line", theme), Child = Ui.Text(key, 10, "semibold", Ui.Br("Muted", theme)) },
            Ui.Text(label, 11, "regular", Ui.Br("Muted", theme)));
        var hints = Ui.Row(14, hint("esc", "cancel"), hint("enter", "confirm"));
        hints.HorizontalAlignment = HorizontalAlignment.Center;
        var card = new Border
        {
            Width = 400, Padding = new Thickness(28), CornerRadius = new CornerRadius(24), BorderThickness = new Thickness(1),
            Background = Ui.Br("Surface", theme), BorderBrush = Ui.Br("Line", theme), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Child = Ui.Column(18, badge, Ui.Column(8, t, m), buttons, hints),
        };
        dim.Children.Add(card);
        dim.Tapped += (_, e) => { if (ReferenceEquals(e.OriginalSource, dim)) close(false); };
        dim.KeyDown += (_, e) =>
        {
            if (e.Key == Windows.System.VirtualKey.Escape) { e.Handled = true; close(false); }
            else if (e.Key == Windows.System.VirtualKey.Enter) { e.Handled = true; close(true); }
        };
        host.Children.Add(dim);
        Motion.FadeTo(dim, 1, 0.18);
        // The card springs in: 88% and 24 pt lower, spring(0.42, 0.32). The icon turns in from -25 degrees.
        card.Loaded += (_, _) =>
        {
            ok.Focus(FocusState.Programmatic);
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(card);
            v.CenterPoint = new Vector3((float)card.ActualWidth / 2, (float)card.ActualHeight / 2, 0);
            v.Scale = new Vector3(0.88f, 0.88f, 1);
            ElementCompositionPreview.SetIsTranslationEnabled(card, true);
            v.Properties.InsertVector3("Translation", new Vector3(0, 24, 0));
            Motion.Spring(card, "Scale", Vector3.One, 0.42, 0.32);
            Motion.Spring(card, "Translation", Vector3.Zero, 0.42, 0.32);
            var bv = Motion.VisualOf(badge);
            bv.CenterPoint = new Vector3(30, 30, 0);
            bv.Scale = new Vector3(0.4f, 0.4f, 1);
            bv.RotationAngleInDegrees = -25;
            Motion.Spring(badge, "Scale", Vector3.One, 0.42, 0.32);
            Motion.SpringScalar(badge, "RotationAngleInDegrees", 0, 0.42, 0.32);
        };
    }
}

/// The update card on Home and in the tray panel (UpdateCard): shows once an update is downloaded, or while one
/// downloads if it's important. Accent outline when it matters; one button, Restart to update.
internal static class UpdateCard
{
    /// True when there's something to show.
    public static bool Visible =>
        Updates.Now == Updates.State.Ready || Updates.Required
        || (Updates.Important && Updates.Now == Updates.State.Downloading);

    /// What the card shows, so pages redraw only when it changes (not on every download percent).
    public static string Key => Visible ? $"{Updates.Now}{Updates.Important}{Updates.Required}{Updates.NewVersion}" : "";

    public static FrameworkElement Make(FrameworkElement theme, bool compact = false)
    {
        Brush Br(string k) => Ui.Br(k, theme);
        bool ready = Updates.Now == Updates.State.Ready;
        bool strong = Updates.Important || Updates.Required;
        string title = Updates.Required ? "Update Sayd to keep dictating"
                     : Updates.Important ? (ready ? "Important update ready" : "Getting an important update")
                     : $"Sayd {Updates.NewVersion} is ready";
        string sub = !ready ? $"Downloading, {Updates.Progress}%. It installs in about two seconds once it's here."
                   : Updates.Notes.Length > 0 ? Updates.Notes
                   : "Installs in about two seconds, then Sayd opens again by itself.";

        var tile = Ui.Tile("hi-download", compact ? 15 : 17, compact ? 30 : 36, compact ? 9 : 11, Br(strong ? "Accent" : "AccentSoft"), Br(strong ? "OnAccent" : "AccentText"));
        tile.VerticalAlignment = VerticalAlignment.Top;
        var texts = Ui.Column(3, Ui.Text(title, compact ? 13 : 14, "semibold", Br("Ink")), Ui.Text(sub, compact ? 11.5 : 12, "regular", Br("Muted"), wrap: true));
        texts.VerticalAlignment = VerticalAlignment.Center;

        var grid = new Grid { ColumnSpacing = 12 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.Children.Add(tile);
        Grid.SetColumn(texts, 1); grid.Children.Add(texts);

        UIElement body = grid;
        if (ready)
        {
            var restart = new Button
            {
                Style = Ui.Style("PrimaryButton"), VerticalAlignment = VerticalAlignment.Center,
                Content = Ui.Row(6, Ui.Icon("hi-refresh", 14, Br("OnAccent")), Ui.Text("Restart to update", 13, "semibold", Br("OnAccent"))),
            };
            Motion.SetLift(restart, true);
            restart.Click += (_, _) => Updates.Restart();
            if (compact)
            {
                restart.HorizontalAlignment = HorizontalAlignment.Stretch;
                body = Ui.Column(10, grid, restart);
            }
            else
            {
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                Grid.SetColumn(restart, 2); grid.Children.Add(restart);
            }
        }
        else
        {
            var bar = Widgets.Bar(Updates.Progress / 100.0, theme, height: 4);
            body = Ui.Column(10, grid, bar);
        }

        return new Border
        {
            Padding = new Thickness(compact ? 12 : 16), CornerRadius = new CornerRadius(compact ? 12 : 16), BorderThickness = new Thickness(strong ? 1.5 : 1),
            Background = Br(strong ? "AccentSoft" : "Surface"), BorderBrush = Br(strong ? "Accent" : "Line"),
            Child = body,
        };
    }
}
