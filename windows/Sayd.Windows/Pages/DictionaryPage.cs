using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// Dictionary: names, brands and words Sayd should always spell right (DictionaryScreen.swift).
internal sealed class DictionaryPage : UserControl
{
    private readonly Grid root = new() { RowSpacing = 20, Padding = new Thickness(40, 28, 40, 0) };
    private readonly Grid listArea = new();
    private TextBox word = null!, heard = null!, find = null!;
    private Button add = null!;
    private string query = "";
    private bool risen;
    private Pill countPill = null!;

    public DictionaryPage()
    {
        Content = root;
        Loaded += (_, _) => { Build(); Store.Changed += Refresh; };
        Unloaded += (_, _) => Store.Changed -= Refresh;
        ActualThemeChanged += (_, _) => Build();
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private void Refresh() => DispatcherQueue.TryEnqueue(() => { countPill.Text = $"{Store.Dictionary.Count} words"; PaintList(); });

    private int Usage(DictionaryEntry e) => Store.History.Count(h => h.Cleaned.Contains(e.Word, StringComparison.CurrentCultureIgnoreCase));

    private void Build()
    {
        root.Children.Clear();
        root.RowDefinitions.Clear();
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        root.RowDefinitions.Add(new RowDefinition());

        var title = Ui.Text("Dictionary", 34, "serif", Br("Ink"));
        title.CharacterSpacing = Ui.Tracking(-0.8, 34);
        countPill = new Pill { Icon = "hi-dictionary", Text = $"{Store.Dictionary.Count} words", HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom };
        countPill.IconBrush = Br("AccentText");
        var head = new Grid();
        head.Children.Add(title);
        head.Children.Add(countPill);
        root.Children.Add(head);

        var fields = new Grid { ColumnSpacing = 8 };
        fields.ColumnDefinitions.Add(new ColumnDefinition());
        fields.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(260) });
        fields.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var wordField = Field("hi-dictionary", "Add a name, brand or word", out word);
        var heardField = Field("hi-mic", "Sounds like (optional)", out heard);
        Grid.SetColumn(heardField, 1);
        add = new Button { Style = Ui.Style("PrimaryButton"), Content = "Add", VerticalAlignment = VerticalAlignment.Center };
        Motion.SetLift(add, true);
        add.Click += (_, _) => Add();
        Grid.SetColumn(add, 2);
        fields.Children.Add(wordField); fields.Children.Add(heardField); fields.Children.Add(add);
        word.TextChanged += (_, _) => PaintAdd();
        PaintAdd();
        Grid.SetRow(fields, 1);
        root.Children.Add(fields);

