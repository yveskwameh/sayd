using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Composition;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// A drawn PC keyboard for choosing the talk key (KeyboardPicker.swift).
///
/// The talk key is lit green and named in words. "Record a new one" listens for any key or combination.
/// While you hold a modifier, keys already taken with it (by Windows, another app, or because they'd type) get a red dot.
/// When you let go, Sayd says whether it's free before you save it.
internal sealed class KeyboardPicker : UserControl
{
    private enum Look { Plain, Chosen, Held, Good, Bad }
    private enum Phase { Idle, Recording, Result }

    /// Raised the first time the talk key is pressed, or when a new one is saved.
    public event Action? Tested;

    private readonly double unit;
    private const double Gap = 5;
    private readonly StackPanel rootPanel = new() { Spacing = 16, HorizontalAlignment = HorizontalAlignment.Center };
    private readonly StackPanel rows = new() { Spacing = Gap };
    private readonly ContentControl footer = new() { HorizontalAlignment = HorizontalAlignment.Center, IsTabStop = false };
    private readonly Dictionary<ushort, KeyView> keys = new();

    private Phase phase = Phase.Idle;
    private readonly HashSet<ushort> held = new();
    private HashSet<ushort> taken = new();
    private TalkCombo live = new();
    private TalkCombo peak = new();
    private ushort? mainKey;
    private HashSet<ushort> lastTakenFor = new();
    private TalkCombo? candidate;
    private KeyVerdict? verdict;
    private bool recordingThroughHook;

    public KeyboardPicker(double unit = 36)
    {
        this.unit = unit;
        IsTabStop = false;
        var board = new Border { Padding = new Thickness(12), CornerRadius = new CornerRadius(18), BorderThickness = new Thickness(1), Child = rows };
        rootPanel.Children.Add(board);
        rootPanel.Children.Add(footer);
        Content = rootPanel;
        Loaded += (_, _) =>
        {
            BuildKeys();
            board.Background = Br("Sunken"); board.BorderBrush = Br("Line");
            App.Shared.KeySeen += OnKeySeen;
            App.Shared.Changed += OnAppChanged;
            Paint();
        };
        Unloaded += (_, _) => { App.Shared.KeySeen -= OnKeySeen; App.Shared.Changed -= OnAppChanged; Cancel(); };
        ActualThemeChanged += (_, _) => { board.Background = Br("Sunken"); board.BorderBrush = Br("Line"); Paint(); };
    }

    private Brush Br(string key) => Ui.Br(key, this);

    /// Keys are sized so every row ends at the same place: a key u units wide also spans the gaps it covers.
    private double KeyWidth(double u) => u * unit + (u - 1) * Gap;

    // MARK: The drawing

    private sealed class KeyView
    {
        public Button Button = null!;
        public Border Face = null!, Drop = null!, Dot = null!;
        public TextBlock? Glyph, Word;
        public Panel? Logo;
        public Grid Holder = null!;
        public bool Down;
        public bool Small;
    }

