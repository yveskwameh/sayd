using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace Sayd;

// Share images, the same designs as ShareImages.swift on the Mac (1ecdd9e, 007aa57, 9f6f6f7, 6f8f67e, d258f34).
// Every image is drawn at its exact pixel size in XAML and saved as a PNG with RenderTargetBitmap.
// Week in brief shares the week's summary and topics (Summaries.cs), and the to-dos only when the person adds them.

internal enum SharePlace { Week, Brief, Streak, Level, Words, Year, Founder, Gift }
internal enum ShareDesign { Sayd, Paper, Big, Receipt }
internal enum ShareBackground { Spoken, Rings, Said, Evergreen }
internal enum ShareSize { Square, Portrait, Story, Wide }

internal sealed record ShareRequest(SharePlace Place, int WeeksAgo = 0, Account.GiftOpened? Gift = null);

internal static class ShareNames
{
    public static string Title(this SharePlace p) => p switch
    {
        SharePlace.Week => "Your week", SharePlace.Brief => "Week in brief", SharePlace.Streak => "Streak", SharePlace.Level => "Level", SharePlace.Words => "Words",
        SharePlace.Year => "Your year", SharePlace.Founder => "Founding member", _ => "Your gift",
    };
    public static string Icon(this SharePlace p) => p switch
    {
        SharePlace.Week => "hi-calendar", SharePlace.Brief => "hi-note", SharePlace.Streak => "hi-fire", SharePlace.Level => "hi-crown", SharePlace.Words => "hi-text",
        SharePlace.Year => "hi-trend", SharePlace.Founder => "hi-award", _ => "hi-gift",
    };
    public static string Detail(this SharePlace p) => p switch
    {
        SharePlace.Week => "Words, speed and fillers this week", SharePlace.Brief => "Your week's summary, in short", SharePlace.Streak => "Days in a row", SharePlace.Level => "Your level and XP",
        SharePlace.Words => "Every word, all time", SharePlace.Year => "The year in words", SharePlace.Founder => "Your founding member card",
        _ => "The gift you opened",
    };
    public static string Short(this ShareDesign d) => d switch { ShareDesign.Sayd => "Sayd", ShareDesign.Paper => "Paper", ShareDesign.Big => "Big number", _ => "Receipt" };
    public static string Short(this ShareBackground b) => b switch { ShareBackground.Spoken => "Spoken", ShareBackground.Rings => "Rings", ShareBackground.Said => "Said", _ => "Plain" };
    public static string Title(this ShareBackground b) => b switch { ShareBackground.Spoken => "Spoken rings", ShareBackground.Rings => "Rings", ShareBackground.Said => "Said", _ => "Evergreen" };
    public static string Title(this ShareSize s) => s switch { ShareSize.Square => "Square", ShareSize.Portrait => "Portrait", ShareSize.Story => "Story", _ => "Wide" };
    public static string Hint(this ShareSize s) => s switch
    {
        ShareSize.Square => "1080 × 1080, feeds and chats", ShareSize.Portrait => "1080 × 1350, Instagram, LinkedIn, X",
        ShareSize.Story => "1080 × 1920, Stories and WhatsApp Status", _ => "1200 × 630, LinkedIn and X links",
    };
    public static (int W, int H) Pixels(this ShareSize s) => s switch
    {
        ShareSize.Square => (1080, 1080), ShareSize.Portrait => (1080, 1350), ShareSize.Story => (1080, 1920), _ => (1200, 630),
    };

    /// Sizes for the card layout, in image pixels (from the approved mockups).
    public sealed record Metrics(double Margin, double Radius, double Pad, double Logo, double Kicker, double Type, double Gap, double StatGap,
                                 double StatPadV, double StatPadH, double StatValue, double StatLabel, double Foot, double Seal, double? CardTop = null);
    public static Metrics M(this ShareSize s) => s switch
    {
        ShareSize.Square => new(80, 40, 56, 40, 24, 80, 48, 14, 20, 24, 38, 22, 22, 250),
        ShareSize.Portrait => new(96, 44, 64, 44, 26, 96, 64, 16, 24, 28, 44, 24, 24, 320),
        ShareSize.Story => new(84, 48, 68, 46, 27, 104, 80, 18, 28, 30, 48, 26, 25, 360, 250),
        _ => new(36, 32, 40, 32, 19, 50, 24, 12, 14, 18, 28, 17, 17, 190),
    };

    public static T Parse<T>(string s, T fallback) where T : struct, Enum => Enum.TryParse<T>(s, true, out var v) ? v : fallback;
}

// MARK: What an image says

internal sealed class ShareContent
{
    public enum Kind { Word, Hero, Filler }
    public sealed record Token(Kind Kind, string Text);

    public string Kicker = "";
    public List<Token> Tokens = new();
    public string Hero = "";
    public string HeroLabel = "";
    public List<(string Value, string Label)> Stats = new();
    public (int Seat, int Total, string Name, string Since)? Founder;
    /// Week in brief: the summary, its topics and (only if added) the to-dos.
    public string? Body;
    public List<string> Chips = new();
    public List<string> Todos = new();

    /// The line as Sayd would write it, without the fillers.
    public string Title => string.Join(" ", Tokens.Where(t => t.Kind != Kind.Filler).Select(t => t.Text));

    private static readonly CultureInfo En = CultureInfo.GetCultureInfo("en-US");

