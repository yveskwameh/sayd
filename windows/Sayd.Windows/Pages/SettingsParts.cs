using System;
using System.Collections.Generic;
using System.Numerics;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// Settings building blocks (SettingsScreen.swift): a white card of rows with a label above, one row per setting.
internal static class SettingsParts
{
    /// A white card holding rows, with an optional label above it (SettingsGroup).
    public static FrameworkElement Group(FrameworkElement theme, string? title, params UIElement[] rows)
    {
        var stack = new StackPanel();
        foreach (var r in rows) stack.Children.Add(r);
        var card = new Border
        {
            CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1),
            Background = Ui.Br("Surface", theme), BorderBrush = Ui.Br("Line", theme), Child = stack,
        };
        if (title == null) return card;
        var label = new TextBlock { Style = Ui.Style("SectionLabel"), Text = title.ToUpperInvariant(), Margin = new Thickness(4, 0, 0, 0) };
        return Ui.Column(8, label, card);
    }

    /// One settings row: icon, title, a line of help, and a control on the right (SettingRow).
    public static FrameworkElement Row(FrameworkElement theme, string? icon, string title, string? sub, UIElement? trailing, bool divider = true)
    {
        var grid = new Grid { ColumnSpacing = 12, Padding = new Thickness(16, 12, 16, 12) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        if (icon != null) grid.Children.Add(Ui.Tile(icon, 16, 32, 9, Ui.Br("Sunken", theme), Ui.Br("Ink", theme)));
        var text = Ui.Column(2, Ui.Text(title, 13, "semibold", Ui.Br("Ink", theme)));
        if (sub != null) text.Children.Add(Ui.Text(sub, 12, "regular", Ui.Br("Muted", theme), wrap: true));
        text.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(text, 1); grid.Children.Add(text);
        if (trailing is FrameworkElement t)
        {
            t.VerticalAlignment = VerticalAlignment.Center;
            t.Margin = new Thickness(12, 0, 0, 0);
            Grid.SetColumn(t, 2); grid.Children.Add(t);
        }
        if (!divider) return grid;
        return Ui.Column(0, grid, new Border { Height = 1, Background = Ui.Br("Line", theme), Margin = new Thickness(16, 0, 0, 0) });
    }

    /// A row you click to pick (the radio rows in While you talk and Microphone).
    public static FrameworkElement RadioRow(FrameworkElement theme, string icon, string title, string sub, bool on, Action pick, bool divider = true)
    {
        var b = Ui.Plain(Row(theme, icon, title, sub, Radio(theme, on), divider), pick);
        b.HorizontalAlignment = HorizontalAlignment.Stretch;
        b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }

    public static FrameworkElement Radio(FrameworkElement theme, bool on)
    {
        var g = new Grid { Width = 18, Height = 18 };
        g.Children.Add(new Ellipse { Stroke = Ui.Br(on ? "Accent" : "Line", theme), StrokeThickness = 2 });
        if (on) g.Children.Add(new Ellipse { Width = 8, Height = 8, Fill = Ui.Br("Accent", theme) });
        return g;
    }

    public static SaydSwitch Switch(bool on, Action<bool> changed)
    {
        var s = new SaydSwitch { IsOn = on };
        s.Toggled += changed;
        return s;
    }

    /// "Allowed" with a tick in a soft green capsule (StatusTag).
    public static FrameworkElement Tag(FrameworkElement theme, string text) => new Border
    {
        Height = 26, Padding = new Thickness(9, 0, 9, 0), CornerRadius = new CornerRadius(13), Background = Ui.Br("AccentSoft", theme),
        Child = Ui.Row(5, Ui.Icon("hi-check", 13, Ui.Br("AccentText", theme)), Ui.Text(text, 12, "semibold", Ui.Br("AccentText", theme))),
    };

    /// A key on a keycap (KeyCap).
    public static FrameworkElement Key(FrameworkElement theme, string text)
    {
        var t = Ui.Text(text, 12, "semibold", Ui.Br("Ink", theme));
        t.HorizontalAlignment = HorizontalAlignment.Center;
        return new Border
        {
            MinWidth = 26, MinHeight = 26, Padding = new Thickness(7, 0, 7, 0), CornerRadius = new CornerRadius(7), BorderThickness = new Thickness(1),
            Background = Ui.Br("Bg", theme), BorderBrush = Ui.Br("Line", theme), Child = t,
        };
    }

    public static FrameworkElement Keys(FrameworkElement theme, params string[] keys)
    {
        var row = Ui.Row(4);
        foreach (var k in keys) row.Children.Add(Key(theme, k));
        return row;
    }

    public static Button Secondary(string text, Action run)
    {
        var b = new Button { Style = Ui.Style("SecondaryButton"), Content = text };
        Motion.SetLift(b, true);
        b.Click += (_, _) => run();
        return b;
    }

    public static Button Primary(string text, Action run)
    {
        var b = new Button { Style = Ui.Style("PrimaryButton"), Content = text };
        Motion.SetLift(b, true);
        b.Click += (_, _) => run();
        return b;
    }

    /// A pickable card with a green border when chosen (choiceCard).
    public static Button Choice(FrameworkElement theme, FrameworkElement body, bool on, Action pick)
    {
        var grid = new Grid();
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(14), Background = Ui.Br(on ? "AccentSoft" : "Surface", theme), Opacity = on ? 0.45 : 1 });
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(14), BorderBrush = Ui.Br(on ? "Accent" : "Line", theme), BorderThickness = new Thickness(on ? 2 : 1) });
        grid.Children.Add(new Border { Padding = new Thickness(10), Child = body });
        var b = Ui.Plain(grid, pick);
        b.HorizontalAlignment = HorizontalAlignment.Stretch;
        b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        return b;
    }

    public sealed record Option(string Id, string Title, string? Subtitle = null, string? Icon = null);

    /// Sayd's own dropdown (SaydDropdown): a button with the choice, opening a list in a soft card.
    public static Button Dropdown(FrameworkElement theme, string label, string? icon, IList<Option> options, string selected, Action<string> pick)
    {
        var content = Ui.Row(7);
        if (icon != null) content.Children.Add(Ui.Icon(icon, 15, Ui.Br("Ink", theme)));
        content.Children.Add(Ui.Text(label, 13, "semibold", Ui.Br("Ink", theme)));
        content.Children.Add(Ui.Icon("hi-down", 12, Ui.Br("Muted", theme)));
        var button = new Button { Style = Ui.Style("SecondaryButton"), Content = content };
        Motion.SetLift(button, true);
        var list = new StackPanel { Spacing = 2, Width = 280 };
        var flyout = new Flyout { Content = list, Placement = FlyoutPlacementMode.BottomEdgeAlignedRight };
        var presenter = new Style(typeof(FlyoutPresenter));
        presenter.Setters.Add(new Setter(Control.BackgroundProperty, Ui.Br("Surface", theme)));
        presenter.Setters.Add(new Setter(Control.BorderBrushProperty, Ui.Br("Line", theme)));
        presenter.Setters.Add(new Setter(Control.BorderThicknessProperty, new Thickness(1)));
        presenter.Setters.Add(new Setter(Control.CornerRadiusProperty, new CornerRadius(12)));
        presenter.Setters.Add(new Setter(Control.PaddingProperty, new Thickness(6)));
        presenter.Setters.Add(new Setter(FrameworkElement.MinWidthProperty, 0.0));
        flyout.FlyoutPresenterStyle = presenter;
        foreach (var o in options)
        {
            bool on = o.Id == selected;
            var row = new Grid { ColumnSpacing = 10, Padding = new Thickness(10, 7, 10, 7) };
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.ColumnDefinitions.Add(new ColumnDefinition());
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            if (o.Icon != null) row.Children.Add(Ui.Icon(o.Icon, 15, Ui.Br(on ? "AccentText" : "Muted", theme)));
            var t = Ui.Column(1, Ui.Text(o.Title, 13, on ? "semibold" : "medium", Ui.Br("Ink", theme)));
            if (o.Subtitle != null) t.Children.Add(Ui.Text(o.Subtitle, 11, "regular", Ui.Br("Muted", theme), wrap: true));
            Grid.SetColumn(t, 1); row.Children.Add(t);
            if (on) { var tick = Ui.Icon("hi-check", 14, Ui.Br("AccentText", theme)); Grid.SetColumn(tick, 2); row.Children.Add(tick); }
            var item = Ui.Plain(Widgets.HoverRow(row, theme, 8), () => { flyout.Hide(); pick(o.Id); });
            item.HorizontalAlignment = HorizontalAlignment.Stretch;
            item.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            list.Children.Add(item);
        }
        button.Click += (_, _) => flyout.ShowAt(button);
        return button;
    }

    /// A small Segmented control for a settings row.
    public static Segments Segmented(IList<string> labels, int selected, Action<int> pick)
    {
        var options = new List<(string?, string, string)>();
        foreach (var l in labels) options.Add((null, l, ""));
        return new Segments(options, selected, pick);
    }
}
