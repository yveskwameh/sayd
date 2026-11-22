using System;
using System.Collections.Generic;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using static Sayd.SettingsParts;

namespace Sayd;

/// Settings, Plan and account (PlanAccountPane in AccountViews.swift): who you are, your plan and the week's cloud words,
/// upgrading through Polar's checkout in the browser, billing, version, feedback, deleting the account, and the credit.
internal sealed class PlanAccountPane : UserControl
{
    private readonly Panel overlay;
    private readonly Action reload;
    private readonly StackPanel col = new() { Spacing = 14 };
    private bool yearly;
    private bool editingName;
    private string? paying;

    private static readonly string[] FreeItems =
    {
        "Unlimited private dictation on this PC", $"{Pricing.FreeCloudWordsText} cloud words a week",
        "Streaks, coach and Dictionary", "Instant writing style",
        "1,000 Pro words a week to try Pro", "Pidgin to English",
    };
    private static readonly string[] ProItems =
    {
        "Unlimited cloud words", "Polish, Structure and your own writing styles",
        "Restyle any past dictation", "A Dictionary that fills itself",
        "AI summary of your week and your notes", "Priority speed on the fastest models",
    };

    public PlanAccountPane(Panel overlay, Action reload)
    {
        this.overlay = overlay;
        this.reload = reload;
        Content = col;
        Loaded += (_, _) =>
        {
            Build();
            Account.Changed += Rebuild;
            // Opening Plan and account shows the latest plan, words and prices (at most every 20 seconds).
            if ((DateTime.Now - lastRefresh).TotalSeconds > 20) { lastRefresh = DateTime.Now; _ = Account.Refresh(); }
        };
        Unloaded += (_, _) => { Account.Changed -= Rebuild; Updates.Changed -= OnUpdates; };
        Loaded += (_, _) => Updates.Changed += OnUpdates;
    }

    private Brush Br(string k) => Ui.Br(k, this);
    private static DateTime lastRefresh = DateTime.MinValue;
    /// Update status changes redraw the pane, but not every download percent.
    private string updateLine = "";
    private void OnUpdates()
    {
        var line = Updates.Now == Updates.State.Downloading ? "downloading" : Updates.StatusLine;
        if (line == updateLine) return;
        updateLine = line;
        Rebuild();
    }

    private void Rebuild() => DispatcherQueue.TryEnqueue(() => { if (!editingName) Build(); });