    /// "{O} I saved {P} *2h* *40m* this week": {O} opens the sentence ("so"), {P} is a pause before what matters ("um").
    /// Both come from the person's own most-used fillers when there are any.
    public static List<Token> Line(string template, string opener, string pause) =>
        template.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w =>
            w == "{O}" ? new Token(Kind.Filler, opener)
            : w == "{P}" ? new Token(Kind.Filler, pause)
            : w.StartsWith('*') ? new Token(Kind.Hero, w.Replace("*", ""))
            : new Token(Kind.Word, w)).ToList();

    public static (string Opener, string Pause) Fillers(Stats stats)
    {
        var mine = stats.TopFillers(0).Concat(stats.TopFillers(1)).Select(f => f.Word).ToList();
        var opener = mine.FirstOrDefault(w => w is "so" or "basically" or "actually") ?? "so";
        var pause = mine.FirstOrDefault(w => w is "um" or "uh" or "erm" or "like") ?? "um";
        return (opener, pause);
    }

    public static string FirstName
    {
        get
        {
            var name = (Account.Name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
            return name.Length == 0 ? "My" : $"{name}’s";
        }
    }

    public static string Range(List<DateTime> days) => days.Count == 0 ? "" : $"{days[0].ToString("%d", En)} to {days[^1].ToString("d MMM", En)}";

    /// Big numbers in short (Yves, 9 Nov 2026): 1.2M for millions, 125K from a hundred thousand, otherwise in full.
    public static string ShortNumber(int n)
    {
        if (n >= 1_000_000)
        {
            double m = n / 1_000_000.0;
            return m >= 10 || n % 1_000_000 == 0 ? $"{(int)m}M" : m.ToString("0.0", En) + "M";
        }
        if (n >= 100_000) return $"{n / 1000}K";
        return n.ToString("N0", En);
    }

    // MARK: Places

    public static ShareContent Week(Stats stats, int weeksAgo)
    {
        var w = stats.Summary(weeksAgo); var before = stats.Summary(weeksAgo + 1);
        var (o, p) = Fillers(stats);
        var saved = string.Join(" ", Sayd.Stats.Duration(w.SavedMinutes).Split(' ').Select(x => $"*{x}*"));
        var list = new List<(string, string)>
        {
            (ShortNumber(w.Words), "words spoken"),
            ($"{w.Pace} wpm", w.Pace >= 80 ? $"about {Math.Max(2, w.Pace / 40)}× my typing" : "talking speed"),
            ($"{stats.Streak} {(stats.Streak == 1 ? "day" : "days")}", "streak"),
        };
        if (before.FillersPerMinute > 0 && w.FillersPerMinute < before.FillersPerMinute)
            list.Add(($"{(int)((before.FillersPerMinute - w.FillersPerMinute) / before.FillersPerMinute * 100)}%", "fewer fillers"));
        else list.Add(($"{w.Apps}", w.Apps == 1 ? "app" : "apps"));
        return new ShareContent
        {
            Kicker = $"{FirstName} week · {Range(stats.Week(weeksAgo))}",
            Tokens = Line($"{{O}} I saved {{P}} {saved} {(weeksAgo == 0 ? "this" : "that")} week by talking", o, p),
            Hero = Sayd.Stats.Duration(w.SavedMinutes), HeroLabel = "saved by talking", Stats = list,
        };
    }

    public static ShareContent Brief(WeekSummary s, Stats stats, int weeksAgo, bool todos)
    {
        var (o, p) = Fillers(stats);
        return new ShareContent
        {
            Kicker = $"{FirstName} week in brief · {Range(stats.Week(weeksAgo))}",
            Tokens = Line("{O} This was my week, {P} summed up", o, p),
            Hero = $"{s.Dictations}", HeroLabel = "dictations, summed up by Sayd",
            Body = s.Summary, Chips = s.Topics.Take(4).ToList(), Todos = todos ? s.Todos.Take(3).ToList() : new(),
        };
    }

    public static ShareContent Streak(Stats stats)
    {
        int days = Math.Max(stats.Streak, 1);
        var (o, p) = Fillers(stats);
        var now = DateTime.Now;
        int month = stats.History.Where(e => e.Date.Year == now.Year && e.Date.Month == now.Month).Sum(e => Sayd.Stats.Words(e.Cleaned));
        return new ShareContent
        {
            Kicker = $"{FirstName} streak",
            Tokens = Line($"{{O}} *{days}* {(days == 1 ? "day" : "days")} in a row of {{P}} talking instead of typing", o, p),
            Hero = $"{days}", HeroLabel = "day streak",
            Stats = new() { ($"{stats.BestStreak} days", "best streak"), (ShortNumber(month), "words this month"), ($"Level {stats.Level}", stats.LevelTitle) },
        };
    }

    public static ShareContent Level(Stats stats)
    {
        var (o, p) = Fillers(stats);
        return new ShareContent
        {
            Kicker = $"{FirstName} new level",
            Tokens = Line($"{{O}} I just hit Level *{stats.Level}*, {{P}} {stats.LevelTitle}", o, p),
            Hero = $"{stats.Level}", HeroLabel = stats.LevelTitle,
            Stats = new() { (ShortNumber(stats.Xp), "XP earned"), ($"{stats.Badges.Count(b => b.Earned)}", "badges"), ($"{stats.Summary(0).Pace} wpm", "talking speed") },
        };
    }

    /// Hours saved and days talked across everything in `entries`.
    private static (int Words, int SavedHours, int Days, string? TopApp) Totals(IEnumerable<HistoryEntry> entries)
    {
        int words = 0; double speak = 0;
        var list = entries.ToList();
        foreach (var e in list)
        {
            int n = Sayd.Stats.Words(e.Cleaned);
            words += n;
            speak += (e.SpeakSeconds ?? n / 2.5) / 60;
        }
        double saved = Math.Max(0, words / 40.0 - speak) / 60;
        int days = list.Select(e => e.Date.Date).Distinct().Count();
        var app = list.Where(e => e.AppName != null).GroupBy(e => e.AppName!).OrderByDescending(g => g.Count()).Select(g => g.Key).FirstOrDefault();
        return (words, (int)Math.Round(saved), days, app);
    }

    public static ShareContent Words(Stats stats)
    {
        var t = Totals(stats.History);
        int[] marks = { 1_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000 };
        int reached = marks.LastOrDefault(m => m <= t.Words);
        if (reached == 0) reached = t.Words;
        var (o, p) = Fillers(stats);
        var list = new List<(string, string)> { ($"{t.SavedHours}h", "saved"), ($"{t.Days} days", "of talking") };
        if (t.TopApp is string app) list.Add((app, "where I talk most"));
        return new ShareContent
        {
            Kicker = $"{FirstName} milestone",
            Tokens = Line($"{{O}} That’s *{ShortNumber(reached)}* words I said, {{P}} not typed", o, p),
            Hero = ShortNumber(reached), HeroLabel = "words spoken with Sayd", Stats = list,
        };
    }

    public static ShareContent Year(Stats stats)
    {
        int y = DateTime.Now.Year;
        var entries = stats.History.Where(e => e.Date.Year == y).ToList();
        var t = Totals(entries);
        var best = entries.GroupBy(e => e.Date.Month).Select(g => (Month: g.Key, Words: g.Sum(e => Sayd.Stats.Words(e.Cleaned))))
                          .OrderByDescending(m => m.Words).Select(m => (int?)m.Month).FirstOrDefault();
        var (o, p) = Fillers(stats);
        var list = new List<(string, string)> { ($"{t.SavedHours}h", "saved"), ($"{stats.BestStreak} days", "longest streak") };
        if (t.TopApp is string app) list.Add((app, "top app"));
        if (best is int month) list.Add((En.DateTimeFormat.GetMonthName(month), "best month"));
        return new ShareContent
        {
            Kicker = $"{FirstName} {y} in Sayd",
            Tokens = Line($"{{O}} *{ShortNumber(t.Words)}* words this year, {{P}} said, not typed", o, p),
            Hero = ShortNumber(t.Words), HeroLabel = $"words spoken in {y}", Stats = list,
        };
    }

    public static ShareContent FounderCard(int seat, int total, string name, DateTime? since)
    {
        var sinceText = (since ?? DateTime.Now).ToString("MMMM yyyy", En);
        return new ShareContent
        {
            Kicker = "Founding member card", Tokens = new() { new(Kind.Word, "Founding"), new(Kind.Word, "member") },
            Hero = $"No. {seat}", HeroLabel = $"of {total.ToString("N0", En)} founding members",
            Stats = new() { ("Pro", "for life"), (sinceText, "member since") },
            Founder = (seat, total, name, sinceText),
        };
    }

    public static ShareContent GiftCard(Account.GiftOpened g, Stats stats)
    {
        var (o, p) = Fillers(stats);
        var first = FirstName;
        return new ShareContent
        {
            Kicker = $"A gift for {(first == "My" ? "me" : first[..^2])}",
            Tokens = Line($"{{O}} {g.From} just gave me {{P}} *{g.Months}* months of Sayd Pro", o, p),
            Hero = $"{g.Months}", HeroLabel = $"months of Sayd Pro, from {g.From}",
            Stats = new() { ("Unlimited", "cloud words"), ("Polish", "and Structure"), ("Fastest", "models") },
        };
    }
}