        Grid.SetRow(listArea, 2);
        root.Children.Add(listArea);
        PaintList();
    }

    private void PaintAdd()
    {
        add.IsEnabled = word.Text.Trim().Length > 0;
        add.Opacity = add.IsEnabled ? 1 : 0.5;
    }

    private Border Field(string icon, string prompt, out TextBox box)
    {
        var tb = new TextBox { Style = Ui.Style("PlainFieldStyle"), PlaceholderText = prompt, FontFamily = Ui.Font("Geist"), FontSize = 14, Foreground = Br("Ink") };
        tb.KeyDown += (_, e) => { if (e.Key == Windows.System.VirtualKey.Enter) { e.Handled = true; Add(); } };
        box = tb;
        var grid = new Grid { ColumnSpacing = 8 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.Children.Add(Ui.Icon(icon, 16, Br("Muted")));
        Grid.SetColumn(tb, 1); grid.Children.Add(tb);
        var b = Widgets.Box(grid, this, "Surface", 12, new Thickness(14, 0, 14, 0), line: true);
        b.Height = 42;
        return b;
    }

    private void Add()
    {
        if (word.Text.Trim().Length == 0) return;
        Store.AddWord(word.Text, heard.Text);
        word.Text = ""; heard.Text = "";
        word.Focus(FocusState.Programmatic);
    }

    private void PaintList()
    {
        listArea.Children.Clear();
        listArea.RowDefinitions.Clear();
        if (Store.Dictionary.Count == 0) { listArea.Children.Add(Empty()); return; }

        listArea.RowSpacing = 20;
        listArea.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        listArea.RowDefinitions.Add(new RowDefinition());
        var top = new Grid();
        find = new TextBox { Style = Ui.Style("PlainFieldStyle"), PlaceholderText = "Find a word", FontFamily = Ui.Font("Geist"), FontSize = 13, Foreground = Br("Ink"), Text = query };
        find.TextChanged += (_, _) => { query = find.Text; PaintGrid(); };
        var findRow = new Grid { ColumnSpacing = 8 };
        findRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        findRow.ColumnDefinitions.Add(new ColumnDefinition());
        findRow.Children.Add(Ui.Icon("hi-search", 15, Br("Muted")));
        Grid.SetColumn(find, 1); findRow.Children.Add(find);
        var findBox = Widgets.Box(findRow, this, "Sunken", 9, new Thickness(10, 0, 10, 0));
        findBox.Width = 240; findBox.Height = 32; findBox.HorizontalAlignment = HorizontalAlignment.Left;
        top.Children.Add(findBox);
        var most = Ui.Row(6, Ui.Icon("hi-chart", 14, Br("Muted")), Ui.Text("Most used first", 12, "regular", Br("Muted")));
        most.HorizontalAlignment = HorizontalAlignment.Right;
        top.Children.Add(most);
        listArea.Children.Add(top);

        var scroll = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Content = grid };
        Grid.SetRow(scroll, 1);
        listArea.Children.Add(scroll);
        PaintGrid();
    }

    private readonly Grid grid = new() { ColumnSpacing = 10, RowSpacing = 10, Padding = new Thickness(0, 0, 14, 24) };

    private void PaintGrid()
    {
        var shown = (query.Length == 0 ? Store.Dictionary : Store.Dictionary.Where(e =>
            e.Word.Contains(query, StringComparison.CurrentCultureIgnoreCase) || e.HeardAs.Any(h => h.Contains(query, StringComparison.CurrentCultureIgnoreCase))))
            .Select(e => (entry: e, uses: Usage(e))).OrderByDescending(t => t.uses).ToList();
        bool rise = !risen;
        risen = true;
        int most = Math.Max(shown.Select(t => t.uses).DefaultIfEmpty(1).Max(), 1);
        grid.Children.Clear();
        grid.ColumnDefinitions.Clear();
        grid.RowDefinitions.Clear();
        for (int c = 0; c < 4; c++) grid.ColumnDefinitions.Add(new ColumnDefinition());
        for (int i = 0; i < shown.Count; i++)
        {
            if (i % 4 == 0) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var card = Card(shown[i].entry, shown[i].uses, most);
            if (rise) Motion.SetRise(card, Math.Min(i, 12) * 0.03);
            Grid.SetColumn(card, i % 4); Grid.SetRow(card, i / 4);
            grid.Children.Add(card);
        }
    }

    private FrameworkElement Card(DictionaryEntry e, int uses, int most)
    {
        var letter = Ui.Text(e.Word.Length > 0 ? e.Word[..1].ToUpperInvariant() : "?", 17, "serif", Br("AccentText"));
        letter.HorizontalAlignment = HorizontalAlignment.Center;
        var badge = new Border { Width = 32, Height = 32, CornerRadius = new CornerRadius(9), Background = Br("AccentSoft"), Child = letter };
        var names = Ui.Column(1, Ui.Text(e.Word, 14, "semibold", Br("Ink")),
                              Ui.Text(e.HeardAs.Count == 0 ? "Always spelled this way" : "Fixes " + string.Join(", ", e.HeardAs), 11, "regular", Br("Muted")));
        var remove = Ui.Plain(Ui.Icon("hi-close", 13, Br("Muted")), () => Store.RemoveWord(e), $"Remove {e.Word}");
        var top = new Grid { ColumnSpacing = 10 };
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.ColumnDefinitions.Add(new ColumnDefinition());
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.Children.Add(badge);
        Grid.SetColumn(names, 1); top.Children.Add(names);
        Grid.SetColumn(remove, 2); top.Children.Add(remove);

        var bar = new Grid { ColumnSpacing = 8 };
        bar.ColumnDefinitions.Add(new ColumnDefinition());
        bar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(30) });
        var fill = Widgets.Bar(Math.Max(0.0, (double)uses / most), this, height: 5);
        if (uses == 0) ((Border)fill.Children[1]).Width = 4;
        bar.Children.Add(fill);
        var count = Ui.Text($"{uses}×", 11, "regular", Br("Muted"));
        count.HorizontalAlignment = HorizontalAlignment.Right;
        Grid.SetColumn(count, 1); bar.Children.Add(count);

        return Widgets.Card(Ui.Column(10, top, bar), padding: 14);
    }

    private FrameworkElement Empty()
    {
        var title = Ui.Text("Teach Sayd your words", 30, "serif", Br("Ink"));
        title.HorizontalAlignment = HorizontalAlignment.Center;
        var text = Ui.Text("Add names, brands and terms. Type the word the way it should look, and how speech gets it wrong if you know.", 13, "regular", Br("Muted"), wrap: true);
        text.TextAlignment = TextAlignment.Center; text.MaxWidth = 420; text.HorizontalAlignment = HorizontalAlignment.Center;
        var first = new Button { Style = Ui.Style("PrimaryButton"), Content = "Add your first word", Background = Br("Ink"), Foreground = Br("Bg"), HorizontalAlignment = HorizontalAlignment.Center };
        Motion.SetLift(first, true);
        first.Click += (_, _) => word.Focus(FocusState.Programmatic);
        var circle = Widgets.Circle("hi-dictionary", 40, 96, "AccentSoft", "AccentText", this);
        circle.HorizontalAlignment = HorizontalAlignment.Center;
        var empty = Widgets.Empty(Ui.Column(14, circle, title, text, first), this);
        empty.Margin = new Thickness(0, 0, 0, 24);
        return empty;
    }
}
