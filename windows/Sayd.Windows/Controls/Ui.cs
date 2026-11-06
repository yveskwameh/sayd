using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// Small helpers for screens built in code: theme brushes, fonts, text, and the Mac's DiffText.
internal static class Ui
{
    /// A theme brush (Bg, Ink, Accent...) for the element's own light or dark theme.
    public static Brush Br(string key, FrameworkElement e) => (Brush)ThemeLookup.Brush(key, e);

    /// The same colour at a lower opacity, like Palette.accent.opacity(0.14).
    public static Brush Alpha(string key, FrameworkElement e, double opacity)
    {
        var c = ((SolidColorBrush)Br(key, e)).Color;
        return new SolidColorBrush(Windows.UI.Color.FromArgb((byte)Math.Round(255 * opacity), c.R, c.G, c.B));
    }

    public static Brush White(double opacity = 1) => new SolidColorBrush(Windows.UI.Color.FromArgb((byte)Math.Round(255 * opacity), 255, 255, 255));
    public static Brush Hex(uint rgb) => new SolidColorBrush(Windows.UI.Color.FromArgb(255, (byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb));

    /// An app-wide resource (fonts, styles), looked up in Theme/Sayd.xaml too.
    public static object Res(string key)
    {
        var app = Application.Current.Resources;
        if (app.TryGetValue(key, out var v)) return v;
        foreach (var d in app.MergedDictionaries) if (d.TryGetValue(key, out v)) return v;
        throw new KeyNotFoundException(key);
    }

    /// A page as wide as the space it has, up to `max`, always in the middle (inside a scroll area too).
    public static Panel Centered(FrameworkElement page, double max)
    {
        page.MaxWidth = double.PositiveInfinity;
        page.HorizontalAlignment = HorizontalAlignment.Stretch;
        return new CenterPanel { Max = max, Children = { page } };
    }

    // MARK: Moving a kept element into a new layout

    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<UIElement, DependencyObject> Owners = new();

    /// Takes an element out of whatever holds it. Windows refuses to add an element that still has a parent
    /// ("Element is already the child of another element"), and it doesn't always report that parent itself,
    /// so Sayd remembers where it put each kept element.
    public static void Detach(UIElement child)
    {
        DependencyObject? owner = Owners.TryGetValue(child, out var o) ? o : null;
        owner ??= (child as FrameworkElement)?.Parent ?? Microsoft.UI.Xaml.Media.VisualTreeHelper.GetParent(child);
        switch (owner)
        {
            case Panel p: p.Children.Remove(child); break;
            case ContentControl c when ReferenceEquals(c.Content, child): c.Content = null; break;
            case Border b when ReferenceEquals(b.Child, child): b.Child = null; break;
            case ContentPresenter cp when ReferenceEquals(cp.Content, child): cp.Content = null; break;
        }
        Owners.Remove(child);
    }

    /// Adds an element that lives on between redraws to a new panel.
    public static void Attach(Panel host, UIElement child)
    {
        Detach(child);
        host.Children.Add(child);
        Owners.AddOrUpdate(child, host);
    }

    /// A new scroll area around an element that lives on between redraws.
    public static ScrollViewer ScrollAround(UIElement child)
    {
        Detach(child);
        var sv = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Content = child };
        Owners.AddOrUpdate(child, sv);
        return sv;
    }

    /// Redraws a page when light or dark really changes. Windows can report a theme change in the same moment
    /// a page first draws; a second redraw right then left Settings and History blank in dark mode.
    public static void RebuildOnTheme(FrameworkElement e, Action build)
    {
        ElementTheme? last = null;
        e.Loaded += (_, _) => last = e.ActualTheme;
        e.ActualThemeChanged += (_, _) =>
        {
            if (!e.IsLoaded || e.ActualTheme == last) return;
            last = e.ActualTheme;
            e.DispatcherQueue.TryEnqueue(() => { if (e.IsLoaded) build(); });
        };
    }

    public static FontFamily Font(string key) => (FontFamily)Res(key);
    public static Style Style(string key) => (Style)Res(key);

    /// .font(.geist(size, weight)): weights regular, medium, semibold, bold. serif for Geist Serif.
    public static TextBlock Text(string text, double size, string weight, Brush brush, bool wrap = false)
    {
        string font = weight switch { "medium" => "GeistMedium", "semibold" => "GeistSemiBold", "bold" => "GeistBold", "serif" => "GeistSerif", _ => "Geist" };
        return new TextBlock
        {
            Text = text, FontFamily = Font(font), FontSize = size, Foreground = brush,
            TextWrapping = wrap ? TextWrapping.Wrap : TextWrapping.NoWrap,
            TextTrimming = wrap ? TextTrimming.None : TextTrimming.CharacterEllipsis,
            VerticalAlignment = VerticalAlignment.Center,
        };
    }

