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
        Loaded += (_, _) => { Build(); Store.Changed += Refresh; WordLearner.Changed += Refresh; WordLearner.Learn(force: true); };
        Unloaded += (_, _) => { Store.Changed -= Refresh; WordLearner.Changed -= Refresh; };
        Ui.RebuildOnTheme(this, Build);
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private static string CountText() => Store.Dictionary.Count == 1 ? "1 word" : $"{Store.Dictionary.Count} words";
    private void Refresh() => DispatcherQueue.TryEnqueue(() => { countPill.Text = CountText(); PaintFound(); PaintList(); });
    private readonly Grid foundArea = new();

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
        countPill = new Pill { Icon = "hi-dictionary", Text = CountText(), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Bottom };
        countPill.IconBrush = Br("AccentText");
        var head = new Grid();
        head.Children.Add(title);
        var right = Ui.Row(14, countPill);
        right.HorizontalAlignment = HorizontalAlignment.Right; right.VerticalAlignment = VerticalAlignment.Bottom;
        if (Account.IsPro)
        {
            // The Dictionary fills itself (Pro): Sayd adds names and words you use often.
            var learn = new SaydSwitch { IsOn = Settings.Current.LearnWords, VerticalAlignment = VerticalAlignment.Center };
            learn.Toggled += on => { Settings.Current.LearnWords = on; Settings.Current.Save(); if (on) WordLearner.Learn(force: true); PaintFound(); };
            var learnRow = Ui.Row(8, Ui.Text("Learn my words", 13, "medium", Br("Muted")), learn);
            ToolTipService.SetToolTip(learnRow, "Sayd adds names and words you use often, from your dictations on this PC");
            right.Children.Insert(0, learnRow);
        }
        head.Children.Add(right);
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
        // The found-words card sits under the fields, in the same row, so the gap only shows when it does.
        var fieldsAndFound = new StackPanel();
        fieldsAndFound.Children.Add(fields);
        Ui.Attach(fieldsAndFound, foundArea);
        Grid.SetRow(fieldsAndFound, 1);
        root.Children.Add(fieldsAndFound);

        Grid.SetRow(listArea, 2);
        Ui.Attach(root, listArea);
        PaintFound();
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

        var scroll = Ui.ScrollAround(grid);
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
                              Ui.Text(e.HeardAs.Count == 0 ? (e.Learned == true ? "Learned from your dictations" : "Always spelled this way")
                                                           : "Fixes " + string.Join(", ", e.HeardAs), 11, "regular", Br("Muted")));
        var removeButton = Ui.Plain(Ui.Icon("hi-close", 13, Br("Muted")), () => Store.RemoveWord(e), $"Remove {e.Word}");
        FrameworkElement remove = removeButton;
        if (e.Learned == true)
        {
            var spark = Ui.Icon("hi-sparkles", 13, Br("AccentText"));
            ToolTipService.SetToolTip(spark, "Sayd learned this word");
            remove = Ui.Row(8, spark, removeButton);
        }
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

    /// What Sayd found in your dictations. Free: the words with the Pro chip and See Pro.
    /// Pro with learning switched off: click a word to add it, or turn learning on.
    private void PaintFound()
    {
        foundArea.Children.Clear();
        var found = WordLearner.FoundWords;
        bool pro = Account.IsPro;
        if (found.Count == 0 || (pro && Settings.Current.LearnWords)) return;

        var title = Ui.Text(found.Count == 1 ? "Sayd found a word you use often" : $"Sayd found {found.Count} words you use often", 14, "semibold", Br("Ink"));
        var titleRow = Ui.Row(8, title);
        if (!pro) titleRow.Children.Add(new ProBadge { VerticalAlignment = VerticalAlignment.Center });
        var note = Ui.Text(pro ? "Click a word to add it, or let Sayd add words like these by itself."
                               : "With Pro, your Dictionary fills itself with the names and words you use, so they're always spelled right.", 12.5, "regular", Br("Muted"), wrap: true);
        var chips = Ui.Row(6);
        foreach (var f in found.Take(6))
        {
            var content = Ui.Row(5);
            if (pro) content.Children.Add(Ui.Icon("hi-plus", 11, Br("Ink")));
            content.Children.Add(Ui.Text(f.Word, 12, "semibold", Br("Ink")));
            content.Children.Add(Ui.Text($"{f.Uses}×", 11, "regular", Br("Muted")));
            var chip = new Border { Height = 26, Padding = new Thickness(10, 0, 10, 0), CornerRadius = new CornerRadius(13), Background = Br("Sunken"), Child = content };
            if (pro) { var take = f; chips.Children.Add(Ui.Plain(chip, () => WordLearner.Take(take), $"Add {f.Word}")); }
            else chips.Children.Add(chip);
        }
        if (found.Count > 6) chips.Children.Add(Ui.Text($"+{found.Count - 6} more", 12, "regular", Br("Muted")));

        var action = new Button { Style = Ui.Style("SecondaryButton"), Content = pro ? "Turn on learning" : "See Pro", VerticalAlignment = VerticalAlignment.Center };
        Motion.SetLift(action, true);
        action.Click += (_, _) =>
        {
            if (!pro) { App.Shared.OpenPage("Settings", "account"); return; }
            Settings.Current.LearnWords = true; Settings.Current.Save();
            Build();
            WordLearner.Learn(force: true);
        };

        var grid = new Grid { ColumnSpacing = 16 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var tile = Ui.Tile("hi-sparkles", 18, 40, 11, Br("AccentSoft"), Br("AccentText"));
        tile.VerticalAlignment = VerticalAlignment.Center;
        grid.Children.Add(tile);
        var text = Ui.Column(8, titleRow, note, chips);
        Grid.SetColumn(text, 1); grid.Children.Add(text);
        Grid.SetColumn(action, 2); grid.Children.Add(action);
        var card = Widgets.Box(grid, this, "Surface", 16, new Thickness(16), line: true);
        card.Margin = new Thickness(0, 20, 0, 0);
        Motion.SetRise(card, 0);
        foundArea.Children.Add(card);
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