// MARK: Word flow

/// Lays its children out in rows, wrapping like words in a sentence, each row centred on its tallest child.
internal sealed class FlowPanel : Panel
{
    public double Spacing { get; set; }
    public double LineSpacing { get; set; }

    protected override Size MeasureOverride(Size available)
    {
        double width = available.Width, x = 0, y = 0, rowH = 0, maxX = 0;
        foreach (var c in Children)
        {
            c.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
            var s = c.DesiredSize;
            if (x > 0 && x + s.Width > width) { y += rowH + LineSpacing; x = 0; rowH = 0; }
            x += s.Width + Spacing; rowH = Math.Max(rowH, s.Height); maxX = Math.Max(maxX, x - Spacing);
        }
        return new Size(double.IsInfinity(width) ? maxX : Math.Min(maxX, width), y + rowH);
    }

    protected override Size ArrangeOverride(Size final)
    {
        var rows = new List<List<UIElement>> { new() };
        double x = 0;
        foreach (var c in Children)
        {
            var s = c.DesiredSize;
            if (x > 0 && x + s.Width > final.Width) { rows.Add(new()); x = 0; }
            rows[^1].Add(c); x += s.Width + Spacing;
        }
        double y = 0;
        foreach (var row in rows)
        {
            double h = row.Count == 0 ? 0 : row.Max(c => c.DesiredSize.Height);
            double rx = 0;
            foreach (var c in row)
            {
                var s = c.DesiredSize;
                c.Arrange(new Rect(rx, y + (h - s.Height) / 2, s.Width, s.Height));
                rx += s.Width + Spacing;
            }
            y += h + LineSpacing;
        }
        return final;
    }
}

// MARK: The image

internal static class ShareImage
{
    // Colours (SC in ShareImages.swift).
    private const uint Evergreen = 0x13301F, Green = 0x4ADE80, Paper = 0xF4F8F5, Ink = 0x0B110D, Body = 0x1B2A20, Muted = 0x5B6760,
                       Mint = 0xDDF3E5, MintInk = 0x126B3E, LineColour = 0xDCE5DF, Link = 0x14804A, Sage = 0x9FB7A7, Light = 0xEEF6F0;

    /// The footer line on every share image (Yves picked it, 9 Nov 2026). The Mac uses the same words (ShareImage.slogan).
    public const string Slogan = "Easier Sayd than typed";