    /// .tracking(t) at a font size, as WinUI's CharacterSpacing (thousandths of an em).
    public static int Tracking(double points, double size) => (int)Math.Round(points / size * 1000);

    public static HugeIcon Icon(string name, double size, Brush brush) =>
        new() { Icon = name, Size = size, Foreground = brush, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center };

    /// An icon in a rounded tile, like the 36 pt trophy on the streak card.
    public static Border Tile(string icon, double iconSize, double box, double radius, Brush fill, Brush ink) =>
        new() { Width = box, Height = box, CornerRadius = new CornerRadius(radius), Background = fill, Child = Icon(icon, iconSize, ink) };

    public static StackPanel Row(double spacing, params UIElement[] children)
    {
        var p = new StackPanel { Orientation = Orientation.Horizontal, Spacing = spacing };
        foreach (var c in children) p.Children.Add(c);
        return p;
    }

    public static StackPanel Column(double spacing, params UIElement[] children)
    {
        var p = new StackPanel { Spacing = spacing };
        foreach (var c in children) p.Children.Add(c);
        return p;
    }

    public static Border Hairline(FrameworkElement theme) => new() { Height = 1, Background = Br("Line", theme) };

    /// DiffText: words that didn't make it into what Sayd wrote are struck through in red.
    public static void Diff(TextBlock block, string raw, string cleaned, FrameworkElement theme)
    {
        static string bare(string w) => new(w.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        var kept = new HashSet<string>(System.Text.RegularExpressions.Regex.Split(cleaned.ToLowerInvariant(), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0));
        block.Inlines.Clear();
        foreach (var word in raw.Split(' '))
        {
            var run = new Run { Text = word + " " };
            var b = bare(word);
            if (b.Length > 0 && !kept.Contains(b))
            {
                run.Foreground = Br("WarnText", theme);
                run.TextDecorations = Windows.UI.Text.TextDecorations.Strikethrough;
            }
            block.Inlines.Add(run);
        }
    }

    /// A plain button for things that are their own look (.buttonStyle(.pointer)): the Springy press and the hand.
    public static Button Plain(UIElement content, Action click, string? tip = null)
    {
        var b = new Button { Style = Style("PlainButton"), Content = content, Padding = new Thickness(0) };
        Motion.SetPress(b, true);
        b.Click += (_, _) => click();
        if (tip != null) ToolTipService.SetToolTip(b, tip);
        return b;
    }

    /// The real app icon, or a neutral tile when there isn't one (AppIconView).
    public static FrameworkElement AppIcon(string? exePath, double size, FrameworkElement theme)
    {
        var host = new Grid { Width = size, Height = size };
        var tile = new Border
        {
            CornerRadius = new CornerRadius(size * 0.24), Background = Br("Sunken", theme),
            Child = Icon("hi-laptop", size * 0.55, Br("Muted", theme)),
        };
        host.Children.Add(tile);
        var cached = AppIcons.Cached(exePath);
        if (cached != null) { host.Children.Clear(); host.Children.Add(new Image { Source = cached, Width = size, Height = size }); }
        else if (exePath != null)
        {
            _ = Load();
            async System.Threading.Tasks.Task Load()
            {
                var img = await AppIcons.Get(exePath);
                if (img != null) { host.Children.Clear(); host.Children.Add(new Image { Source = img, Width = size, Height = size }); }
            }
        }
        return host;
    }
}

/// Lays out its one child at min(available width, Max), centred. The page gets all the room it can use, never more.
internal sealed class CenterPanel : Panel
{
    public double Max { get; set; } = 760;

    private double WidthFor(double available) => double.IsInfinity(available) ? Max : Math.Min(Max, available);

    protected override Windows.Foundation.Size MeasureOverride(Windows.Foundation.Size available)
    {
        double w = WidthFor(available.Width);
        double h = 0;
        foreach (var c in Children) { c.Measure(new Windows.Foundation.Size(w, available.Height)); h = Math.Max(h, c.DesiredSize.Height); }
        return new Windows.Foundation.Size(double.IsInfinity(available.Width) ? w : available.Width, h);
    }

    protected override Windows.Foundation.Size ArrangeOverride(Windows.Foundation.Size final)
    {
        double w = WidthFor(final.Width);
        double x = Math.Max(0, (final.Width - w) / 2);
        foreach (var c in Children) c.Arrange(new Windows.Foundation.Rect(x, 0, w, final.Height));
        return final;
    }
}