    private void BuildKeys()
    {
        if (rows.Children.Count > 0) return;
        for (int r = 0; r < KeyNames.Layout.Length; r++)
        {
            bool shortRow = r == 0;
            double h = shortRow ? Math.Round(unit * 0.62) : unit;
            var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = Gap };
            foreach (var cell in KeyNames.Layout[r])
            {
                if (cell.Code == KeyNames.ArrowsCode) { row.Children.Add(Arrows(KeyWidth(cell.Units), h)); continue; }
                row.Children.Add(KeyCell(cell, KeyWidth(cell.Units), h, shortRow));
            }
            rows.Children.Add(row);
        }
    }

    private FrameworkElement KeyCell(KeyNames.Cell cell, double w, double h, bool shortRow, double radius = 7)
    {
        var view = new KeyView();
        bool wordy = cell.Word.Length > 0;
        var holder = new Grid { Width = w, Height = h };
        view.Drop = new Border { CornerRadius = new CornerRadius(radius), Margin = new Thickness(0, 2, 0, -2) };
        view.Face = new Border { CornerRadius = new CornerRadius(radius) };
        var inner = new Grid { Padding = new Thickness(wordy ? 5 : 2, shortRow ? 2 : 5, wordy ? 5 : 2, shortRow ? 2 : 5) };
        if (cell.Logo)
        {
            // The Windows logo: four small squares.
            var logo = new Grid { Width = unit * 0.3, Height = unit * 0.3, ColumnSpacing = 1.2, RowSpacing = 1.2, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            logo.ColumnDefinitions.Add(new ColumnDefinition()); logo.ColumnDefinitions.Add(new ColumnDefinition());
            logo.RowDefinitions.Add(new RowDefinition()); logo.RowDefinitions.Add(new RowDefinition());
            for (int i = 0; i < 4; i++) { var sq = new Rectangle(); Grid.SetColumn(sq, i % 2); Grid.SetRow(sq, i / 2); logo.Children.Add(sq); }
            view.Logo = logo;
            inner.Children.Add(logo);
        }
        if (cell.Glyph.Length > 0)
        {
            view.Glyph = Ui.Text(cell.Glyph, wordy ? unit * 0.3 : unit * 0.34, "semibold", Br("Ink"));
            view.Glyph.HorizontalAlignment = wordy ? (cell.Right ? HorizontalAlignment.Right : HorizontalAlignment.Left) : HorizontalAlignment.Center;
            view.Glyph.VerticalAlignment = wordy ? VerticalAlignment.Top : VerticalAlignment.Center;
            inner.Children.Add(view.Glyph);
        }
        if (wordy)
        {
            view.Word = Ui.Text(cell.Word, Math.Max(8, unit * 0.22), "medium", Br("Muted"));
            view.Word.HorizontalAlignment = cell.Right ? HorizontalAlignment.Right : HorizontalAlignment.Left;
            view.Word.VerticalAlignment = VerticalAlignment.Bottom;
            inner.Children.Add(view.Word);
        }
        view.Face.Child = inner;
        view.Dot = new Border { Width = 6, Height = 6, CornerRadius = new CornerRadius(3), Margin = new Thickness(4), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Visibility = Visibility.Collapsed };
        holder.Children.Add(view.Drop);
        holder.Children.Add(view.Face);
        holder.Children.Add(view.Dot);
        view.Holder = holder;

        if (cell.Code is int code && code >= 0)
        {
            var vk = (ushort)code;
            view.Button = Ui.Plain(holder, () => TryKey(vk), KeyNames.SidedName(vk));
            keys[vk] = view;
            return view.Button;
        }
        // fn: drawn, but Windows never sees it.
        view.Button = Ui.Plain(holder, () => { }, "fn is handled by the keyboard itself, so Windows can't use it");
        view.Button.IsEnabled = false;
        return view.Button;
    }

    private FrameworkElement Arrows(double w, double h)
    {
        double kw = (w - 2 * 4) / 3, kh = (h - 4) / 2;
        FrameworkElement small(string label, ushort code)
        {
            var cell = new KeyNames.Cell(code, label, "", 1);
            var view = new KeyView { Small = true };
            var holder = new Grid { Width = kw, Height = kh };
            view.Drop = new Border { Visibility = Visibility.Collapsed };
            view.Face = new Border { CornerRadius = new CornerRadius(5), BorderThickness = new Thickness(1) };
            view.Glyph = Ui.Text(label, 8, "regular", Br("Muted"));
            view.Glyph.HorizontalAlignment = HorizontalAlignment.Center;
            view.Face.Child = view.Glyph;
            view.Dot = new Border { Width = 4, Height = 4, CornerRadius = new CornerRadius(2), Margin = new Thickness(2), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top, Visibility = Visibility.Collapsed };
            holder.Children.Add(view.Face); holder.Children.Add(view.Dot);
            view.Holder = holder;
            view.Button = Ui.Plain(holder, () => TryKey(code), KeyNames.Name(code));
            keys[code] = view;
            return view.Button;
        }
        var upDown = new StackPanel { Spacing = 4, VerticalAlignment = VerticalAlignment.Bottom, Children = { small("▲", KeyNames.Up), small("▼", KeyNames.Down) } };
        var left = small("◀", KeyNames.Left); left.VerticalAlignment = VerticalAlignment.Bottom;
        var right = small("▶", KeyNames.Right); right.VerticalAlignment = VerticalAlignment.Bottom;
        return new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4, Width = w, Height = h, VerticalAlignment = VerticalAlignment.Bottom, Children = { left, upDown, right } };
    }

    private Look LookOf(ushort code)
    {
        var talk = App.Shared.TalkCombo;
        switch (phase)
        {
            case Phase.Idle:
                if (held.Contains(code) || (App.Shared.TalkKeyDown && talk.AllCodes.Contains(code))) return Look.Held;
                return talk.AllCodes.Contains(code) ? Look.Chosen : Look.Plain;
            case Phase.Recording:
                return held.Contains(code) ? Look.Held : Look.Plain;
            default:
                if (candidate == null || !candidate.AllCodes.Contains(code)) return Look.Plain;
                return verdict!.IsFree ? Look.Good : Look.Bad;
        }
    }

    private void Paint()
    {
        if (keys.Count == 0) return;
        foreach (var (code, view) in keys)
        {
            var l = LookOf(code);
            bool down = l is Look.Held or Look.Good or Look.Bad;
            string fill = l switch { Look.Chosen => "Accent", Look.Held or Look.Good => "AccentSoft", Look.Bad => "WarnBg", _ => "Surface" };
            string edge = l switch { Look.Held or Look.Good => "Accent", Look.Bad => "WarnText", _ => "Line" };
            string ink = l switch { Look.Chosen => "OnAccent", Look.Held or Look.Good => "AccentText", Look.Bad => "WarnText", _ => view.Word == null ? "Ink" : "Muted" };
            if (view.Small)
            {
                view.Face.Background = Br(l == Look.Bad ? "WarnBg" : l == Look.Plain ? "Surface" : "AccentSoft");
                view.Face.BorderBrush = Br(l == Look.Bad ? "WarnText" : l == Look.Plain ? "Line" : "Accent");
                view.Glyph!.Foreground = Br(l == Look.Bad ? "WarnText" : l == Look.Plain ? "Muted" : "AccentText");
            }
            else
            {
                view.Face.Background = Br(fill);
                view.Face.BorderBrush = Br(edge);
                view.Face.BorderThickness = new Thickness(down ? 1.5 : 1);
                if (view.Glyph != null) view.Glyph.Foreground = Br(l == Look.Plain ? "Ink" : ink);
                if (view.Word != null) view.Word.Foreground = Br(ink);
                if (view.Logo != null) foreach (Rectangle sq in view.Logo.Children) sq.Fill = Br(l == Look.Plain ? "Ink" : ink);
                view.Drop.Background = Ui.Alpha("Ink", this, down ? 0 : 0.05);
                if (view.Down != down)
                {
                    view.Down = down;
                    // Pressed keys sink 2 pt: snappy(0.15).
                    ElementCompositionPreview.SetIsTranslationEnabled(view.Face, true);
                    Motion.Spring(view.Face, "Translation", new Vector3(0, down ? 2 : 0, 0), 0.15, 0.15);
                }
            }
            bool dot = taken.Contains(code);
            view.Dot.Background = Br("WarnText");
            view.Dot.Visibility = dot ? Visibility.Visible : Visibility.Collapsed;
            view.Button.IsEnabled = phase != Phase.Recording;
        }
        PaintFooter();
    }

    // MARK: Under the keyboard

    private void PaintFooter()
    {
        var talk = App.Shared.TalkCombo;
        switch (phase)
        {
            case Phase.Idle:
            {
                var record = Ui.Plain(new Border
                {
                    Height = 32, Padding = new Thickness(14, 0, 14, 0), CornerRadius = new CornerRadius(10), BorderThickness = new Thickness(1),
                    Background = Br("Surface"), BorderBrush = Br("Line"),
                    Child = Ui.Text("Record a new one", 13, "semibold", Br("Ink")),
                }, Start);
                var line = Ui.Row(10, Ui.Text("Your talk key:", 15, "semibold", Br("Muted")), Chips(talk, true), record);
                line.HorizontalAlignment = HorizontalAlignment.Center;
                var where = Ui.Text(talk.WhereIs, 13, "regular", Br("Muted"), wrap: true);
                where.TextAlignment = TextAlignment.Center; where.MaxWidth = 520; where.HorizontalAlignment = HorizontalAlignment.Center;
                footer.Content = Ui.Column(8, line, where);
                break;
            }
            case Phase.Recording:
            {
                var line = Ui.Row(10, PulseDot(), Ui.Text("Recording:", 15, "semibold", Br("Muted")));
                if (live.IsEmpty) line.Children.Add(Ui.Text("press the key or keys you want", 15, "semibold", Br("Ink")));
                else
                {
                    line.Children.Add(Chips(live, true));
                    if (live.Key == null) line.Children.Add(Ui.Text("+ add a key, or let go", 14, "medium", Br("Muted")));
                }
                line.HorizontalAlignment = HorizontalAlignment.Center;
                var legends = Ui.Row(16);
                if (live.Mods.Count > 0)
                    legends.Children.Add(Legend("WarnText", "Taken with " + string.Join(" + ", live.Mods.Select(KeyNames.Name))));
                legends.Children.Add(Legend("Accent", "Your keys"));
                legends.Children.Add(Ui.Plain(Ui.Text("Cancel", 12, "semibold", Br("Muted")), Cancel));
                legends.HorizontalAlignment = HorizontalAlignment.Center;
                footer.Content = Ui.Column(10, line, legends);
                break;
            }
            case Phase.Result:
            {
                var c = candidate!; var v = verdict!;
                bool free = v.IsFree;
                var badge = new Border
                {
                    Width = 22, Height = 22, CornerRadius = new CornerRadius(11), Background = Br(free ? "Accent" : "WarnText"),
                    Child = free ? Ui.Icon("hi-check", 12, Br("Bg")) : Ui.Text("!", 12, "bold", Br("Bg")),
                };
                if (badge.Child is TextBlock t) t.HorizontalAlignment = HorizontalAlignment.Center;
                var message = new TextBlock { TextWrapping = TextWrapping.Wrap, FontSize = 13.5, Foreground = Br(free ? "AccentText" : "WarnText"), VerticalAlignment = VerticalAlignment.Center };
                message.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = v.Title(c), FontFamily = Ui.Font("GeistSemiBold") });
                message.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = " " + v.Detail(c), FontFamily = Ui.Font("Geist") });
                var grid = new Grid { ColumnSpacing = 12 };
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                grid.ColumnDefinitions.Add(new ColumnDefinition());
                grid.Children.Add(badge);
                Grid.SetColumn(message, 1);
                grid.Children.Add(message);
                var box = new Border { Padding = new Thickness(14, 12, 14, 12), MaxWidth = 540, CornerRadius = new CornerRadius(12), Background = Br(free ? "AccentSoft" : "WarnBg"), Child = grid };
                var buttons = Ui.Row(8);
                buttons.HorizontalAlignment = HorizontalAlignment.Center;
                switch (v.Level)
                {
                    case KeyVerdict.Kind.Free:
                        buttons.Children.Add(Small("Try another", false, true, Start));
                        buttons.Children.Add(Small("Save", true, false, () => Save(c)));
                        break;
                    case KeyVerdict.Kind.Warn:
                        buttons.Children.Add(Small("Use it anyway", false, true, () => Save(c)));
                        buttons.Children.Add(Small("Try another", true, false, Start));
                        break;
                    default:
                        buttons.Children.Add(Small($"Keep {talk.Spoken}", false, true, Cancel));
                        buttons.Children.Add(Small("Try another", true, false, Start));
                        break;
                }
                footer.Content = Ui.Column(12, box, buttons);
                break;
            }
        }
    }

    private FrameworkElement Legend(string color, string text) =>
        Ui.Row(6, new Ellipse { Width = 7, Height = 7, Fill = Br(color), VerticalAlignment = VerticalAlignment.Center }, Ui.Text(text, 12, "regular", Br("Muted")));

    private Button Small(string title, bool filled, bool quiet, Action run) => Ui.Plain(new Border
    {
        Height = 34, Padding = new Thickness(14, 0, 14, 0), CornerRadius = new CornerRadius(10),
        BorderThickness = new Thickness(filled || quiet ? 0 : 1), BorderBrush = Br("Line"),
        Background = filled ? Br("Accent") : quiet ? new SolidColorBrush(Microsoft.UI.Colors.Transparent) : Br("Surface"),
        Child = Ui.Text(title, 13, "semibold", Br(filled ? "OnAccent" : quiet ? "Muted" : "Ink")),
    }, run);

    /// Key caps in a row: "Ctrl + Space" (KeyChips).
    public static FrameworkElement Chips(TalkCombo key, bool good, FrameworkElement? theme = null)
    {
        theme ??= new Grid();
        var parts = new List<string>();
        if (key.Key == null && key.Mods.Count == 1) parts.Add(KeyNames.SidedName(key.Mods[0]));
        else
        {
            parts.AddRange(KeyNames.ModifierOrder.Where(key.Mods.Contains).Select(m => KeyNames.IsRight(m) ? KeyNames.SidedName(m) : KeyNames.Name(m)));
            if (key.Key is ushort k) parts.Add(KeyNames.Name(k));
        }
        var row = Ui.Row(6);
        for (int i = 0; i < parts.Count; i++)
        {
            if (i > 0) row.Children.Add(Ui.Text("+", 13, "regular", Ui.Br("Muted", theme)));
            row.Children.Add(new Border
            {
                Height = 30, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(8), BorderThickness = new Thickness(1),
                Background = Ui.Br(good ? "AccentSoft" : "WarnBg", theme), BorderBrush = Ui.Br(good ? "Accent" : "WarnText", theme),
                Child = Ui.Text(parts[i], 13, "semibold", Ui.Br(good ? "AccentText" : "WarnText", theme)),
            });
        }
        return row;
    }

    private FrameworkElement PulseDot()
    {
        var grid = new Grid { Width = 8, Height = 8, VerticalAlignment = VerticalAlignment.Center };
        var ring = new Ellipse { Width = 8, Height = 8, Stroke = Br("Accent"), StrokeThickness = 2, Opacity = 0.5 };
        grid.Children.Add(ring);
        grid.Children.Add(new Ellipse { Width = 8, Height = 8, Fill = Br("Accent") });
        ring.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(ring);
            v.CenterPoint = new Vector3(4, 4, 0);
            var c = v.Compositor;
            var ease = c.CreateCubicBezierEasingFunction(new Vector2(0, 0), new Vector2(0.58f, 1));
            var scale = c.CreateVector3KeyFrameAnimation();
            scale.InsertKeyFrame(0, Vector3.One); scale.InsertKeyFrame(1, new Vector3(2.6f, 2.6f, 1), ease);
            scale.Duration = TimeSpan.FromSeconds(1.1); scale.IterationBehavior = AnimationIterationBehavior.Forever;
            var fade = c.CreateScalarKeyFrameAnimation();
            fade.InsertKeyFrame(0, 1); fade.InsertKeyFrame(1, 0, ease);
            fade.Duration = TimeSpan.FromSeconds(1.1); fade.IterationBehavior = AnimationIterationBehavior.Forever;
            v.StartAnimation("Scale", scale);
            v.StartAnimation("Opacity", fade);
        };
        return grid;
    }

    // MARK: Recording

    private void Start()
    {
        held.Clear(); taken = new(); live = new(); peak = new(); mainKey = null; lastTakenFor = new();
        phase = Phase.Recording;
        recordingThroughHook = App.Shared.RecordKeys((kind, code, mods) => DispatcherQueue.TryEnqueue(() => Handle(kind, code, mods)));
        Paint();
    }

    /// Stops recording, for example when you switch to another app.
    public void Cancel()
    {
        if (recordingThroughHook) App.Shared.RecordKeys(null);
        recordingThroughHook = false;
        phase = Phase.Idle;
        held.Clear(); taken = new(); live = new(); mainKey = null; candidate = null; verdict = null;
        Paint();
    }

    /// Clicking a key on the drawing checks that key on its own.
    private void TryKey(ushort code) =>
        Finish(KeyNames.Modifiers.Contains(code) ? new TalkCombo(new[] { code }) : new TalkCombo(Array.Empty<ushort>(), code));

    private void Handle(KeyKind kind, ushort code, HashSet<ushort> mods)
    {
        if (phase != Phase.Recording) return;
        switch (kind)
        {
            case KeyKind.Down:
                if (code == KeyNames.Esc && mods.Count == 0 && mainKey == null) { Cancel(); return; }
                if (!KeyNames.Modifiers.Contains(code) && code != KeyNames.Caps) mainKey = code;
                break;
            case KeyKind.Up:
                if (mainKey == code) mainKey = null;
                break;
        }
        held.Clear();
        foreach (var m in mods) held.Add(m);
        if (mainKey is ushort mk) held.Add(mk);

        live = new TalkCombo(mods, mainKey);
        if (live.Count >= peak.Count) peak = live;

        // Red dots for the modifiers held now (worked out once per set of modifiers).
        if (mainKey == null && !mods.SetEquals(lastTakenFor))
        {
            lastTakenFor = new HashSet<ushort>(mods);
            taken = mods.Count == 0 ? new() : KeyCheck.TakenKeys(mods);
        }

        // Everything let go: that's the new key.
        if (mods.Count == 0 && mainKey == null && !peak.IsEmpty) { Finish(peak); return; }
        Paint();
    }

    private void Finish(TalkCombo c)
    {
        if (recordingThroughHook) App.Shared.RecordKeys(null);
        recordingThroughHook = false;
        held.Clear(); taken = new();
        candidate = c;
        verdict = KeyCheck.Verdict(c);
        phase = Phase.Result;
        Paint();
    }

    private void Save(TalkCombo c)
    {
        App.Shared.SetTalkKey(c);
        Tested?.Invoke();
        Cancel();
    }

    // MARK: Lighting keys up while not recording

    private void OnKeySeen(ushort code, bool down)
    {
        if (phase == Phase.Recording) return;
        if (down) held.Add(code); else held.Remove(code);
        Paint();
    }

    private bool wasTalkDown;

    private void OnAppChanged()
    {
        bool now = App.Shared.TalkKeyDown;
        if (now && !wasTalkDown) Tested?.Invoke();
        if (now != wasTalkDown) { wasTalkDown = now; Paint(); }
    }
}