    private void Build()
    {
        col.Children.Clear();
        col.Children.Add(AccountCard());
        if (Account.IsPro) { col.Children.Add(ProPlanCard()); col.Children.Add(Simple("hi-sparkles", "Thank you for backing Sayd", "Pro keeps Sayd independent and helps build the Windows app.", null)); }
        else { col.Children.Add(FreePlanCard()); col.Children.Add(UpgradeCard()); col.Children.Add(FoundingCard()); }

        // Gifts (Yves, 9 Nov 2026): give a pass on the website, or open one with its code.
        var gifts = new List<UIElement>
        {
            Row(this, "hi-gift", "Give Pro as a gift", "3 or 12 months for someone else, paid once. We email it, or you hand it over",
                Secondary("Give", () => _ = Windows.System.Launcher.LaunchUriAsync(new Uri(Account.GiftPage))), divider: Account.SignedIn),
        };
        if (Account.SignedIn)
            gifts.Add(Row(this, "hi-key", "Have a code?", "A gift, or a free Pro code someone gave you. Pro starts straight away",
                Secondary("Enter code", () => Overlays.GiftCode(overlay)), divider: false));
        col.Children.Add(Group(this, null, gifts.ToArray()));

        // Help (Android build 22): feedback goes to the dashboard and Yves's email, and Rate Sayd opens the Microsoft
        // Store review page in the Store build (Feedback.ReviewUrl).
        var help = new List<UIElement>
        {
            Row(this, "hi-message", "Send feedback", "Tell us what to fix or add. Yves reads every message",
                Secondary("Write", () =>
                {
                    if (Account.SignedIn) App.Shared.OpenFeedback(Feedback.Source.Settings);
                    else _ = Windows.System.Launcher.LaunchUriAsync(new Uri($"mailto:hello@getsayd.xyz?subject={Uri.EscapeDataString($"Sayd feedback ({SaydApi.AppVersion})")}"));
                }), divider: Feedback.ReviewUrl != null),
        };
        if (Feedback.ReviewUrl != null)
            help.Add(Row(this, "hi-star", "Rate Sayd", "A review in the Microsoft Store helps other people find Sayd",
                Secondary("Rate", () => Feedback.OpenReview()), divider: false));
        col.Children.Add(Group(this, "Help", help.ToArray()));

        col.Children.Add(Group(this, null,
            Row(this, "hi-info", "Version", $"Sayd {SaydApi.AppVersion}. {Updates.StatusLine}",
                Updates.Now == Updates.State.Ready ? Primary("Restart to update", Updates.Restart)
                : Updates.Now is Updates.State.Checking or Updates.State.Downloading or Updates.State.NotInstalled ? null
                : Secondary("Check for updates", () => _ = Updates.Check(manual: true)), divider: false)));

        if (Account.SignedIn)
            col.Children.Add(Group(this, null, Row(this, "hi-trash", "Delete account", "Removes your account and everything Sayd keeps about it",
                Secondary("Delete", AskToDelete), divider: false)));

        // Credit
        var credit = new Grid { ColumnSpacing = 16 };
        credit.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        credit.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        credit.ColumnDefinitions.Add(new ColumnDefinition());
        credit.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        credit.Children.Add(new Image { Height = 22, VerticalAlignment = VerticalAlignment.Center,
            Source = new SvgImageSource(new Uri("ms-appx:///Assets/Brand/" + (ActualTheme == ElementTheme.Dark ? "Wordmark-dark.svg" : "Wordmark-light.svg"))) });
        var bar = new Border { Width = 1, Height = 36, Background = Br("Line") };
        Grid.SetColumn(bar, 1); credit.Children.Add(bar);
        var who = Ui.Column(3, Ui.Text("Designed and built by Yves Kwameh", 13, "semibold", Br("Ink")), Ui.Text("Builder of Sayd", 12, "regular", Br("Muted")));
        who.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(who, 2); credit.Children.Add(who);
        var arrow = Ui.Icon("hi-arrow", 13, Br("Ink"));
        arrow.RenderTransform = new RotateTransform { Angle = -45, CenterX = 6.5, CenterY = 6.5 };
        var site = new Button { Style = Ui.Style("SecondaryButton"), Content = Ui.Row(6, Ui.Text("yveskwameh.com", 13, "semibold", Br("Ink")), arrow) };
        Motion.SetLift(site, true);
        ToolTipService.SetToolTip(site, "Opens Yves's website");
        site.Click += (_, _) => _ = Windows.System.Launcher.LaunchUriAsync(new Uri("https://yveskwameh.com"));
        Grid.SetColumn(site, 3); credit.Children.Add(site);
        col.Children.Add(Widgets.Card(credit));
    }

