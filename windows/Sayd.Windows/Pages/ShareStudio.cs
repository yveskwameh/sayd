using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Numerics;
using System.Runtime.InteropServices.WindowsRuntime;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage.Streams;

namespace Sayd;

/// The share window (ShareStudio in ShareImages.swift, option A, d258f34): pick what to share, the look, the style and
/// the size, see the exact picture, then copy or save it. Only numbers are shared, never what you said.
internal static class ShareStudio
{
    public static void Show(Panel host, ShareRequest request)
    {
        if (host.Children.OfType<FrameworkElement>().Any(c => c.Tag as string == "share")) return;
        var theme = (FrameworkElement)host;
        Brush Br(string k) => Ui.Br(k, theme);
        var s = Settings.Current;

        var stats = Stats.Now;
        var place = request.Place;
        var design = ShareNames.Parse(s.ShareDesign, ShareDesign.Sayd);
        var background = ShareNames.Parse(s.ShareBackground, ShareBackground.Spoken);
        var size = ShareNames.Parse(s.ShareSize, ShareSize.Portrait);
        (int Seat, int Total)? founding = null;
        bool menuOpen = false;
        bool todos = false;
        var brief = Summaries.Week(stats.Week(request.WeeksAgo)[0]);

        var places = new List<SharePlace> { SharePlace.Week };
        if (brief != null) places.Add(SharePlace.Brief);
        if (stats.Streak > 0 || stats.BestStreak > 0) places.Add(SharePlace.Streak);
        places.AddRange(new[] { SharePlace.Level, SharePlace.Words, SharePlace.Year });
        if (Account.Plan == "founder" && Account.FounderSeat != null) places.Add(SharePlace.Founder);
        if (request.Gift != null) places.Add(SharePlace.Gift);
        if (!places.Contains(place)) place = places[0];

        ShareContent content() => place switch
        {
            SharePlace.Brief when brief != null => ShareContent.Brief(brief, stats, request.WeeksAgo, todos),
            SharePlace.Streak => ShareContent.Streak(stats),
            SharePlace.Level => ShareContent.Level(stats),
            SharePlace.Words => ShareContent.Words(stats),
            SharePlace.Year => ShareContent.Year(stats),
            SharePlace.Founder => ShareContent.FounderCard(founding?.Seat ?? Account.FounderSeat ?? 0, founding?.Total ?? Pricing.FoundingPlaces, Account.Name ?? "", Settings.Current.ProSince),
            SharePlace.Gift when request.Gift is Account.GiftOpened g => ShareContent.GiftCard(g, stats),
            _ => ShareContent.Week(stats, request.WeeksAgo),
        };

        // MARK: Dim and card

        var dim = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(115, 0, 0, 0)), Opacity = 0, Tag = "share" };
        Grid.SetRowSpan(dim, 99); Grid.SetColumnSpan(dim, 99);
        bool closing = false;
        void close()
        {
            if (closing) return;
            closing = true;
            Motion.FadeTo(dim, 0, 0.15);
            Motion.After(dim, 0.15, () => host.Children.Remove(dim));
        }
        dim.Tapped += (_, e) => { if (ReferenceEquals(e.OriginalSource, dim)) close(); };

        // Where full-size pictures are made for Copy and Save. Clipped to nothing, so it never shows.
        var stage = new Canvas { IsHitTestVisible = false, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top, Width = 1, Height = 1 };
        stage.Clip = new RectangleGeometry { Rect = new Windows.Foundation.Rect(0, 0, 1, 1) };
        dim.Children.Add(stage);

        var card = new Grid
        {
            Width = 980, Height = 660, CornerRadius = new CornerRadius(26), BorderThickness = new Thickness(1),
            Background = Br("Surface"), BorderBrush = Br("Line"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
        };
        card.ColumnDefinitions.Add(new ColumnDefinition());
        card.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(340) });
        void fit() { card.Width = Math.Min(980, Math.Max(640, host.ActualWidth - 48)); card.Height = Math.Min(660, Math.Max(480, host.ActualHeight - 48)); }
        fit();
        host.SizeChanged += (_, _) => fit();
        card.Tapped += (_, e) => e.Handled = true;
        dim.Children.Add(card);

        // MARK: Preview (the exact picture that will be saved)

        var previewHost = new Border { Background = Br("Sunken"), Padding = new Thickness(32) };
        card.Children.Add(previewHost);
        void redraw()
        {
            var image = ShareImage.Build(content(), design, background, size);
            previewHost.Child = new Border
            {
                CornerRadius = new CornerRadius(12), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
                BorderThickness = new Thickness(1), BorderBrush = Br("Line"),
                Child = new Viewbox { Stretch = Stretch.Uniform, Child = image },
            };
        }

        // MARK: Controls

        var controls = new Grid { Padding = new Thickness(24) };
        Grid.SetColumn(controls, 1);
        card.Children.Add(controls);
        var column = new Grid { RowSpacing = 20 };
        controls.Children.Add(column);
        void addRow(FrameworkElement e, bool star = false)
        {
            column.RowDefinitions.Add(new RowDefinition { Height = star ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
            Grid.SetRow(e, column.RowDefinitions.Count - 1);
            column.Children.Add(e);
        }
        FrameworkElement group(string title, UIElement body) => Ui.Column(8, Ui.Text(title, 12, "semibold", Br("Muted")), body);

        // Header
        var head = new Grid();
        var titleText = Ui.Text("Share", 26, "serif", Br("Ink"));
        titleText.CharacterSpacing = Ui.Tracking(-0.5, 26);
        head.Children.Add(titleText);
        var x = Ui.Plain(new Border { Width = 30, Height = 30, Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = Ui.Icon("hi-close", 16, Br("Muted")) }, close, "Close");
        x.HorizontalAlignment = HorizontalAlignment.Right;
        head.Children.Add(x);
        addRow(head);

        // What
        FrameworkElement badge(string icon, bool on = false) => new Border
        {
            Width = 32, Height = 32, CornerRadius = new CornerRadius(16), Background = Br(on ? "Accent" : "AccentSoft"),
            Child = Ui.Icon(icon, 15, Br(on ? "OnAccent" : "AccentText")),
        };
        var whatHost = new Border();
        Border whatCard = null!;
        void paintWhat()
        {
            var g = new Grid { ColumnSpacing = 11, Padding = new Thickness(10, 0, 12, 0) };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.Children.Add(badge(place.Icon()));
            var texts = Ui.Column(2, Ui.Text(place.Title(), 13.5, "semibold", Br("Ink")), Ui.Text(place.Detail(), 11.5, "regular", Br("Muted")));
            texts.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(texts, 1); g.Children.Add(texts);
            var updown = Ui.Icon("hi-updown", 15, Br("Muted"));
            Grid.SetColumn(updown, 2); g.Children.Add(updown);
            whatCard = new Border
            {
                Height = 54, CornerRadius = new CornerRadius(14), Background = Br("Surface"), Child = g,
                BorderBrush = menuOpen ? Br("Accent") : Br("Line"), BorderThickness = new Thickness(menuOpen ? 1.5 : 1),
            };
            whatCard.PointerEntered += (_, _) => { if (!menuOpen) whatCard.BorderBrush = Ui.Alpha("Accent", theme, 0.6); };
            whatCard.PointerExited += (_, _) => { if (!menuOpen) whatCard.BorderBrush = Br("Line"); };
            var b = Ui.Plain(whatCard, () => { if (menuOpen) closeMenu(); else openMenu(); });
            b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            whatHost.Child = b;
        }
        addRow(group("What", whatHost));

        // Look: a small picture of each design.
        var looks = new Grid { ColumnSpacing = 8 };
        void paintLooks()
        {
            looks.Children.Clear(); looks.ColumnDefinitions.Clear();
            var c = content();
            var all = Enum.GetValues<ShareDesign>();
            for (int i = 0; i < all.Length; i++)
            {
                var d = all[i];
                bool on = d == design;
                looks.ColumnDefinitions.Add(new ColumnDefinition());
                var pic = new Border
                {
                    Height = 62, CornerRadius = new CornerRadius(9), BorderThickness = new Thickness(1), BorderBrush = Br("Line"), Background = Br("Sunken"),
                    Child = new Viewbox { Stretch = Stretch.UniformToFill, Child = ShareImage.Build(c, d, background, ShareSize.Square) },
                };
                var ring = new Border { Padding = new Thickness(3), CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(2), BorderBrush = on ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = pic };
                var name = Ui.Text(d.Short(), 11.5, "semibold", Br(on ? "Ink" : "Muted"));
                name.HorizontalAlignment = HorizontalAlignment.Center;
                var b = Ui.Plain(Ui.Column(6, ring, name), () => { design = d; s.ShareDesign = d.ToString(); s.Save(); paintAll(); });
                b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                Grid.SetColumn(b, i); looks.Children.Add(b);
            }
        }
        addRow(group("Look", looks));

        // Style: the pattern behind the Sayd design, shown big enough to read.
        var styles = new Grid { ColumnSpacing = 8 };
        var styleGroup = group("Style", styles);
        void paintStyles()
        {
            styleGroup.Visibility = design == ShareDesign.Sayd ? Visibility.Visible : Visibility.Collapsed;
            styles.Children.Clear(); styles.ColumnDefinitions.Clear();
            var all = Enum.GetValues<ShareBackground>();
            for (int i = 0; i < all.Length; i++)
            {
                var bg = all[i];
                bool on = bg == background;
                styles.ColumnDefinitions.Add(new ColumnDefinition());
                var pic = new Border { Height = 36, CornerRadius = new CornerRadius(9), Child = ShareImage.Pattern(bg, 0.16) };
                var ring = new Border { Padding = new Thickness(3), CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(2), BorderBrush = on ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = pic };
                var name = Ui.Text(bg.Short(), 11.5, "semibold", Br(on ? "Ink" : "Muted"));
                name.HorizontalAlignment = HorizontalAlignment.Center;
                var b = Ui.Plain(Ui.Column(6, ring, name), () => { background = bg; s.ShareBackground = bg.ToString(); s.Save(); paintAll(); }, bg.Title());
                b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                Grid.SetColumn(b, i); styles.Children.Add(b);
            }
        }
        addRow(styleGroup);

        // Size: four shapes in a sunken bar, the pick raised.
        var sizes = new Grid { ColumnSpacing = 4 };
        var sizeHint = Ui.Text("", 11.5, "regular", Br("Muted"));
        void paintSizes()
        {
            sizes.Children.Clear(); sizes.ColumnDefinitions.Clear();
            var all = Enum.GetValues<ShareSize>();
            for (int i = 0; i < all.Length; i++)
            {
                var option = all[i];
                bool on = option == size;
                sizes.ColumnDefinitions.Add(new ColumnDefinition());
                var (pw, ph) = option.Pixels();
                double k = 16.0 / Math.Max(pw, ph);
                var shape = new Rectangle { Width = pw * k, Height = ph * k, RadiusX = 2.5, RadiusY = 2.5, Stroke = Br(on ? "Ink" : "Muted"), StrokeThickness = 1.5 };
                var shapeBox = new Grid { Height = 18 }; shapeBox.Children.Add(shape);
                var label = Ui.Text(option.Title(), 12, "semibold", Br(on ? "Ink" : "Muted"));
                label.HorizontalAlignment = HorizontalAlignment.Center;
                var inner = Ui.Column(5, shapeBox, label);
                inner.VerticalAlignment = VerticalAlignment.Center;
                var tile = new Border { Height = 50, CornerRadius = new CornerRadius(9), Background = on ? Br("Surface") : new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = inner };
                var b = Ui.Plain(tile, () => { size = option; s.ShareSize = option.ToString(); s.Save(); paintAll(); });
                b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                Grid.SetColumn(b, i); sizes.Children.Add(b);
            }
            sizeHint.Text = size.Hint();
        }
        var sizeBar = new Border { Padding = new Thickness(3), CornerRadius = new CornerRadius(12), Background = Br("Sunken"), Child = sizes };
        addRow(group("Size", Ui.Column(8, sizeBar, sizeHint)));

        addRow(new Grid(), star: true);

        // Week in brief: the to-dos stay off the picture unless they're added here.
        var todoHost = new Grid();
        void paintTodos()
        {
            todoHost.Children.Clear();
            if (place != SharePlace.Brief || brief == null || brief.Todos.Count == 0) return;
            var box = new Border
            {
                Width = 18, Height = 18, CornerRadius = new CornerRadius(5), BorderThickness = new Thickness(1.5),
                BorderBrush = Br(todos ? "Accent" : "Line"), Background = todos ? Br("Accent") : new SolidColorBrush(Microsoft.UI.Colors.Transparent),
                Child = todos ? Ui.Icon("hi-check", 11, Br("OnAccent")) : null,
            };
            var b = Ui.Plain(Ui.Row(10, box, Ui.Text("Add my to-dos", 13, "regular", Br("Ink"))), () => { todos = !todos; paintTodos(); redraw(); });
            b.HorizontalAlignment = HorizontalAlignment.Left;
            todoHost.Children.Add(b);
        }
        addRow(todoHost);

        var lockText = Ui.Text("", 11.5, "regular", Br("Muted"), wrap: true);
        void paintLock() => lockText.Text = place == SharePlace.Brief ? "Shares your summary and topics. Your to-dos only if you add them."
                                                                     : "Only your numbers are shared, never what you said.";
        var lockLine = Ui.Row(8, Ui.Icon("hi-lock", 13, Br("Muted")), lockText);
        addRow(lockLine);

        // Copy and Save
        var copyLabel = Ui.Row(6, Ui.Icon("hi-copy", 14, Br("Ink")), Ui.Text("Copy image", 13, "semibold", Br("Ink")));
        copyLabel.HorizontalAlignment = HorizontalAlignment.Center;
        var copy = new Button { Style = Ui.Style("SoftButton"), Content = copyLabel, HorizontalAlignment = HorizontalAlignment.Stretch };
        var saveLabel = Ui.Row(6, Ui.Icon("hi-download", 14, Br("OnAccent")), Ui.Text("Save image", 13, "semibold", Br("OnAccent")));
        saveLabel.HorizontalAlignment = HorizontalAlignment.Center;
        var save = new Button { Style = Ui.Style("PrimaryButton"), Content = saveLabel, HorizontalAlignment = HorizontalAlignment.Stretch };
        Motion.SetLift(copy, true); Motion.SetLift(save, true);
        var buttons = new Grid { ColumnSpacing = 10 };
        buttons.ColumnDefinitions.Add(new ColumnDefinition()); buttons.ColumnDefinitions.Add(new ColumnDefinition());
        Grid.SetColumn(save, 1);
        buttons.Children.Add(copy); buttons.Children.Add(save);
        addRow(buttons);

        async System.Threading.Tasks.Task<byte[]?> render()
        {
            var (w, h) = size.Pixels();
            var image = ShareImage.Build(content(), design, background, size);
            stage.Children.Add(image);
            try { return await ShareImage.Png(image, w, h); }
            finally { stage.Children.Remove(image); }
        }
        bool busy = false;
        copy.Click += async (_, _) =>
        {
            if (busy) return;
            busy = true;
            var png = await render();
            busy = false;
            if (png == null) { App.Shared.Flash("Couldn't make the image. Try again."); return; }
            try
            {
                var stream = new InMemoryRandomAccessStream();
                await stream.WriteAsync(png.AsBuffer());
                stream.Seek(0);
                var package = new DataPackage();
                package.SetBitmap(RandomAccessStreamReference.CreateFromStream(stream));
                Clipboard.SetContent(package);
                Clipboard.Flush();
                App.Shared.Flash("Copied. Paste it anywhere.");
            }
            catch (Exception e) { App.Log(e); App.Shared.Flash("Couldn't copy the image. Try Save image."); }
        };
        save.Click += async (_, _) =>
        {
            if (busy) return;
            busy = true;
            var png = await render();
            busy = false;
            if (png == null) { App.Shared.Flash("Couldn't make the image. Try again."); return; }
            try
            {
                var folder = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                Directory.CreateDirectory(folder);
                var name = $"Sayd {place.Title().ToLowerInvariant()} {DateTime.Now:yyyy-MM-dd} {size.Title().ToLowerInvariant()}.png";
                var path = System.IO.Path.Combine(folder, name);
                await File.WriteAllBytesAsync(path, png);
                System.Diagnostics.Process.Start("explorer.exe", $"/select,\"{path}\"");
                App.Shared.Flash("Saved to Downloads");
            }
            catch (Exception e) { App.Log(e); App.Shared.Flash("Couldn't save to Downloads."); }
        };

        // MARK: The What menu, just under the What card, above the rest of the panel

        var menuLayer = new Grid { Visibility = Visibility.Collapsed };
        var menu = new Border
        {
            Padding = new Thickness(5), CornerRadius = new CornerRadius(16), BorderThickness = new Thickness(1), Background = Br("Surface"), BorderBrush = Br("Line"),
            VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(24, 0, 24, 0),
        };
        var catcher = new Grid { Background = new SolidColorBrush(Windows.UI.Color.FromArgb(1, 0, 0, 0)) };
        catcher.Tapped += (_, e) => { e.Handled = true; closeMenu(); };
        menuLayer.Children.Add(catcher);
        menuLayer.Children.Add(menu);
        Grid.SetColumn(menuLayer, 1);
        card.Children.Add(menuLayer);
        void openMenu()
        {
            menuOpen = true;
            var list = new StackPanel { Spacing = 2 };
            foreach (var item in places)
            {
                bool on = item == place;
                var g = new Grid { ColumnSpacing = 11, Padding = new Thickness(8, 0, 8, 0), Height = 46 };
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                g.ColumnDefinitions.Add(new ColumnDefinition());
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                g.Children.Add(badge(item.Icon()));
                var texts = Ui.Column(1, Ui.Text(item.Title(), 13, "semibold", Br(on ? "AccentText" : "Ink")), Ui.Text(item.Detail(), 11.5, "regular", Br("Muted")));
                texts.VerticalAlignment = VerticalAlignment.Center;
                Grid.SetColumn(texts, 1); g.Children.Add(texts);
                if (on) { var tick = Ui.Icon("hi-check", 14, Br("Accent")); Grid.SetColumn(tick, 2); g.Children.Add(tick); }
                var row = new Border { CornerRadius = new CornerRadius(10), Background = on ? Br("AccentSoft") : new SolidColorBrush(Microsoft.UI.Colors.Transparent), Child = g };
                if (!on)
                {
                    row.PointerEntered += (_, _) => row.Background = Br("Sunken");
                    row.PointerExited += (_, _) => row.Background = new SolidColorBrush(Microsoft.UI.Colors.Transparent);
                }
                var b = Ui.Plain(row, () => { place = item; closeMenu(); paintAll(); if (item == SharePlace.Founder) refreshFounding(); });
                b.HorizontalAlignment = HorizontalAlignment.Stretch; b.HorizontalContentAlignment = HorizontalAlignment.Stretch;
                list.Children.Add(b);
            }
            menu.Child = list;
            var at = whatCard.TransformToVisual(controls).TransformPoint(new Windows.Foundation.Point(0, 0));
            menu.Margin = new Thickness(24, at.Y + whatCard.ActualHeight + 6, 24, 0);
            menuLayer.Visibility = Visibility.Visible;
            paintWhat();
            if (!Motion.ReducedMotion)
            {
                menu.Opacity = 0;
                Motion.FadeTo(menu, 1, 0.14);
            }
        }
        void closeMenu()
        {
            menuOpen = false;
            menuLayer.Visibility = Visibility.Collapsed;
            paintWhat();
        }

        // The seat and the number of founding places, fresh from the server, right before the image is made.
        async void refreshFounding()
        {
            await Account.Refresh();
            if (Account.FounderSeat is int seat) { founding = (seat, Pricing.FoundingPlaces); if (!closing) paintAll(); }
        }

        void paintAll() { paintWhat(); paintLooks(); paintStyles(); paintSizes(); paintTodos(); paintLock(); redraw(); }
        paintAll();

        dim.KeyDown += (_, e) =>
        {
            if (e.Key != Windows.System.VirtualKey.Escape) return;
            e.Handled = true;
            if (menuOpen) closeMenu(); else close();
        };
        host.Children.Add(dim);
        Motion.FadeTo(dim, 1, 0.18);
        card.Loaded += (_, _) =>
        {
            save.Focus(FocusState.Programmatic);
            if (Motion.ReducedMotion) return;
            var v = Motion.VisualOf(card);
            v.CenterPoint = new Vector3((float)card.ActualWidth / 2, (float)card.ActualHeight / 2, 0);
            v.Scale = new Vector3(0.94f, 0.94f, 1);
            Motion.Spring(card, "Scale", Vector3.One, 0.4, 0.2);
        };
        if (place == SharePlace.Founder) refreshFounding();
    }
}
