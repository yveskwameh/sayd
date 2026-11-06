using System;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// Settings for this test build: the full Settings screen comes in the second build.
/// For now: your account, the talk key, the pill, what happens to music while you talk, and developer buttons.
internal sealed class SettingsPage : UserControl
{
    private readonly Action signedOut;
    private readonly ScrollViewer scroll = new() { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollMode = ScrollMode.Disabled };
    private readonly DispatcherTimer memory = new() { Interval = TimeSpan.FromSeconds(1) };
    private TextBlock? memoryText;

    public SettingsPage(Action signedOut)
    {
        this.signedOut = signedOut;
        Content = scroll;
        Loaded += (_, _) => { _ = Build(); memory.Start(); };
        Unloaded += (_, _) => memory.Stop();
        memory.Tick += (_, _) => { if (memoryText != null) memoryText.Text = "Memory: " + App.MemoryLine(); };
        ActualThemeChanged += (_, _) => _ = Build();
    }

    private Brush Br(string k) => Ui.Br(k, this);

    private async System.Threading.Tasks.Task Build()
    {
        var page = new StackPanel { Spacing = 14, MaxWidth = 720, Padding = new Thickness(40, 28, 40, 28) };
        var title = Ui.Text("Settings", 34, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.8, 34);
        page.Children.Add(title);
        page.Children.Add(Ui.Text("The full Settings screen comes in the next build. These are the settings you need to test this one.", 13, "regular", Br("Muted"), wrap: true));

        // Account
        SaydApi.AccountInfo? account = null;
        try { account = await SaydApi.Account(); } catch { }
        var signOut = new Button { Style = Ui.Style("SecondaryButton"), Content = "Sign out", VerticalAlignment = VerticalAlignment.Center };
        Motion.SetLift(signOut, true);
        signOut.Click += async (_, _) => { await SaydApi.SignOut(); signedOut(); };
        page.Children.Add(Group("Account", Row("hi-user", account?.Name ?? "Not signed in", account?.SignedInLine ?? "", signOut)));

        // Talk key
        var picker = new KeyboardPicker(30);
        picker.HorizontalAlignment = HorizontalAlignment.Center;
        page.Children.Add(Group("Talk key", picker));

        // Pill and music
        string[] spots = { "bottom", "top", "cursor" };
        var spot = new Segments(new System.Collections.Generic.List<(string?, string, string)> { (null, "Bottom centre", ""), (null, "Top centre", ""), (null, "Near the cursor", "") },
            Array.IndexOf(spots, Settings.Current.PillSpot), i => { Settings.Current.PillSpot = spots[i]; Settings.Current.Save(); });
        string[] music = { "lower", "nothing" };
        var whileTalking = new Segments(new System.Collections.Generic.List<(string?, string, string)> { (null, "Lower it", ""), (null, "Leave it", "") },
            Array.IndexOf(music, Settings.Current.WhileTalking), i => { Settings.Current.WhileTalking = music[i]; Settings.Current.Save(); });
        page.Children.Add(Group("While you talk",
            Ui.Column(12, Row("hi-wave", "Where the pill shows", "It never takes focus from the app you're typing in.", spot),
                          Row("hi-volume", "Music and videos", "Turned down to a safe level while Sayd listens, then put back.", whileTalking))));

        // Developer
        memoryText = Ui.Text("Memory: " + App.MemoryLine(), 12, "regular", Br("Muted"));
        var setup = new Button { Style = Ui.Style("SecondaryButton"), Content = "Run setup again" };
        Motion.SetLift(setup, true);
        setup.Click += (_, _) => { Settings.Current.SetupDone = false; Settings.Current.Save(); App.Shared.BringToFront(); signedOut(); };
        var gallery = new Button { Style = Ui.Style("SecondaryButton"), Content = "Component gallery" };
        Motion.SetLift(gallery, true);
        gallery.Click += (_, _) => new GalleryWindow().Activate();
        page.Children.Add(Group("For testing", Ui.Column(12, Ui.Row(10, setup, gallery), memoryText)));
        scroll.Content = page;
    }

    private FrameworkElement Group(string title, UIElement body)
    {
        var label = new TextBlock { Style = Ui.Style("SectionLabel"), Text = title.ToUpperInvariant(), Margin = new Thickness(4, 8, 0, 0) };
        return Ui.Column(8, label, Widgets.Card(body, hover: false));
    }

    private FrameworkElement Row(string icon, string title, string sub, FrameworkElement control)
    {
        var grid = new Grid { ColumnSpacing = 12 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(Ui.Tile(icon, 16, 32, 9, Br("Sunken"), Br("Ink")));
        var text = Ui.Column(2, Ui.Text(title, 13, "semibold", Br("Ink")));
        if (sub.Length > 0) text.Children.Add(Ui.Text(sub, 12, "regular", Br("Muted"), wrap: true));
        text.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(text, 1); grid.Children.Add(text);
        control.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(control, 2); grid.Children.Add(control);
        return grid;
    }
}