    private Border Card(UIElement child) => new()
    {
        Padding = new Thickness(18), CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1),
        Background = Br("Surface"), BorderBrush = Br("Line"), Child = child,
    };

    private FrameworkElement YourPlanTag() => new Border
    {
        Height = 22, Padding = new Thickness(8, 0, 8, 0), CornerRadius = new CornerRadius(11), BorderThickness = new Thickness(1), BorderBrush = Br("Line"),
        VerticalAlignment = VerticalAlignment.Center, Child = Ui.Text("Your plan", 11, "semibold", Br("Muted")),
    };

    // MARK: Account

    private FrameworkElement AccountCard()
    {
        var grid = new Grid { ColumnSpacing = 14, Padding = new Thickness(16, 14, 16, 14) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var initials = Ui.Text(Account.SignedIn ? Account.Initials : "?", 14, "bold", Br("AccentText"));
        initials.HorizontalAlignment = HorizontalAlignment.Center;
        grid.Children.Add(new Border { Width = 40, Height = 40, CornerRadius = new CornerRadius(20), Background = Br("AccentSoft"), Child = initials });

        if (!Account.SignedIn)
        {
            var t = Ui.Text("Not signed in", 14, "semibold", Br("Ink"));
            Grid.SetColumn(t, 1); grid.Children.Add(t);
        }
        else if (editingName)
        {
            var field = new TextBox { Style = Ui.Style("SaydField"), Text = Account.Name ?? "", PlaceholderText = "Full name", Width = 260 };
            Motion.SetField(field, true);
            var error = Ui.Text("", 12, "regular", Br("WarnText"));
            error.Visibility = Visibility.Collapsed;
            async void save()
            {
                var name = field.Text.Trim();
                if (name.Length == 0) return;
                try { await SaydApi.SetName(name); editingName = false; App.Shared.Flash("Name saved"); Build(); }
                catch (Exception e) { error.Text = e.Message; error.Visibility = Visibility.Visible; }
            }
            field.KeyDown += (_, e) =>
            {
                if (e.Key == Windows.System.VirtualKey.Enter) { e.Handled = true; save(); }
                if (e.Key == Windows.System.VirtualKey.Escape) { e.Handled = true; editingName = false; Build(); }
            };
            var cancel = Ui.Plain(Ui.Text("Cancel", 12.5, "semibold", Br("Muted")), () => { editingName = false; Build(); });
            var editor = Ui.Column(6, Ui.Row(8, field, Secondary("Save", save), cancel), error);
            Grid.SetColumn(editor, 1); grid.Children.Add(editor);
            field.Loaded += (_, _) => { field.Focus(FocusState.Programmatic); field.SelectAll(); };
        }
        else
        {
            var edit = Ui.Plain(Ui.Text("Edit", 12, "semibold", Br("AccentText")), () => { editingName = true; Build(); });
            var names = Ui.Column(2, Ui.Row(8, Ui.Text(Account.Name ?? "", 14, "semibold", Br("Ink")), edit), Ui.Text(Account.SignedInLine, 12, "regular", Br("Muted")));
            names.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(names, 1); grid.Children.Add(names);
            var signOut = new Button { Style = Ui.Style("SecondaryButton"), Content = Ui.Row(6, Ui.Icon("hi-logout", 14, Br("Ink")), Ui.Text("Sign out", 13, "semibold", Br("Ink"))), VerticalAlignment = VerticalAlignment.Center };
            Motion.SetLift(signOut, true);
            signOut.Click += (_, _) => Widgets.Confirm(overlay, "Sign out of Sayd?",
                "You'll sign in again to keep dictating. Your history, Dictionary and settings stay on this PC.", "Sign out",
                async () => { await SaydApi.SignOut(); reload(); }, icon: "hi-logout", destructive: false);
            Grid.SetColumn(signOut, 2); grid.Children.Add(signOut);
        }
        return new Border { CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1), Background = Br("Surface"), BorderBrush = Br("Line"), Child = grid };
    }

    private async void AskToDelete()
    {
        string plan = Account.Plan switch
        {
            "pro" => " Your Pro subscription stops today and you won't be charged again.",
            "founder" => " You give up your founding member place and Pro for life.",
            _ => "",
        };
        Widgets.Confirm(overlay, "Delete your account?",
            $"This deletes your Sayd account and everything Sayd keeps about it.{plan} Your history, Dictionary and settings stay on this PC. This can't be undone.",
            "Delete account", async () =>
            {
                try { await Account.DeleteAccount(); App.Shared.Flash("Your account is deleted"); reload(); }
                catch (Exception e) { App.Shared.Flash(e.Message); }
            });
        await System.Threading.Tasks.Task.CompletedTask;
    }

    // MARK: Free

    private FrameworkElement FreePlanCard()
    {
        bool limit = Account.LimitReached;
        var head = Ui.Row(8, Ui.Text("Sayd Free", 24, "serif", Br("Ink")), YourPlanTag());
        var resets = Ui.Text("Resets every Monday", 12, "regular", Br("Muted"));
        resets.Margin = new Thickness(0, 4, 0, 0);

        var meter = new Grid();
        var line = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 13, Foreground = Br("Ink") };
        line.Inlines.Add(new Run { Text = Account.CloudWords.ToString("N0"), FontFamily = Ui.Font("GeistSemiBold") });
        line.Inlines.Add(new Run { Text = $" of {Pricing.FreeCloudWordsText} cloud words this week" });
        meter.Children.Add(line);
        var left = Ui.Text(limit ? "Back on Monday" : $"{Account.CloudLeft:N0} left", 13, "regular", Br("Muted"));
        left.HorizontalAlignment = HorizontalAlignment.Right;
        meter.Children.Add(left);
        var note = new Grid { ColumnSpacing = 8 };
        note.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        note.ColumnDefinitions.Add(new ColumnDefinition());
        note.Children.Add(Ui.Icon("hi-laptop", 15, Br("Muted")));
        var nt = Ui.Text(limit ? "Used up for this week. Sayd is working in private mode on your PC until Monday."
                               : "When they run out, Sayd keeps working in private mode on your PC.", 12.5, "regular", Br("Muted"), wrap: true);
        Grid.SetColumn(nt, 1); note.Children.Add(nt);
        // The weekly taste of Pro (Yves, 9 Nov 2026).
        int tasted = Math.Min(Account.TasteWords, Account.WeeklyProTaste);
        var tasteMeter = new Grid();
        var tl = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 13, Foreground = Br("Ink") };
        tl.Inlines.Add(new Run { Text = tasted.ToString("N0"), FontFamily = Ui.Font("GeistSemiBold") });
        tl.Inlines.Add(new Run { Text = $" of {Account.WeeklyProTaste:N0} Pro words this week" });
        tasteMeter.Children.Add(tl);
        var tleft = Ui.Text(Account.TasteLeft == 0 ? "Back on Monday" : $"{Account.TasteLeft:N0} left", 13, "regular", Br("Muted"));
        tleft.HorizontalAlignment = HorizontalAlignment.Right;
        tasteMeter.Children.Add(tleft);
        var tasteNote = new Grid { ColumnSpacing = 8 };
        tasteNote.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        tasteNote.ColumnDefinitions.Add(new ColumnDefinition());
        tasteNote.Children.Add(Ui.Icon("hi-sparkles", 15, Br("Muted")));
        var tn = Ui.Text("A taste of Polish, Structure and Pidgin written like Pro. Then Instant until Monday.", 12.5, "regular", Br("Muted"), wrap: true);
        Grid.SetColumn(tn, 1); tasteNote.Children.Add(tn);
        var divider = new Border { Height = 1, Background = Br("Line"), Margin = new Thickness(0, 4, 0, 4) };
        var box = Widgets.Box(Ui.Column(10, meter, Track(Account.UsedFraction, false), note, divider, tasteMeter,
                                        Track((double)tasted / Account.WeeklyProTaste, false, "Gold"), tasteNote), this, "Bg", 12, new Thickness(14), line: true);
        box.Margin = new Thickness(0, 16, 0, 14);
        return Card(Ui.Column(0, head, resets, box, CheckGrid(FreeItems)));
    }

    /// The weekly cloud word bar. Pro shows a dashed, never-ending bar (WordTrack).
    private FrameworkElement Track(double fraction, bool unlimited, string color = "Accent")
    {
        var grid = new Grid { Height = 8 };
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(4), Background = Br("Sunken") });
        if (unlimited)
        {
            var dashes = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4 };
            for (int i = 0; i < 60; i++) dashes.Children.Add(new Border { Width = 10, CornerRadius = new CornerRadius(4), Background = Br("Accent") });
            grid.Children.Add(dashes);
            grid.SizeChanged += (_, e) => grid.Clip = new RectangleGeometry { Rect = new Windows.Foundation.Rect(0, 0, e.NewSize.Width, 8) };
            return grid;
        }
        var fill = new Border { CornerRadius = new CornerRadius(4), Background = Br(color), HorizontalAlignment = HorizontalAlignment.Left, Width = 0 };
        grid.Children.Add(fill);
        grid.SizeChanged += (_, e) => Tween.Spring(fill, fill.Width, fraction > 0 ? Math.Max(8, e.NewSize.Width * fraction) : 0, 0.9, 0.15, w => fill.Width = Math.Max(0, w), delay: 0.15);
        return grid;
    }

    private FrameworkElement CheckGrid(string[] items)
    {
        var grid = new Grid { ColumnSpacing = 16, RowSpacing = 9 };
        grid.ColumnDefinitions.Add(new ColumnDefinition()); grid.ColumnDefinitions.Add(new ColumnDefinition());
        for (int i = 0; i < items.Length; i++)
        {
            if (i % 2 == 0) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var item = new Grid { ColumnSpacing = 8 };
            item.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            item.ColumnDefinitions.Add(new ColumnDefinition());
            item.Children.Add(new Border { Width = 18, Height = 18, CornerRadius = new CornerRadius(9), Background = Br("AccentSoft"), VerticalAlignment = VerticalAlignment.Top,
                                           Child = Ui.Icon("hi-check", 11, Br("AccentText")) });
            var t = Ui.Text(items[i], 13, "regular", Br("Ink"), wrap: true);
            t.VerticalAlignment = VerticalAlignment.Top;
            Grid.SetColumn(t, 1); item.Children.Add(t);
            Grid.SetColumn(item, i % 2); Grid.SetRow(item, i / 2);
            grid.Children.Add(item);
        }
        return grid;
    }

    private FrameworkElement Guarantee(bool compact = false)
    {
        var row = Ui.Row(compact ? 4 : 5, Ui.Icon("hi-shield", compact ? 11 : 12, Br("Muted")), Ui.Text(Pricing.GuaranteeText, compact ? 11 : 11.5, "regular", Br("Muted")));
        return row;
    }

    private async void Pay(string purchase)
    {
        if (paying != null) return;
        paying = purchase;
        Build();
        try { await Account.OpenCheckout(purchase); App.Shared.Flash("Checkout opened in your browser"); }
        catch (Exception e) { App.Shared.Flash(e.Message); }
        paying = null;
        Build();
    }

    private FrameworkElement UpgradeCard()
    {
        var head = new Grid();
        head.Children.Add(Ui.Row(8, Ui.Text("Sayd", 24, "serif", Br("Ink")), new ProBadge { Large = true, VerticalAlignment = VerticalAlignment.Center }));
        var billing = new Segments(new List<(string?, string, string)> { (null, "Monthly", ""), (null, $"Yearly, save {Pricing.YearlySavingPercent}%", "") },
                                   yearly ? 1 : 0, i => { yearly = i == 1; Build(); }) { HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center };
        head.Children.Add(billing);
        var price = Ui.Row(6, Ui.Text(yearly ? Pricing.YearlyPrice : Pricing.MonthlyPrice, 40, "serif", Br("Ink")),
                           Ui.Text(yearly ? $"a year, which is {Pricing.YearlyPerMonth} a month" : "a month", 13, "regular", Br("Muted")));
        ((FrameworkElement)price.Children[1]).VerticalAlignment = VerticalAlignment.Bottom;
        ((FrameworkElement)price.Children[1]).Margin = new Thickness(0, 0, 0, 10);
        price.Margin = new Thickness(0, 14, 0, 14);
        var buy = new Button { Style = Ui.Style("BigGreenButton"), HorizontalAlignment = HorizontalAlignment.Stretch, Margin = new Thickness(0, 18, 0, 0) };
        var label = Ui.Row(8);
        if (paying is "monthly" or "yearly") label.Children.Add(new Spinner { Color = Br("OnAccent") });
        label.Children.Add(Ui.Text("Upgrade to Pro", 15, "semibold", Br("OnAccent")));
        buy.Content = label;
        buy.IsEnabled = paying == null;
        Motion.SetLift(buy, true);
        buy.Click += (_, _) => Pay(yearly ? "yearly" : "monthly");
        var g = Guarantee(); g.HorizontalAlignment = HorizontalAlignment.Center; g.Margin = new Thickness(0, 12, 0, 0);
        var small = Ui.Text("Checkout opens in your browser. Our payment partner handles the payment securely.", 11.5, "regular", Br("Muted"), wrap: true);
        small.HorizontalAlignment = HorizontalAlignment.Center; small.TextAlignment = TextAlignment.Center; small.Margin = new Thickness(0, 6, 0, 0);
        var column = Ui.Column(0, head, price, CheckGrid(ProItems), buy, g);
        if (Account.SignedIn)
        {
            var ask = new TextBlock { FontFamily = Ui.Font("GeistMedium"), FontSize = 12 };
            ask.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "Questions about Pro? ", Foreground = Br("Muted") });
            ask.Inlines.Add(new Microsoft.UI.Xaml.Documents.Run { Text = "Tell us", Foreground = Br("AccentText") });
            var link = Ui.Plain(ask, () => App.Shared.OpenFeedback(Feedback.Source.Pro));
            link.HorizontalAlignment = HorizontalAlignment.Center;
            link.Margin = new Thickness(0, 8, 0, 0);
            column.Children.Add(link);
        }
        column.Children.Add(small);
        return Card(column);
    }

    private FrameworkElement FoundingCard()
    {
        var b = new Button { Style = Ui.Style("SecondaryButton"), VerticalAlignment = VerticalAlignment.Center };
        var label = Ui.Row(6);
        if (paying == "founder") label.Children.Add(new Spinner());
        label.Children.Add(Ui.Text("Become a founder", 13, "semibold", Br("Ink")));
        b.Content = label;
        b.IsEnabled = paying == null;
        Motion.SetLift(b, true);
        b.Click += (_, _) => Pay("founder");
        return Simple("hi-crown", "Founding member", $"Pro for life for a one-time {Pricing.FoundingPrice}. Only the first {Pricing.FoundingPlacesText} people.", b, guarantee: true);
    }

    private FrameworkElement Simple(string icon, string title, string text, UIElement? trailing, bool guarantee = false)
    {
        var grid = new Grid { ColumnSpacing = 14 };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var tile = Ui.Tile(icon, 20, 40, 12, Br("AccentSoft"), Br("AccentText"));
        tile.VerticalAlignment = VerticalAlignment.Center;
        grid.Children.Add(tile);
        var texts = Ui.Column(3, Ui.Text(title, 13, "semibold", Br("Ink")), Ui.Text(text, 12.5, "regular", Br("Muted"), wrap: true));
        if (guarantee) { var gl = Guarantee(); gl.Margin = new Thickness(0, 3, 0, 0); texts.Children.Add(gl); }
        texts.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(texts, 1); grid.Children.Add(texts);
        if (trailing is FrameworkElement t) { Grid.SetColumn(t, 2); grid.Children.Add(t); }
        return Card(grid);
    }

    // MARK: Pro

    private FrameworkElement ProPlanCard()
    {
        var head = new Grid();
        head.Children.Add(Ui.Row(8, Ui.Text("Sayd", 24, "serif", Br("Ink")), new ProBadge { Large = true, VerticalAlignment = VerticalAlignment.Center }, YourPlanTag()));
        if (Account.Plan == "founder" && Account.FounderSeat != null)
        {
            var shareCard = new Button { Style = Ui.Style("SecondaryButton"), HorizontalAlignment = HorizontalAlignment.Right,
                                         Content = Ui.Row(6, Ui.Icon("hi-download", 14, Br("Ink")), Ui.Text("Share my card", 13, "semibold", Br("Ink"))) };
            Motion.SetLift(shareCard, true);
            ToolTipService.SetToolTip(shareCard, "Your founding member card as an image");
            shareCard.Click += (_, _) => App.Shared.Share(SharePlace.Founder);
            head.Children.Add(shareCard);
        }
        if (Account.Plan != "founder" && !Account.OnPass)
        {
            var manage = Secondary("Manage billing", async () => { try { await Account.OpenBillingPortal(); } catch (Exception e) { App.Shared.Flash(e.Message); } });
            manage.HorizontalAlignment = HorizontalAlignment.Right;
            head.Children.Add(manage);
        }
        var sub = Ui.Text(ProSubline(), 12, "regular", Br("Muted"));
        sub.Margin = new Thickness(0, 4, 0, 0);
        var parts = Ui.Column(0, head, sub);
        if (Account.Plan != "founder" && !Account.OnPass && Account.EndsAt is DateTime ends) parts.Children.Add(EndingNotice(ends));

        var meter = new Grid();
        var line = new TextBlock { FontFamily = Ui.Font("Geist"), FontSize = 13, Foreground = Br("Ink") };
        line.Inlines.Add(new Run { Text = Account.CloudWords.ToString("N0"), FontFamily = Ui.Font("GeistSemiBold") });
        line.Inlines.Add(new Run { Text = " cloud words this week" });
        meter.Children.Add(line);
        var unl = Ui.Text("Unlimited", 13, "regular", Br("Muted"));
        unl.HorizontalAlignment = HorizontalAlignment.Right;
        meter.Children.Add(unl);
        var box = Widgets.Box(Ui.Column(10, meter, Track(1, true)), this, "Bg", 12, new Thickness(14), line: true);
        box.Margin = new Thickness(0, 16, 0, 14);
        parts.Children.Add(box);
        parts.Children.Add(CheckGrid(ProItems));
        return Card(parts);
    }

    private static string ProSubline()
    {
        if (Account.Plan == "founder") return "Founding member · Pro for life";
        // A gift or a pass: paid once, nothing renews.
        if (Account.OnPass) return Account.EndsAt is DateTime passEnds ? $"Pro pass · Ends {passEnds:d MMMM yyyy}, nothing renews" : "Pro pass";
        string price = Account.PaidCents is int c ? $"{Pricing.Dollars(c)} {(Account.Billing == "yearly" ? "a year" : "a month")}"
                     : Account.Billing == "yearly" ? Pricing.YearlyText : Pricing.MonthlyText;
        if (Account.EndsAt is DateTime ends) return $"{price} · Cancelled, ends {ends:d MMMM yyyy}";
        return Account.RenewsAt is DateTime renews ? $"{price} · Renews {renews:d MMMM yyyy}" : price;
    }

    private FrameworkElement EndingNotice(DateTime ends)
    {
        var grid = new Grid { ColumnSpacing = 12 };
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.Children.Add(Ui.Column(2, Ui.Text($"Pro ends on {ends:d MMMM yyyy}", 13, "semibold", Br("Ink")),
            Ui.Text("You keep everything in Pro until then. After that, Sayd switches to Free.", 12.5, "regular", Br("Muted"), wrap: true)));
        var keep = Secondary("Keep Pro", async () =>
        {
            try { await Account.ResumePro(); App.Shared.Flash("Pro will renew as usual"); Build(); }
            catch (Exception e) { App.Shared.Flash(e.Message); }
        });
        keep.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(keep, 1); grid.Children.Add(keep);
        return new Border
        {
            Margin = new Thickness(0, 14, 0, 0), Padding = new Thickness(14), CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(1),
            Background = Ui.Alpha("AccentSoft", this, 0.55), BorderBrush = Br("Line"), Child = grid,
        };
    }
}