    private static Brush C(uint rgb, double alpha = 1) =>
        new SolidColorBrush(Windows.UI.Color.FromArgb((byte)Math.Round(255 * alpha), (byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb));

    private static TextBlock T(string text, double size, string font, uint colour, double tracking = 0, bool wrap = false) => new()
    {
        Text = text, FontSize = size, FontFamily = Ui.Font(font), Foreground = C(colour),
        CharacterSpacing = tracking == 0 ? 0 : Ui.Tracking(tracking, size),
        TextWrapping = wrap ? TextWrapping.Wrap : TextWrapping.NoWrap,
    };

    /// A single line that shrinks to fit instead of running past its space (.minimumScaleFactor).
    private static Viewbox Fit(TextBlock t, HorizontalAlignment align = HorizontalAlignment.Left) =>
        new() { Child = t, Stretch = Stretch.Uniform, StretchDirection = StretchDirection.DownOnly, HorizontalAlignment = align };

    // MARK: Pictures that have to load before an image is saved

    private static readonly Dictionary<string, BitmapImage> bitmaps = new();
    private static readonly Dictionary<string, SvgImageSource> svgs = new();
    private static readonly Dictionary<string, TaskCompletionSource> loaded = new();

    private static BitmapImage Bitmap(string file)
    {
        if (bitmaps.TryGetValue(file, out var b)) return b;
        var done = new TaskCompletionSource();
        loaded[file] = done;
        b = new BitmapImage();
        b.ImageOpened += (_, _) => done.TrySetResult();
        b.ImageFailed += (_, _) => done.TrySetResult();
        b.UriSource = new Uri("ms-appx:///Assets/" + file);
        return bitmaps[file] = b;
    }

    private static SvgImageSource Svg(string file)
    {
        if (svgs.TryGetValue(file, out var s)) return s;
        var done = new TaskCompletionSource();
        loaded[file] = done;
        s = new SvgImageSource();
        s.Opened += (_, _) => done.TrySetResult();
        s.OpenFailed += (_, _) => done.TrySetResult();
        s.UriSource = new Uri("ms-appx:///Assets/" + file);
        return svgs[file] = s;
    }

    /// Waits until every picture the images use has loaded, at most two seconds.
    public static Task PicturesReady() => Task.WhenAny(Task.WhenAll(loaded.Values.Select(t => t.Task)), Task.Delay(2000));

    private static Image Wordmark(double height, bool evergreen = false) => new()
    {
        Height = height, Stretch = Stretch.Uniform, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Center,
        Source = Svg(evergreen ? "Brand/Wordmark-evergreen.svg" : "Brand/Wordmark-light.svg"),
    };

    /// The pattern backgrounds are fixed images (Yves, 9 Nov 2026), made once from the brand pattern code and kept in
    /// Assets/Share, 1200 x 1920, so every image uses exactly the same pattern. Each image shows the top-left part it needs.
    public static FrameworkElement Pattern(ShareBackground background, double zoom = 1)
    {
        var g = new Grid { Background = C(background == ShareBackground.Rings ? 0x0E1C14u : Evergreen) };
        string? file = background switch
        {
            ShareBackground.Spoken => "Share/PatternSpoken.png", ShareBackground.Rings => "Share/PatternRings.png",
            ShareBackground.Said => "Share/PatternSaid.png", _ => null,
        };
        if (file != null)
            g.Children.Add(new Image
            {
                Source = Bitmap(file), Width = 1200 * zoom, Height = 1920 * zoom, Stretch = Stretch.Fill,
                HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top,
            });
        return g;
    }

    /// One share image at its exact pixel size.
    public static FrameworkElement Build(ShareContent c, ShareDesign design, ShareBackground background, ShareSize size)
    {
        var (w, h) = size.Pixels();
        FrameworkElement inner = design switch
        {
            ShareDesign.Sayd => SaydCard(c, size, background),
            ShareDesign.Paper => PaperDesign(c, size),
            ShareDesign.Big => BigDesign(c, size),
            _ => ReceiptDesign(c, size),
        };
        var root = new Grid { Width = w, Height = h, RequestedTheme = ElementTheme.Light };
        root.Clip = new RectangleGeometry { Rect = new Rect(0, 0, w, h) };
        root.Children.Add(inner);
        return root;
    }

    // MARK: Pieces

    private static FrameworkElement Blocks(List<ShareContent.Token> tokens, double t)
    {
        var flow = new FlowPanel { Spacing = t * 0.12, LineSpacing = t * 0.16 };
        foreach (var token in tokens)
        {
            if (token.Kind == ShareContent.Kind.Filler)
            {
                double f = t * 0.4;
                var text = T(token.Text, f, "GeistMedium", 0x93A39A);
                text.TextDecorations = Windows.UI.Text.TextDecorations.Strikethrough;
                text.Margin = new Thickness(f * 0.7, f * 0.35, f * 0.7, f * 0.35);
                var outline = new Rectangle { Stroke = C(0xC6D4CB), StrokeThickness = 2, StrokeDashArray = new DoubleCollection { 3, 2.5 } };
                var g = new Grid();
                g.Children.Add(outline); g.Children.Add(text);
                g.SizeChanged += (_, e) => { outline.RadiusX = outline.RadiusY = e.NewSize.Height / 2; };
                flow.Children.Add(g);
            }
            else
            {
                bool hero = token.Kind == ShareContent.Kind.Hero;
                flow.Children.Add(new Border
                {
                    Padding = new Thickness(t * 0.24, t * 0.1, t * 0.24, t * 0.15), CornerRadius = new CornerRadius(t * 0.2),
                    Background = C(hero ? Evergreen : 0xFFFFFF), BorderBrush = hero ? null : C(0xE1EAE4), BorderThickness = new Thickness(hero ? 0 : 2),
                    Child = T(token.Text, t, "GeistSerif", hero ? Green : Ink, -t * 0.025),
                });
            }
        }
        return flow;
    }

    private static FrameworkElement Footer(ShareNames.Metrics m)
    {
        var row = new Grid { Margin = new Thickness(0, m.Pad * 0.4, 0, 0) };
        row.Children.Add(T(Slogan, m.Foot, "GeistMedium", Muted));
        var made = new TextBlock { FontSize = m.Foot, FontFamily = Ui.Font("GeistMedium"), Foreground = C(Muted), HorizontalAlignment = HorizontalAlignment.Right };
        made.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "Made with Sayd · " });
        made.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "getsayd.xyz", FontFamily = Ui.Font("GeistSemiBold"), Foreground = C(Link) });
        row.Children.Add(made);
        var col = new StackPanel { Margin = new Thickness(0, m.Pad * 0.55, 0, 0) };
        col.Children.Add(new Rectangle { Height = 1.5, Fill = C(LineColour) });
        col.Children.Add(row);
        return col;
    }

    private static FrameworkElement StatGrid(List<(string Value, string Label)> stats, ShareNames.Metrics m)
    {
        var g = new Grid { ColumnSpacing = m.StatGap, RowSpacing = m.StatGap };
        g.ColumnDefinitions.Add(new ColumnDefinition()); g.ColumnDefinitions.Add(new ColumnDefinition());
        for (int i = 0; i < stats.Count; i++)
        {
            if (i % 2 == 0) g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var (value, label) = stats[i];
            var tile = new Border
            {
                Padding = new Thickness(m.StatPadH, m.StatPadV, m.StatPadH, m.StatPadV), CornerRadius = new CornerRadius(m.Radius * 0.5), Background = C(Mint),
                Child = new StackPanel { Spacing = 2, Children = { Fit(T(value, m.StatValue, "GeistSemiBold", Ink)), Fit(T(label, m.StatLabel, "Geist", MintInk)) } },
            };
            Grid.SetRow(tile, i / 2); Grid.SetColumn(tile, i % 2);
            if (i % 2 == 0 && i == stats.Count - 1) Grid.SetColumnSpan(tile, 2);
            g.Children.Add(tile);
        }
        return g;
    }

    /// Week in brief on the card: the summary in serif, the topics as chips, and the to-dos when they were added.
    private static FrameworkElement Brief(ShareContent c, ShareNames.Metrics m, bool showTodos = true)
    {
        var col = new StackPanel();
        if (c.Body is string body)
        {
            double size = m.Type * 0.34;
            var t = T(body, size, "GeistSerif", Body, wrap: true);
            t.LineHeight = size * 1.2 + m.Type * 0.1;
            col.Children.Add(t);
        }
        if (c.Chips.Count > 0)
        {
            var flow = new FlowPanel { Spacing = 10, LineSpacing = 10, Margin = new Thickness(0, 20, 0, 0) };
            foreach (var chip in c.Chips)
                flow.Children.Add(new Border
                {
                    Padding = new Thickness(m.StatLabel * 0.9, m.StatLabel * 0.55, m.StatLabel * 0.9, m.StatLabel * 0.55), CornerRadius = new CornerRadius(999),
                    Background = C(Mint), Child = T(chip, m.StatLabel, "GeistSemiBold", MintInk),
                });
            col.Children.Add(flow);
        }
        if (showTodos && c.Todos.Count > 0)
        {
            var list = new StackPanel { Spacing = 10, Margin = new Thickness(0, m.Gap * 0.5, 0, 0) };
            list.Children.Add(T("I SAID I’D", m.StatLabel * 0.85, "GeistSemiBold", Muted, 1.5));
            foreach (var todo in c.Todos)
            {
                double box = m.StatLabel * 0.9;
                var text = T(todo, m.StatLabel * 1.1, "Geist", Ink);
                text.TextTrimming = TextTrimming.CharacterEllipsis;
                text.VerticalAlignment = VerticalAlignment.Center;
                list.Children.Add(new StackPanel
                {
                    Orientation = Orientation.Horizontal, Spacing = 14,
                    Children = { new Rectangle { Width = box, Height = box, RadiusX = 5, RadiusY = 5, Stroke = C(Sage), StrokeThickness = 2, VerticalAlignment = VerticalAlignment.Center }, text },
                });
            }
            col.Children.Add(list);
        }
        return col;
    }

    private static FrameworkElement Seal(int seat, int total, double d)
    {
        var g = new Grid { Width = d, Height = d };
        g.Children.Add(new Ellipse { Fill = C(Evergreen) });
        g.Children.Add(new Ellipse { Stroke = C(Green, 0.55), StrokeThickness = 2, Margin = new Thickness(d * 0.056) });
        g.Children.Add(new Ellipse { Stroke = C(Green, 0.3), StrokeThickness = 2, Margin = new Thickness(d * 0.118) });
        var no = T("NO.", d * 0.07, "GeistSemiBold", Green, d * 0.008);
        var n = T($"{seat}", d * 0.26, "GeistSerif", Light);
        var of = T($"OF {total.ToString("N0", CultureInfo.GetCultureInfo("en-US"))}", d * 0.07, "GeistSemiBold", Sage, d * 0.008);
        foreach (var x in new[] { no, n, of }) x.HorizontalAlignment = HorizontalAlignment.Center;
        g.Children.Add(new StackPanel { Spacing = d * 0.02, VerticalAlignment = VerticalAlignment.Center, Children = { no, n, of } });
        return g;
    }

    private static Grid Columns(double spacing, VerticalAlignment align, params FrameworkElement[] items)
    {
        var g = new Grid { ColumnSpacing = spacing };
        for (int i = 0; i < items.Length; i++)
        {
            g.ColumnDefinitions.Add(new ColumnDefinition());
            items[i].VerticalAlignment = align;
            Grid.SetColumn(items[i], i);
            g.Children.Add(items[i]);
        }
        return g;
    }

    // MARK: Sayd (the default): pattern background, light card on top

    private static FrameworkElement SaydCard(ShareContent c, ShareSize size, ShareBackground background)
    {
        var m = size.M();
        var root = new Grid();
        root.Children.Add(Pattern(background));

        var header = new Grid();
        header.Children.Add(Wordmark(m.Logo));
        var kicker = T(c.Kicker, m.Kicker, "GeistMedium", Muted);
        kicker.HorizontalAlignment = HorizontalAlignment.Right; kicker.VerticalAlignment = VerticalAlignment.Center;
        header.Children.Add(kicker);

        var body = new Grid();
        body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        body.RowDefinitions.Add(new RowDefinition());
        body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        body.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        body.Children.Add(header);

        FrameworkElement main;
        if (c.Founder is { } f) main = FounderBody(f, m, size);
        else if (size == ShareSize.Wide)
        {
            var row = Columns(40, VerticalAlignment.Bottom, Blocks(c.Tokens, m.Type), c.Body != null ? Brief(c, m, showTodos: false) : StatGrid(c.Stats, m));
            row.VerticalAlignment = VerticalAlignment.Bottom;
            row.Margin = new Thickness(0, m.Gap, 0, 0);
            main = row;
        }
        else if (c.Body != null)
        {
            var blocks = Blocks(c.Tokens, m.Type);
            var brief = Brief(c, m);
            brief.Margin = new Thickness(0, m.Gap * 0.6, 0, 0);
            main = new StackPanel { Margin = new Thickness(0, m.Gap, 0, 0), VerticalAlignment = VerticalAlignment.Top, Children = { blocks, brief } };
        }
        else
        {
            var blocks = Blocks(c.Tokens, m.Type);
            blocks.Margin = new Thickness(0, m.Gap, 0, 0);
            blocks.VerticalAlignment = VerticalAlignment.Top;
            var grid = StatGrid(c.Stats, m);
            grid.Margin = new Thickness(0, m.Gap * 0.5, 0, 0);
            Grid.SetRow(grid, 2);
            body.Children.Add(grid);
            main = blocks;
        }
        Grid.SetRow(main, 1);
        body.Children.Add(main);
        var foot = Footer(m);
        Grid.SetRow(foot, 3);
        body.Children.Add(foot);

        double top = m.CardTop ?? m.Margin;
        root.Children.Add(new Border
        {
            Margin = new Thickness(m.Margin, top, m.Margin, top), CornerRadius = new CornerRadius(m.Radius), Background = C(Paper),
            Padding = new Thickness(m.Pad, m.Pad, m.Pad, m.Pad * 0.6), Child = body,
        });
        return root;
    }

    private static FrameworkElement FounderBody((int Seat, int Total, string Name, string Since) f, ShareNames.Metrics m, ShareSize size)
    {
        bool wide = size == ShareSize.Wide;
        var title = T("Founding member", m.Type * 1.15, "GeistSerif", Ink, -m.Type * 0.03, wrap: true);
        title.TextAlignment = wide ? TextAlignment.Left : TextAlignment.Center;
        var pill = new Border
        {
            Padding = new Thickness(m.StatValue * 0.8, m.StatValue * 0.4, m.StatValue * 0.8, m.StatValue * 0.4), CornerRadius = new CornerRadius(999), Background = C(Mint),
            Margin = new Thickness(0, 22, 0, 0), Child = T($"{f.Seat} of {f.Total.ToString("N0", CultureInfo.GetCultureInfo("en-US"))} founding members", m.StatValue * 0.8, "GeistSemiBold", MintInk),
        };
        var line = new TextBlock { FontSize = m.Kicker, FontFamily = Ui.Font("GeistMedium"), Foreground = C(Muted), Margin = new Thickness(0, 24, 0, 0) };
        if (f.Name.Length > 0) line.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = f.Name, FontFamily = Ui.Font("GeistSemiBold"), Foreground = C(Ink) });
        line.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = $"{(f.Name.Length > 0 ? " · " : "")}Pro for life · since {f.Since}" });
        var align = wide ? HorizontalAlignment.Left : HorizontalAlignment.Center;
        title.HorizontalAlignment = pill.HorizontalAlignment = line.HorizontalAlignment = align;
        var text = new StackPanel { Children = { title, pill, line }, VerticalAlignment = VerticalAlignment.Center };
        var seal = Seal(f.Seat, f.Total, m.Seal);
        if (wide)
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 48, VerticalAlignment = VerticalAlignment.Center, Children = { seal, text } };
            return row;
        }
        seal.HorizontalAlignment = HorizontalAlignment.Center;
        return new StackPanel { Spacing = m.Gap, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Center, Children = { seal, text } };
    }

    // MARK: Paper: light and editorial, a big serif line and numbers on hairlines

    private static FrameworkElement PaperDesign(ShareContent c, ShareSize size)
    {
        var m = size.M();
        bool wide = size == ShareSize.Wide;
        string title = c.Founder != null ? $"Founding member, {c.Hero}" : c.Title;
        double pad = wide ? 52 : size == ShareSize.Square ? 76 : 84;
        double extra = size == ShareSize.Story ? 170 : 0;

        var g = new Grid { Background = C(Paper), Padding = new Thickness(pad, pad + extra, pad, pad + extra) };
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        g.RowDefinitions.Add(new RowDefinition());
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

        var header = new Grid { Margin = new Thickness(0, 0, 0, 22) };
        header.Children.Add(Wordmark(m.Logo));
        var kicker = T(c.Kicker, m.Kicker, "GeistMedium", Muted);
        kicker.HorizontalAlignment = HorizontalAlignment.Right; kicker.VerticalAlignment = VerticalAlignment.Center;
        header.Children.Add(kicker);
        g.Children.Add(header);
        var rule = new Rectangle { Height = 2, Fill = C(Ink) };
        Grid.SetRow(rule, 1); g.Children.Add(rule);

        var heading = T(title, m.Type * (wide ? 1.2 : 1.3), "GeistSerif", Ink, -m.Type * 0.035, wrap: true);
        var rows = new StackPanel();
        if (c.Body is string brief)
        {
            rows.Spacing = 16;
            rows.Children.Add(T(brief, m.StatLabel * 1.3, "Geist", Body, wrap: true));
            rows.Children.Add(T(string.Join("  ·  ", c.Chips), m.StatLabel, "GeistSemiBold", Link, wrap: true));
        }
        else foreach (var (value, label) in c.Stats)
        {
            rows.Children.Add(new Rectangle { Height = 1.5, Fill = C(0xCFDAD3) });
            var r = new Grid { Padding = new Thickness(0, wide ? 10 : 18, 0, wide ? 10 : 18) };
            var v = T(value, m.StatValue * 1.25, "GeistSerif", Ink);
            var l = T(label, m.StatLabel, "GeistMedium", Muted);
            l.HorizontalAlignment = HorizontalAlignment.Right; l.VerticalAlignment = VerticalAlignment.Center;
            r.Children.Add(v); r.Children.Add(l);
            rows.Children.Add(r);
        }
        FrameworkElement main;
        if (wide)
        {
            var both = Columns(56, VerticalAlignment.Bottom, heading, rows);
            both.VerticalAlignment = VerticalAlignment.Bottom;
            main = both;
        }
        else
        {
            var inner = new Grid();
            inner.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            inner.RowDefinitions.Add(new RowDefinition());
            inner.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            heading.Margin = new Thickness(0, m.Gap, 0, 0);
            inner.Children.Add(heading);
            rows.Margin = new Thickness(0, m.Gap * 0.5, 0, 0);
            Grid.SetRow(rows, 2); inner.Children.Add(rows);
            main = inner;
        }
        Grid.SetRow(main, 2); g.Children.Add(main);

        var foot = new Grid { Margin = new Thickness(0, 26, 0, 0) };
        foot.Children.Add(T(Slogan, m.Foot, "GeistMedium", Muted));
        var site = T("getsayd.xyz", m.Foot, "GeistSemiBold", Link);
        site.HorizontalAlignment = HorizontalAlignment.Right;
        foot.Children.Add(site);
        Grid.SetRow(foot, 3); g.Children.Add(foot);
        return g;
    }

    // MARK: Big number: one number fills the frame, evergreen on Sayd green

    private static FrameworkElement BigDesign(ShareContent c, ShareSize size)
    {
        var m = size.M();
        bool wide = size == ShareSize.Wide;
        double b = size switch { ShareSize.Square => 420, ShareSize.Portrait => 520, ShareSize.Story => 560, _ => 300 };
        int n = c.Hero.Length;
        double numberSize = b * (n <= 2 ? 1 : n <= 4 ? 0.72 : n <= 6 ? 0.5 : 0.4);
        double pad = wide ? 46 : size == ShareSize.Square ? 70 : 80;
        double extra = size == ShareSize.Story ? 170 : 0;
        const uint dark = 0x0B2416;

        var g = new Grid { Background = C(Green), Padding = new Thickness(pad, pad + extra, pad, pad + extra) };
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        g.RowDefinitions.Add(new RowDefinition());
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

        // One colour, so the green "d" doesn't vanish on the green ground.
        var header = new Grid();
        header.Children.Add(Wordmark(m.Logo, evergreen: true));
        var kicker = T(c.Kicker, m.Kicker, "GeistSemiBold", dark);
        kicker.HorizontalAlignment = HorizontalAlignment.Right; kicker.VerticalAlignment = VerticalAlignment.Center;
        header.Children.Add(kicker);
        g.Children.Add(header);

        var number = Fit(T(c.Hero, numberSize, "GeistSerif", Evergreen, -numberSize * 0.06));
        var tiles = new Grid { ColumnSpacing = 12, Margin = new Thickness(0, wide ? 18 : 30, 0, 0) };
        var stats = c.Stats.Take(4).ToList();
        for (int i = 0; i < stats.Count; i++)
        {
            tiles.ColumnDefinitions.Add(new ColumnDefinition());
            var tile = new Border
            {
                Padding = new Thickness(18, 14, 18, 14), CornerRadius = new CornerRadius(18), Background = C(Evergreen),
                Child = new StackPanel { Spacing = 2, Children = { Fit(T(stats[i].Value, m.StatValue * 0.75, "GeistSemiBold", Light)), Fit(T(stats[i].Label, m.StatLabel * 0.85, "Geist", Sage)) } },
            };
            Grid.SetColumn(tile, i); tiles.Children.Add(tile);
        }
        var detail = new StackPanel { Children = { T(c.HeroLabel, m.Kicker * 1.6, "GeistMedium", dark), tiles } };
        if (wide)
        {
            var row = new Grid { ColumnSpacing = 44 };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition());
            number.VerticalAlignment = detail.VerticalAlignment = VerticalAlignment.Bottom;
            number.MaxWidth = 520;
            Grid.SetColumn(detail, 1);
            row.Children.Add(number); row.Children.Add(detail);
            Grid.SetRow(row, 2); g.Children.Add(row);
        }
        else
        {
            number.VerticalAlignment = VerticalAlignment.Bottom;
            Grid.SetRow(number, 1); g.Children.Add(number);
            detail.Margin = new Thickness(0, 14, 0, 0);
            Grid.SetRow(detail, 2); g.Children.Add(detail);
        }
        var foot = new Grid { Margin = new Thickness(0, 26, 0, 0) };
        foot.Children.Add(T(Slogan, m.Foot, "GeistSemiBold", dark));
        var site = T("getsayd.xyz", m.Foot, "GeistSemiBold", dark);
        site.HorizontalAlignment = HorizontalAlignment.Right;
        foot.Children.Add(site);
        Grid.SetRow(foot, 3); g.Children.Add(foot);
        return g;
    }

    // MARK: Receipt: a paper receipt on mint, with a sound wave where the barcode would be

    private static FrameworkElement ReceiptDesign(ShareContent c, ShareSize size)
    {
        bool wide = size == ShareSize.Wide;
        double w = size switch { ShareSize.Square => 740, ShareSize.Portrait => 760, ShareSize.Story => 800, _ => 980 };
        double s = wide ? 0.75 : 1;
        double inner = w - 2 * 56 * s;
        var parts = c.Kicker.Split(" · ");

        FrameworkElement dashes()
        {
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6, Height = 2, Margin = new Thickness(0, 22 * s, 0, 22 * s) };
            for (int i = 0; i < (int)(inner / 14); i++) row.Children.Add(new Rectangle { Width = 8, Height = 2, Fill = C(0xCFDAD3) });
            return row;
        }
        TextBlock centered(TextBlock t) { t.HorizontalAlignment = HorizontalAlignment.Center; return t; }

        var paper = new StackPanel { Width = w, Padding = new Thickness(56 * s), Background = C(0xFFFFFF) };
        var mark = Wordmark(34 * s); mark.HorizontalAlignment = HorizontalAlignment.Center;
        paper.Children.Add(mark);
        var k1 = centered(T(parts[0].ToUpperInvariant(), 19 * s, "GeistSemiBold", Ink, 2.5)); k1.Margin = new Thickness(0, 16, 0, 0);
        var k2 = centered(T(parts.Length > 1 ? parts[1] : "getsayd.xyz", 18 * s, "Geist", Muted)); k2.Margin = new Thickness(0, 6, 0, 0);
        paper.Children.Add(k1); paper.Children.Add(k2);
        paper.Children.Add(dashes());
        var lines = c.Body != null ? c.Chips.Select(chip => (Value: "✓", Label: chip)).ToList() : c.Stats.Select(x => (x.Value, x.Label)).ToList();
        foreach (var (value, label) in lines)
        {
            var r = new Grid { Padding = new Thickness(0, 8 * s, 0, 8 * s) };
            r.Children.Add(T(label.ToUpperInvariant(), 24 * s, "GeistMedium", Ink, 1));
            var v = T(value.ToUpperInvariant(), 24 * s, "GeistBold", Ink);
            v.HorizontalAlignment = HorizontalAlignment.Right;
            r.Children.Add(v);
            paper.Children.Add(r);
        }
        paper.Children.Add(dashes());
        var total = new Grid();
        var tl = T(c.Body != null ? "DICTATIONS" : "TOTAL", 22 * s, "GeistBold", Ink, 2); tl.VerticalAlignment = VerticalAlignment.Bottom; tl.Margin = new Thickness(0, 0, 0, 12 * s);
        var tv = T(c.Hero, 68 * s, "GeistSerif", Ink); tv.HorizontalAlignment = HorizontalAlignment.Right;
        total.Children.Add(tl); total.Children.Add(tv);
        paper.Children.Add(total);
        var hl = T(c.HeroLabel, 18 * s, "Geist", Muted); hl.HorizontalAlignment = HorizontalAlignment.Right;
        paper.Children.Add(hl);
        paper.Children.Add(dashes());

        // The wave: the same seeded heights as the Mac, so both draw the same picture.
        uint seed = 7;
        double next() { seed = unchecked(seed * 1664525u + 1013904223u); return seed / 4294967296.0; }
        var wave = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4 * s, Height = 90 * s, HorizontalAlignment = HorizontalAlignment.Center };
        for (int i = 0; i < 46; i++)
        {
            double hgt = 14 + Math.Abs(Math.Sin(i * 0.45)) * 40 + next() * 16;
            wave.Children.Add(new Rectangle { Width = 6 * s, Height = hgt * s * 1.4, RadiusX = 3, RadiusY = 3, Fill = C(Evergreen), VerticalAlignment = VerticalAlignment.Center });
        }
        paper.Children.Add(wave);
        var thanks = centered(T("THANK YOU FOR TALKING · GETSAYD.XYZ", 17 * s, "GeistSemiBold", Muted, 2)); thanks.Margin = new Thickness(0, 16, 0, 0);
        paper.Children.Add(thanks);

        double scale = wide ? 0.62 : 1;
        paper.HorizontalAlignment = HorizontalAlignment.Center; paper.VerticalAlignment = VerticalAlignment.Center;
        paper.RenderTransformOrigin = new Point(0.5, 0.5);
        paper.RenderTransform = new CompositeTransform { Rotation = wide ? -1 : -1.5, ScaleX = scale, ScaleY = scale };
        var g = new Grid { Background = C(0xDDF3E5) };
        g.Children.Add(paper);
        return g;
    }

    // MARK: Saving

    /// A PNG of `element` (already in the window, at its full size) at exactly w x h pixels.
    public static async Task<byte[]?> Png(FrameworkElement element, int w, int h)
    {
        try
        {
            await PicturesReady();
            await Task.Delay(80);
            var rtb = new RenderTargetBitmap();
            await rtb.RenderAsync(element, w, h);
            var pixels = (await rtb.GetPixelsAsync()).ToArray();
            using var stream = new InMemoryRandomAccessStream();
            var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, stream);
            encoder.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied, (uint)rtb.PixelWidth, (uint)rtb.PixelHeight, 96, 96, pixels);
            if (rtb.PixelWidth != w || rtb.PixelHeight != h)
            {
                encoder.BitmapTransform.ScaledWidth = (uint)w;
                encoder.BitmapTransform.ScaledHeight = (uint)h;
                encoder.BitmapTransform.InterpolationMode = BitmapInterpolationMode.Fant;
            }
            await encoder.FlushAsync();
            var bytes = new byte[stream.Size];
            stream.Seek(0);
            await stream.ReadAsync(bytes.AsBuffer(), (uint)bytes.Length, InputStreamOptions.None);
            return bytes;
        }
        catch (Exception e) { App.Log(e); return null; }
    }
}
