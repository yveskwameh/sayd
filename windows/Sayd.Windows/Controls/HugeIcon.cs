using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Data;
using Microsoft.UI.Xaml.Markup;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// A Hugeicons icon drawn in the current text colour, like HugeIcon in Theme.swift.
/// The SVGs in Assets/Icons are 24 x 24 stroke outlines (stroke 1.5, round caps and joins); they scale like the Mac's scaledToFit.
public sealed partial class HugeIcon : ContentControl
{
    private static readonly ConcurrentDictionary<string, List<(string kind, string data)>> cache = new();

    public static readonly DependencyProperty IconProperty =
        DependencyProperty.Register(nameof(Icon), typeof(string), typeof(HugeIcon), new PropertyMetadata("", (d, _) => ((HugeIcon)d).Build()));
    public static readonly DependencyProperty SizeProperty =
        DependencyProperty.Register(nameof(Size), typeof(double), typeof(HugeIcon), new PropertyMetadata(16.0, (d, _) => ((HugeIcon)d).Build()));

    public string Icon { get => (string)GetValue(IconProperty); set => SetValue(IconProperty, value); }
    public double Size { get => (double)GetValue(SizeProperty); set => SetValue(SizeProperty, value); }

    public HugeIcon()
    {
        IsTabStop = false;
        Loaded += (_, _) => Build();
        HorizontalContentAlignment = HorizontalAlignment.Stretch;
        VerticalContentAlignment = VerticalAlignment.Stretch;
    }

    private static List<(string, string)> Load(string name)
    {
        return cache.GetOrAdd(name, n =>
        {
            var list = new List<(string, string)>();
            var file = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Icons", n + ".svg");
            if (!File.Exists(file)) return list;
            var svg = File.ReadAllText(file);
            foreach (Match m in Regex.Matches(svg, "<path[^>]*\\sd=\"([^\"]+)\""))
                list.Add(("path", m.Groups[1].Value));
            foreach (Match m in Regex.Matches(svg, "<circle[^>]*>"))
            {
                string a(string k) { var x = Regex.Match(m.Value, "\\s" + k + "=\"([^\"]+)\""); return x.Success ? x.Groups[1].Value : "0"; }
                list.Add(("circle", $"{a("cx")},{a("cy")},{a("r")}"));
            }
            return list;
        });
    }

    /// Like a Mac template image: an icon with no colour of its own follows the nearest button, text host or control around it.
    private DependencyObject ColourSource()
    {
        if (ReadLocalValue(ForegroundProperty) != DependencyProperty.UnsetValue) return this;
        DependencyObject? p = Microsoft.UI.Xaml.Media.VisualTreeHelper.GetParent(this);
        while (p != null)
        {
            if (p is ContentPresenter || (p is Control && p is not HugeIcon)) return p;
            p = Microsoft.UI.Xaml.Media.VisualTreeHelper.GetParent(p);
        }
        return this;
    }

    private void Build()
    {
        Width = Height = Size;
        if (string.IsNullOrEmpty(Icon)) { Content = null; return; }
        var canvas = new Canvas { Width = 24, Height = 24 };
        foreach (var (kind, data) in Load(Icon))
        {
            Shape shape;
            if (kind == "circle")
            {
                var p = data.Split(',');
                double cx = double.Parse(p[0], System.Globalization.CultureInfo.InvariantCulture);
                double cy = double.Parse(p[1], System.Globalization.CultureInfo.InvariantCulture);
                double r = double.Parse(p[2], System.Globalization.CultureInfo.InvariantCulture);
                shape = new Ellipse { Width = r * 2, Height = r * 2 };
                Canvas.SetLeft(shape, cx - r);
                Canvas.SetTop(shape, cy - r);
            }
            else
            {
                shape = new Microsoft.UI.Xaml.Shapes.Path { Data = (Geometry)XamlBindingHelper.ConvertValue(typeof(Geometry), data) };
            }
            shape.StrokeThickness = 1.5;
            shape.StrokeStartLineCap = shape.StrokeEndLineCap = PenLineCap.Round;
            shape.StrokeLineJoin = PenLineJoin.Round;
            shape.SetBinding(Shape.StrokeProperty, new Binding { Source = ColourSource(), Path = new PropertyPath("Foreground") });
            canvas.Children.Add(shape);
        }
        Content = new Viewbox { Width = Size, Height = Size, Child = canvas };
    }
}
