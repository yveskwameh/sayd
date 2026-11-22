using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Windows.Foundation;

namespace Sayd;

/// The feedback screens from Android build 22 and the Mac (FeedbackViews.swift), as one dialog over Sayd's window
/// (Yves, 22 Nov 2026): every screen uses the same card and heading, text reads from the left, the face is the
/// centrepiece of the week question, and Back on the feedback sheet returns to the week question with the answer kept.
internal static class FeedbackSheets
{
    /// Shows a feedback screen over the window. Only one at a time: a new one replaces the card in place.
    public static void Show(Panel host, FeedbackSheet sheet)
    {
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        Grid dim = null!;
        var card = new Border
        {
            Width = 440, Padding = new Thickness(28), CornerRadius = new CornerRadius(24), BorderThickness = new Thickness(1),
            HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
        };
        // Set to send the Okay or Not good answer when the sheet closes without Send (the answer still counts).
        Action? onClose = null;
        void close()
        {
            onClose?.Invoke();
            onClose = null;
            Motion.FadeTo(dim, 0, 0.14);
            Motion.After(dim, 0.14, () => host.Children.Remove(dim));
        }

        dim = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(97, 0, 0, 0)), Opacity = 0, Tag = "feedback" };
        Grid.SetRowSpan(dim, 99); Grid.SetColumnSpan(dim, 99);
        dim.Tapped += (_, e) => { if (ReferenceEquals(e.OriginalSource, dim)) close(); };
        dim.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Escape) { e.Handled = true; close(); } };
        host.Children.Add(dim);
        Motion.FadeTo(dim, 1, 0.18);

        void go(FeedbackSheet next)
        {
            card.Background = Br("Surface"); card.BorderBrush = Br("Line");
            onClose = null;
            card.Child = next switch
            {
                FeedbackSheet.Week w => Week(w),
                FeedbackSheet.Tell t => Tell(t),
                _ => Thanks(),
            };
        }

        // MARK: Heading

        FrameworkElement Heading(string title, string? sub, Action? back = null)
        {
            var col = Ui.Column(6);
            if (back != null)
            {
                var arrow = Ui.Icon("hi-arrow", 15, Br("Ink"));
                arrow.RenderTransform = new RotateTransform { Angle = 180, CenterX = 7.5, CenterY = 7.5 };
                var b = Ui.Plain(Ui.Row(6, arrow, Ui.Text("Back", 13, "medium", Br("Ink"))), back);
                b.HorizontalAlignment = HorizontalAlignment.Left;
                b.Margin = new Thickness(0, 0, 0, 4);
                col.Children.Add(b);
            }
            var t = Ui.Text(title, 26, "serif", Br("Ink"), wrap: true);
            t.CharacterSpacing = Ui.Tracking(-0.4, 26);
            col.Children.Add(t);
            if (sub != null) col.Children.Add(Ui.Text(sub, 13, "regular", Br("Muted"), wrap: true));
            return col;
        }

        // MARK: The week question

        FrameworkElement Week(FeedbackSheet.Week w)
        {
            var keys = new[] { "bad", "okay", "great" };
            int picked = Math.Max(0, Array.IndexOf(keys, w.Start));
            Feedback.Asked(w.Moment);
            var face = new Grid { Width = 190, Height = 190, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 22, 0, 22) };
            void draw() => DrawFace(face, keys[picked], theme);
            draw();
            var answers = new Segments(new List<(string?, string, string)> { (null, "Not good", ""), (null, "Okay", ""), (null, "Great", "") },
                                       picked, i => { picked = i; draw(); }) { HorizontalAlignment = HorizontalAlignment.Center };
            var next = new Button { Style = Ui.Style("PrimaryButton"), Content = "Continue", HorizontalAlignment = HorizontalAlignment.Stretch, Margin = new Thickness(0, 22, 0, 0) };
            Motion.SetLift(next, true);
            next.Click += (_, _) =>
            {
                var answer = keys[picked];
                if (answer == "great")
                {
                    Feedback.SaidGreat();
                    bool opened = Feedback.OpenReview();
                    _ = Feedback.Send(Feedback.Source.Week, "great", reviewed: opened);
                    if (opened) close(); else go(new FeedbackSheet.Thanks());
                }
                else go(new FeedbackSheet.Tell(Feedback.Source.Week, answer, FromWeek: w.Moment));
            };
            var later = Ui.Plain(Ui.Text("Not now", 13, "medium", Br("Muted")), close);
            later.HorizontalAlignment = HorizontalAlignment.Center;
            later.Margin = new Thickness(0, 6, 0, 0);
            return Ui.Column(0, Heading("How was this week with Sayd?", "Your answer helps decide what gets fixed next."), face, answers, next, later);
        }

        // MARK: The feedback sheet

        FrameworkElement Tell(FeedbackSheet.Tell t)
        {
            var ticked = new HashSet<string>();
            bool details = true, busy = false;
            var (title, sub) = t.Source == Feedback.Source.Failed ? ("What went wrong?", "Tick any that apply, then add a line if you want.")
                : t.Answer != null ? ("What could be better?", "Tick any that apply, then add a line if you want.")
                : ("Tell us more", "What should we fix or add?");
            Action? back = t.FromWeek is string moment ? () => go(new FeedbackSheet.Week(moment, t.Answer ?? "great")) : null;
            // Okay or Not good closed without sending: the answer still counts, with nothing else.
            if (t.Answer != null) onClose = () => _ = Feedback.Send(t.Source, t.Answer, style: t.Style, app: t.App, details: false);

            var send = new Button { Style = Ui.Style("PrimaryButton"), HorizontalAlignment = HorizontalAlignment.Stretch, Margin = new Thickness(0, 16, 0, 0) };
            Motion.SetLift(send, true);
            var box = new TextBox
            {
                Style = Ui.Style("SaydField"), AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, Height = 104, MaxLength = 2000,
                PlaceholderText = t.Answer != null || t.Source == Feedback.Source.Failed ? "Anything else? (optional)" : "Write a line or two",
                FontFamily = Ui.Font("Geist"), FontSize = 13, Margin = new Thickness(0, 14, 0, 0),
            };
            bool ready() => !busy && (ticked.Count > 0 || box.Text.Trim().Length > 0 || t.Answer != null);
            void refresh()
            {
                send.IsEnabled = ready();
                var label = Ui.Row(7);
                if (busy) label.Children.Add(new Spinner { Color = Br("OnAccent") });
                label.Children.Add(Ui.Text(busy ? "Sending…" : "Send", 13.5, "semibold", Br("OnAccent")));
                label.HorizontalAlignment = HorizontalAlignment.Center;
                send.Content = label;
            }
            box.TextChanged += (_, _) => refresh();

            var chips = new ChipWrap { Spacing = 8, Margin = new Thickness(0, 16, 0, 0) };
            foreach (var (key, text) in Feedback.Reasons)
            {
                var chip = new Border { Height = 32, Padding = new Thickness(12, 0, 12, 0), CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1.5) };
                void paint()
                {
                    bool on = ticked.Contains(key);
                    chip.Background = Br(on ? "AccentSoft" : "Sunken");
                    chip.BorderBrush = on ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent);
                    var row = Ui.Row(6);
                    if (on) row.Children.Add(Ui.Icon("hi-check", 14, Br("AccentText")));
                    row.Children.Add(Ui.Text(text, 12.5, "medium", Br(on ? "AccentText" : "Ink")));
                    chip.Child = row;
                }
                paint();
                var b = Ui.Plain(chip, () => { if (!ticked.Remove(key)) ticked.Add(key); paint(); refresh(); });
                AutomationPropertiesName(b, text);
                chips.Children.Add(b);
            }

            var toggle = new SaydSwitch { IsOn = true, VerticalAlignment = VerticalAlignment.Center };
            toggle.Toggled += on => details = on;
            var detailsRow = new Grid { Margin = new Thickness(0, 14, 0, 0), ColumnSpacing = 12 };
            detailsRow.ColumnDefinitions.Add(new ColumnDefinition());
            detailsRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            detailsRow.Children.Add(Ui.Column(2, Ui.Text("Include app details", 13, "medium", Br("Ink")),
                                              Ui.Text("Version, PC model and the last error. Never your words.", 12, "regular", Br("Muted"), wrap: true)));
            Grid.SetColumn(toggle, 1); detailsRow.Children.Add(toggle);

            var problem = Ui.Text("", 12.5, "regular", Br("Record"), wrap: true);
            problem.Margin = new Thickness(0, 10, 0, 0);
            problem.Visibility = Visibility.Collapsed;

            send.Click += async (_, _) =>
            {
                if (!ready()) return;
                busy = true; refresh();
                problem.Visibility = Visibility.Collapsed;
                var reasons = Feedback.Reasons.Select(r => r.Key).Where(ticked.Contains).ToList();
                var error = await Feedback.Send(t.Source, t.Answer, reasons, box.Text, t.Style, t.App, details);
                busy = false; refresh();
                if (error != null) { problem.Text = error; problem.Visibility = Visibility.Visible; return; }
                onClose = null;
                go(new FeedbackSheet.Thanks());
            };
            refresh();
            return Ui.Column(0, Heading(title, sub, back), chips, box, detailsRow, problem, send);
        }

        // MARK: Thank you

        FrameworkElement Thanks()
        {
            var tick = new Border { Width = 52, Height = 52, CornerRadius = new CornerRadius(26), Background = Br("AccentSoft"), HorizontalAlignment = HorizontalAlignment.Left,
                                    Margin = new Thickness(0, 0, 0, 14), Child = Ui.Icon("hi-check", 24, Br("AccentText")) };
            var done = new Button { Style = Ui.Style("SoftButton"), Content = "Done", HorizontalAlignment = HorizontalAlignment.Stretch, Margin = new Thickness(0, 18, 0, 0) };
            done.Click += (_, _) => close();
            var col = Ui.Column(0, tick, Heading("Thank you", "Yves reads every message. If you asked something, the reply comes to your email."), done);
            Motion.After(col, 3, () => { if (card.Child == col) close(); });
            return col;
        }

        go(sheet);
        dim.Children.Add(card);
        card.Loaded += (_, _) =>
        {
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(card);
            v.CenterPoint = new Vector3((float)card.ActualWidth / 2, (float)card.ActualHeight / 2, 0);
            v.Scale = new Vector3(0.9f, 0.9f, 1);
            ElementCompositionPreview.SetIsTranslationEnabled(card, true);
            v.Properties.InsertVector3("Translation", new Vector3(0, 20, 0));
            Motion.Spring(card, "Scale", Vector3.One, 0.42, 0.28);
            Motion.Spring(card, "Translation", Vector3.Zero, 0.42, 0.28);
        };
    }

    private static void AutomationPropertiesName(DependencyObject d, string name) =>
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(d, name);

    /// The approved face (Yves, 20 Nov 2026), drawn like Android's and the Mac's on a 160 grid: the app icon's dark
    /// green tile, two tall word blocks for eyes, and three word blocks for a mouth that bends into a smile, a flat
    /// line or a frown. Okay's middle block is dashed like an um Sayd removes, and Not good's whole mouth is dashed.
    private static void DrawFace(Grid host, string answer, FrameworkElement theme)
    {
        double k = host.Width / 160;
        var canvas = new Canvas { Width = host.Width, Height = host.Height };
        var color = answer == "great" ? Ui.Hex(0x4ADE80) : answer == "okay" ? Ui.Hex(0xE7B04A) : Ui.Hex(0xF08A8A);
        void rect(double x, double y, double w, double h, double r, Brush? fill, Brush? stroke = null, double angle = 0, double cx = 0, double cy = 0)
        {
            var shape = new Rectangle { Width = w * k, Height = h * k, RadiusX = r * k, RadiusY = r * k, Fill = fill };
            if (stroke != null) { shape.Stroke = stroke; shape.StrokeThickness = 2 * k; shape.StrokeDashArray = new DoubleCollection { 1.75, 1.25 }; }
            if (angle != 0) shape.RenderTransform = new RotateTransform { Angle = angle, CenterX = (cx - x) * k, CenterY = (cy - y) * k };
            Canvas.SetLeft(shape, x * k); Canvas.SetTop(shape, y * k);
            canvas.Children.Add(shape);
        }
        rect(6, 6, 148, 148, 48, Ui.Br("Hero", theme));
        foreach (var x in new[] { 47.0, 93.0 }) rect(x, 44, 20, 30, 10, color);
        double bend = answer == "great" ? 1 : answer == "okay" ? 0 : -1;
        bool[] solid = answer == "great" ? new[] { true, true, true } : answer == "okay" ? new[] { true, false, true } : new[] { false, false, false };
        double[] widths = { 18, 26, 18 };
        double gap = 4, total = widths.Sum() + gap * 2, d = 16, at = 80 - total / 2;
        for (int i = 0; i < 3; i++)
        {
            double w = widths[i], cx = at + w / 2, t = (cx - 80) / (total / 2);
            double y = 106 + bend * d * (1 - t * t) - bend * d * 0.5;
            double angle = Math.Atan2(-bend * d * 2 * t / (total / 2), 1) * 0.7 * 180 / Math.PI;
            if (solid[i]) rect(cx - w / 2, y - 6.5, w, 13, 6.5, color, angle: angle, cx: cx, cy: y);
            else rect(cx - w / 2 + 1, y - 5.5, w - 2, 11, 5.5, null, color, angle, cx, cy: y);
            at += w + gap;
        }
        host.Children.Clear();
        host.Children.Add(canvas);
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(host,
            answer == "great" ? "A smiling face" : answer == "okay" ? "A face with a flat mouth" : "A frowning face");
    }
}

/// Lays children out in rows, wrapping to the next row when one doesn't fit (the feedback sheet's chips).
internal sealed class ChipWrap : Panel
{
    public double Spacing { get; set; } = 8;

    protected override Size MeasureOverride(Size available)
    {
        double x = 0, y = 0, row = 0, widest = 0;
        foreach (var c in Children)
        {
            c.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
            var s = c.DesiredSize;
            if (x > 0 && x + s.Width > available.Width) { y += row + Spacing; x = 0; row = 0; }
            x += s.Width + Spacing;
            row = Math.Max(row, s.Height);
            widest = Math.Max(widest, x - Spacing);
        }
        return new Size(double.IsInfinity(available.Width) ? widest : available.Width, y + row);
    }

    protected override Size ArrangeOverride(Size final)
    {
        double x = 0, y = 0, row = 0;
        foreach (var c in Children)
        {
            var s = c.DesiredSize;
            if (x > 0 && x + s.Width > final.Width) { y += row + Spacing; x = 0; row = 0; }
            c.Arrange(new Rect(x, y, s.Width, s.Height));
            x += s.Width + Spacing;
            row = Math.Max(row, s.Height);
        }
        return final;
    }
}
