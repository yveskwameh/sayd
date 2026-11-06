using System;
using System.IO;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace Sayd;

public sealed partial class GallerySet : UserControl
{
    public GallerySet()
    {
        InitializeComponent();
        var dir = Path.Combine(AppContext.BaseDirectory, "Assets", "Icons");
        if (Directory.Exists(dir))
            foreach (var f in Directory.GetFiles(dir, "*.svg").OrderBy(x => x))
                Icons.Items.Add(new HugeIcon { Icon = Path.GetFileNameWithoutExtension(f), Size = 20 });
    }

    public string Title { set => Heading.Text = value; }
}

internal static class ThemeLookup
{
    /// A theme brush for an element's own theme (light or dark), for controls made in code.
    public static object Brush(string key, FrameworkElement e)
    {
        var theme = e.ActualTheme == ElementTheme.Dark ? "Dark" : "Light";
        foreach (var d in Application.Current.Resources.MergedDictionaries)
            if (d.ThemeDictionaries.TryGetValue(theme, out var t) && t is ResourceDictionary rd && rd.TryGetValue(key, out var b)) return b;
        return Application.Current.Resources[key];
    }
}
