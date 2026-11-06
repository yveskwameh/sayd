using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Animation;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;

namespace Sayd;

/// The first-run setup, rebuilt from SetupView.swift. Five phases: Account, Allow, Set up, Practice, Make it yours.
/// Windows has no Accessibility permission, so Allow is the microphone only and there are ten screens instead of eleven.
public sealed partial class SetupView : UserControl
{
    private enum Step { Welcome, Account, Mic, Key, Engine, Rep1, Rep2, Apps, Words, Done }

    private sealed record Phase(string Label, Step[] Steps);

    private static readonly Phase[] Phases =
    {
        new("Account", new[] { Step.Account }),
        new("Allow", new[] { Step.Mic }),
        new("Set up", new[] { Step.Key, Step.Engine }),
        new("Practice", new[] { Step.Rep1, Step.Rep2 }),
        new("Make it yours", new[] { Step.Apps, Step.Words, Step.Done }),
    };

    /// The Mac's seconds left per screen, without the Accessibility screen's 65.
    private static readonly int[] SecondsLeft = { 100, 90, 80, 50, 40, 30, 20, 12, 6, 0 };

    private sealed record AppGroup(string Name, string Icon, string[] Programs, string Style);

    /// Windows programs for each group (the Mac uses bundle IDs). Pidgin to English sets the default style.
    private static readonly AppGroup[] AppGroups =
    {
        new("Slack", "hi-slack", new[] { "slack.exe" }, "instant"),
        new("Email", "hi-mail", new[] { "olk.exe", "outlook.exe", "thunderbird.exe" }, "polish"),
        new("AI chats", "hi-ai", new[] { "claude.exe", "chatgpt.exe" }, "structure"),
        new("Notes", "hi-note", new[] { "onenote.exe", "notepad.exe", "obsidian.exe", "notion.exe" }, "structure"),
        new("Code", "hi-code", new[] { "code.exe", "cursor.exe", "devenv.exe" }, "instant"),
        new("Pidgin to English", "hi-translate", Array.Empty<string>(), "pidgin"),
    };

    internal event Action? Finished;

    private Step step = Step.Welcome;
    private bool signedIn, keyTested;
    private (string raw, string text)? rep1, rep2;
    private readonly HashSet<string> apps = new() { "Slack", "AI chats", "Email" };
    private readonly List<Border> bars = new();
    private readonly float[] levels = new float[14];
    private DispatcherTimer? micWatch;

    public SetupView()
    {
        InitializeComponent();
        for (int i = 0; i < levels.Length; i++)
        {
            var b = new Border { Width = 6, Height = 6, CornerRadius = new CornerRadius(3), VerticalAlignment = VerticalAlignment.Center };
            bars.Add(b);
            Bars.Children.Add(b);
        }
        TrayLogo.Data = LoadLogo();
        AccountStep.SignedIn += _ =>
        {
            signedIn = true;
            Refresh();
            // A short beat to see "You're signed in", then on to the microphone.
            Motion.After(this, 0.9, () => { if (step == Step.Account) Go(Step.Mic); });
        };

        Loaded += (_, _) =>
        {
            var app = App.Shared;
            app.Changed += OnAppChanged;
            app.KeyTested += OnKeyTested;
            app.Practiced += OnPracticed;
            app.MicLevel += OnLevel;
            Enter(step);
            Refresh();
        };
        Unloaded += (_, _) =>
        {
            var app = App.Shared;
            app.Changed -= OnAppChanged;
            app.KeyTested -= OnKeyTested;
            app.Practiced -= OnPracticed;
            app.MicLevel -= OnLevel;
            LeaveSetup();
        };
        ActualThemeChanged += (_, _) => Refresh();
        KeyDown += OnKeyDown;
    }

    /// Already signed in when setup opens (for example after reinstalling): the account step shows who.
    internal void ShowAccount(SaydApi.AccountInfo? account)
    {
        signedIn = account != null && !account.NeedsName;
        AccountStep.ShowAccount(account);
        step = Step.Welcome;
        keyTested = false;
        rep1 = rep2 = null;
        Enter(step);
        Refresh();
    }

    private object B(string key) => ThemeLookup.Brush(key, this);
    private Brush Br(string key) => (Brush)B(key);

    // MARK: Moving between screens

    private void Go(Step next)
    {
        step = next;
        Enter(next);
        Refresh();
        Scroll.ChangeView(null, 0, null, true);
    }

    /// Switches the test modes on and off as you move between screens.
    private void Enter(Step s)
    {
        var app = App.Shared;
        if (s == Step.Mic && Settings.Current.MicAllowed) app.StartMicTest(); else app.StopMicTest();
        app.KeyTesting = s == Step.Key;
        app.Practicing = s == Step.Rep1 || s == Step.Rep2;
        app.PracticeStyle = s == Step.Rep2 && AIAvailable ? "polish" : null;
        Array.Clear(levels);
        // While Windows blocks the mic, check every second, so the screen moves on once it's switched on.
        micWatch?.Stop();
        if (s == Step.Mic)
        {
            micWatch = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            micWatch.Tick += (_, _) =>
            {
                if (step != Step.Mic) { micWatch?.Stop(); return; }
                if (!MicOnNow && App.Shared.MicFailed && !Recorder.BlockedBySystem) { App.Shared.AllowMicrophone(); Refresh(); }
            };
            micWatch.Start();
        }
    }

    private void LeaveSetup()
    {
        var app = App.Shared;
        app.StopMicTest();
        app.KeyTesting = false;
        app.Practicing = false;
        app.PracticeStyle = null;
        micWatch?.Stop();
    }

    private static bool AIAvailable => Settings.Current.CloudEnabled;
    private static bool MicOnNow => Settings.Current.MicAllowed && !App.Shared.MicFailed;

    private bool Blocked => step switch
    {
        Step.Account => !signedIn,
        Step.Mic => !MicOnNow,
        Step.Key => !keyTested,
        Step.Rep1 => rep1 == null,
        Step.Rep2 => rep2 == null,
        _ => false,
    };

    private bool CanSkip => step is Step.Key or Step.Rep1 or Step.Rep2 or Step.Apps or Step.Words;

    private string NextLabel => step switch
    {
        Step.Welcome => "Get started",
        Step.Rep1 => "Next practice",
        Step.Done => "Start talking",
        _ => "Continue",
    };

    private int Xp => (Settings.Current.MicAllowed ? 10 : 0) + (keyTested ? 10 : 0)
        + (rep1 != null ? 50 : 0) + (rep2 != null ? 30 : 0) + (step == Step.Done ? 20 : 0);

    private void OnNext(object sender, RoutedEventArgs e) => Next();
    private void OnSkip(object sender, RoutedEventArgs e) => Advance();
    private void OnBack(object sender, RoutedEventArgs e) { if (step > Step.Welcome) Go(step - 1); }

    private void Next()
    {
        if (Blocked) return;
        if (step == Step.Apps) ApplyApps();
        if (step == Step.Done)
        {
            LeaveSetup();
            Settings.Current.SetupDone = true;
            Settings.Current.Save();
            Finished?.Invoke();
            return;
        }
        Advance();
    }

    private void Advance() { if (step < Step.Done) Go(step + 1); }

    /// Enter presses the main button (.keyboardShortcut(.defaultAction)), except while typing in a field.
    private void OnKeyDown(object sender, KeyRoutedEventArgs e)
    {
        if (e.Key != Windows.System.VirtualKey.Enter || e.OriginalSource is TextBox || e.OriginalSource is Button) return;
        if (step == Step.Account) return; // sign-in has its own Enter
        e.Handled = true;
        Next();
    }

    // MARK: Events from the app

    private void OnAppChanged() => DispatcherQueue.TryEnqueue(() => { if (step is Step.Mic or Step.Rep1 or Step.Rep2) Refresh(); });

    private void OnKeyTested()
    {
        if (step != Step.Key) return;
        keyTested = true;
        Refresh();
    }

    private void OnPracticed(string raw, string text)
    {
        if (step == Step.Rep1) rep1 = (raw, text);
        if (step == Step.Rep2) rep2 = (raw, text);
        Refresh();
    }

    private void OnLevel(float level)
    {
        if (step != Step.Mic) return;
        Array.Copy(levels, 1, levels, 0, levels.Length - 1);
        levels[^1] = level;
        PaintBars();
    }

    // MARK: Drawing

    private void Refresh()
    {
        PaintTopBar();
        PaintFooter();
        foreach (var panel in new FrameworkElement[] { WelcomeStep, AccountStep, MicStep, KeyStep, EngineStep, PracticeStep, AppsStep, WordsStep, DoneStep })
            panel.Visibility = Visibility.Collapsed;
        switch (step)
        {
            case Step.Welcome: PaintWelcome(); WelcomeStep.Visibility = Visibility.Visible; break;
            case Step.Account: AccountStep.Visibility = Visibility.Visible; break;
            case Step.Mic: PaintMic(); MicStep.Visibility = Visibility.Visible; break;
            case Step.Key: PaintKey(); KeyStep.Visibility = Visibility.Visible; break;
            case Step.Engine: PaintEngine(); EngineStep.Visibility = Visibility.Visible; break;
            case Step.Rep1: case Step.Rep2: PaintPractice(); PracticeStep.Visibility = Visibility.Visible; break;
            case Step.Apps: PaintApps(); AppsStep.Visibility = Visibility.Visible; break;
            case Step.Words: PaintWords(); WordsStep.Visibility = Visibility.Visible; break;
            case Step.Done: PaintDone(); DoneStep.Visibility = Visibility.Visible; break;
        }
    }

    private readonly Dictionary<Step, Border> capsules = new();
    private readonly List<TextBlock> phaseLabels = new();

    private void PaintTopBar()
    {
        var name = ActualTheme == ElementTheme.Dark ? "Wordmark-dark.svg" : "Wordmark-light.svg";
        if ((Wordmark.Tag as string) != name) { Wordmark.Source = new SvgImageSource(new Uri("ms-appx:///Assets/Brand/" + name)); Wordmark.Tag = name; }

        if (PhaseRow.Children.Count == 0)
        {
            foreach (var phase in Phases)
            {
                var label = new TextBlock { Text = phase.Label, FontFamily = Font("GeistSemiBold"), FontSize = 12 };
                var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 4 };
                foreach (var s in phase.Steps)
                {
                    var c = new Border { Height = 4, Width = 14, CornerRadius = new CornerRadius(2) };
                    capsules[s] = c;
                    row.Children.Add(c);
                }
                phaseLabels.Add(label);
                PhaseRow.Children.Add(new StackPanel { Spacing = 6, Children = { label, row } });
            }
        }
        for (int i = 0; i < Phases.Length; i++)
        {
            var phase = Phases[i];
            bool active = phase.Steps.Contains(step);
            bool past = phase.Steps[^1] < step;
            phaseLabels[i].Foreground = Br(active ? "Ink" : past ? "AccentText" : "Muted");
            foreach (var s in phase.Steps)
            {
                var c = capsules[s];
                c.Background = Br(s <= step ? "Accent" : "Line");
                SpringWidth(c, s == step ? 26 : 14);
            }
        }

        int seconds = SecondsLeft[(int)step];
        TimeLeft.Text = seconds > 0 ? $"About {seconds}s left" : "Done";
        XpPill.Text = $"{Xp} XP";
        XpPill.IconBrush = Br("Gold");
    }

    /// .animation(.snappy(duration: 0.2)) on the capsule widths: spring(0.2, bounce 0.15), played as key frames.
    private static void SpringWidth(FrameworkElement e, double to)
    {
        if (Math.Abs(e.Width - to) < 0.1) return;
        if (Motion.ReducedMotion) { e.Width = to; return; }
        double from = e.Width;
        var frames = new DoubleAnimationUsingKeyFrames { EnableDependentAnimation = true };
        var (p, seconds) = Motion.CurveFor(0.2, 0.15);
        for (int i = 1; i < p.Length; i++)
            frames.KeyFrames.Add(new LinearDoubleKeyFrame { KeyTime = KeyTime.FromTimeSpan(TimeSpan.FromSeconds(seconds * i / (p.Length - 1))), Value = from + (to - from) * p[i] });
        var board = new Storyboard();
        Storyboard.SetTarget(frames, e);
        Storyboard.SetTargetProperty(frames, "Width");
        board.Children.Add(frames);
        board.Completed += (_, _) => { board.Stop(); e.Width = to; };
        board.Begin();
    }

    private void PaintFooter()
    {
        BackButton.Visibility = step == Step.Welcome ? Visibility.Collapsed : Visibility.Visible;
        SkipButton.Visibility = CanSkip ? Visibility.Visible : Visibility.Collapsed;
        NextButton.Content = NextLabel;
        bool blocked = Blocked;
        NextButton.Background = Br(blocked ? "Sunken" : "Ink");
        NextButton.Foreground = Br(blocked ? "Muted" : "Bg");
        NextButton.IsEnabled = !blocked;
        // A disabled WinUI button dims itself; the Mac shows the sunken colours at full strength.
        NextButton.Opacity = 1;
    }

    private void PaintWelcome()
    {
        DiffInto(WelcomeDiff, "Um, so send it Friday, no wait, Monday, like first thing", "Send it Monday, first thing.");
        foreach (var p in new[] { WelcomePill1, WelcomePill2, WelcomePill3 }) p.IconBrush = Br("AccentText");
    }

    /// DiffText: words that didn't make it into what Sayd wrote are struck through in red.
    private void DiffInto(TextBlock block, string raw, string cleaned)
    {
        static string bare(string w) => new string(w.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        var kept = new HashSet<string>(cleaned.ToLowerInvariant().Split(c => !char.IsLetterOrDigit(c)).Where(w => w.Length > 0));
        block.Inlines.Clear();
        foreach (var word in raw.Split(' '))
        {
            var run = new Run { Text = word + " " };
            var b = bare(word);
            if (b.Length > 0 && !kept.Contains(b))
            {
                run.Foreground = Br("WarnText");
                run.TextDecorations = Windows.UI.Text.TextDecorations.Strikethrough;
            }
            block.Inlines.Add(run);
        }
    }

    private void PaintMic()
    {
        bool on = MicOnNow;
        bool denied = !on && (App.Shared.MicFailed || Recorder.BlockedBySystem);
        MicIcon.Icon = on ? "hi-wave" : denied ? "hi-lock" : "hi-mic";
        MicIcon.Foreground = Br(on ? "OnAccent" : denied ? "WarnText" : "Bg");
        MicCircle.Fill = Br(on ? "Accent" : denied ? "WarnBg" : "Ink");
        MicRing.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
        MicTitle.Text = on ? "Say hello. See the bars move?" : denied ? "Sayd can't hear you yet" : "Sayd needs to hear you";
        MicOn.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
        MicDenied.Visibility = denied ? Visibility.Visible : Visibility.Collapsed;
        AllowMic.Visibility = !on && !denied ? Visibility.Visible : Visibility.Collapsed;
        if (on) { MicName.Text = Recorder.DeviceName; PaintBars(); }
    }

    private void PaintBars()
    {
        for (int i = 0; i < bars.Count; i++)
        {
            bars[i].Height = 6 + 44 * levels[i];
            bars[i].Background = Br(levels[i] > 0.05 ? "Accent" : "Line");
        }
    }

    private void OnAllowMic(object sender, RoutedEventArgs e)
    {
        App.Shared.AllowMicrophone();
        Refresh();
    }

    private async void OnOpenMicSettings(object sender, RoutedEventArgs e) =>
        await Windows.System.Launcher.LaunchUriAsync(new Uri("ms-settings:privacy-microphone"));

    private void PaintKey()
    {
        // Part 2 replaces this with the drawn PC keyboard (KeyboardPicker.swift). For now: the current key, and record another.
        if (KeyboardHost.Content == null) KeyboardHost.Content = BuildKeyRecorder();
        keyCapLabel!.Text = App.Shared.TalkKeyShort;
        KeyTestPill.Background = Br(keyTested ? "AccentSoft" : "Sunken");
        KeyTestIcon.Icon = keyTested ? "hi-check" : "hi-keyboard";
        KeyTestIcon.Foreground = Br(keyTested ? "AccentText" : "Ink");
        KeyTestText.Text = keyTested ? "Works. Nice." : "Press the green key once to test it";
        KeyTestText.Foreground = Br(keyTested ? "AccentText" : "Ink");
    }

    private TextBlock? keyCapLabel;
    private Button? recordButton;
    private bool recording;

    private FrameworkElement BuildKeyRecorder()
    {
        keyCapLabel = new TextBlock { FontFamily = Font("GeistSemiBold"), FontSize = 15, Foreground = Br("OnAccent"),
                                      HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        var cap = new Border { MinWidth = 120, Height = 52, Padding = new Thickness(18, 0, 18, 0), CornerRadius = new CornerRadius(10), Background = Br("Accent"), Child = keyCapLabel };
        recordButton = new Button { Style = (Style)Res("SecondaryButton"), Content = "Record another key", VerticalAlignment = VerticalAlignment.Center };
        Motion.SetLift(recordButton, true);
        recordButton.Click += (_, _) =>
        {
            recording = true;
            recordButton.Content = "Press the key you want";
            App.Shared.RecordNextKey(vk =>
            {
                recording = false;
                recordButton.Content = "Record another key";
                keyTested = false;
                Refresh();
            });
        };
        return new StackPanel { Orientation = Orientation.Horizontal, Spacing = 14, Children = { cap, recordButton } };
    }

    // MARK: Fast or Private

    private void PaintEngine()
    {
        EngineCards.Children.Clear();
        var fast = EngineCard(true, "Fast", "hi-cloud", new[]
        {
            ("hi-flash", "Polished in about a second"),
            ("hi-shield", "Only the text is sent, never stored"),
            ("hi-check", "Nothing to download"),
        });
        var priv = EngineCard(false, "Private", "hi-laptop", new[]
        {
            ("hi-lock", "Never leaves this PC"),
            ("hi-wifioff", "Works with no internet"),
            ("hi-download", "One download, a few seconds a polish"),
        });
        Grid.SetColumn(priv, 1);
        EngineCards.Children.Add(fast);
        EngineCards.Children.Add(priv);
        PrivateNote.Visibility = Settings.Current.CloudEnabled ? Visibility.Collapsed : Visibility.Visible;
    }

    private Button EngineCard(bool cloud, string name, string icon, (string icon, string text)[] facts)
    {
        bool on = Settings.Current.CloudEnabled == cloud;
        var top = new Grid();
        top.Children.Add(new Border
        {
            Width = 42, Height = 42, CornerRadius = new CornerRadius(12), HorizontalAlignment = HorizontalAlignment.Left,
            Background = Br(on ? "AccentSoft" : "Sunken"),
            Child = new HugeIcon { Icon = icon, Size = 20, Foreground = Br(on ? "AccentText" : "Ink"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
        });
        if (on) top.Children.Add(new HugeIcon { Icon = "hi-check", Size = 18, Foreground = Br("AccentText"), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center });
        var list = new StackPanel { Spacing = 8 };
        foreach (var f in facts)
            list.Children.Add(new StackPanel
            {
                Orientation = Orientation.Horizontal, Spacing = 8,
                Children =
                {
                    new HugeIcon { Icon = f.icon, Size = 14, Foreground = Br("Muted"), VerticalAlignment = VerticalAlignment.Center },
                    new TextBlock { Text = f.text, FontFamily = Font("Geist"), FontSize = 12, Foreground = Br("Ink"), VerticalAlignment = VerticalAlignment.Center },
                },
            });
        var body = new StackPanel
        {
            Spacing = 14, Padding = new Thickness(8),
            Children = { top, new TextBlock { Text = name, FontFamily = Font("GeistSerif"), FontSize = 28, Foreground = Br("Ink") }, list },
        };
        return Choice(body, on, () => { Settings.Current.CloudEnabled = cloud; Settings.Current.Save(); Refresh(); });
    }

    private static FontFamily Font(string key) => (FontFamily)Res(key);

    /// An app-wide resource (fonts, styles), looked up in Theme/Sayd.xaml too.
    private static object Res(string key)
    {
        var app = Application.Current.Resources;
        if (app.TryGetValue(key, out var v)) return v;
        foreach (var d in app.MergedDictionaries) if (d.TryGetValue(key, out v)) return v;
        throw new KeyNotFoundException(key);
    }

    /// .choiceCard(on:): padding 10, radius 14, accentSoft at 45% with a 2 pt accent border when chosen, else surface and a hairline.
    private Button Choice(FrameworkElement body, bool on, Action pick, HorizontalAlignment align = HorizontalAlignment.Stretch)
    {
        body.HorizontalAlignment = align;
        var grid = new Grid();
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(14), Background = Br(on ? "AccentSoft" : "Surface"), Opacity = on ? 0.45 : 1 });
        grid.Children.Add(new Border { CornerRadius = new CornerRadius(14), BorderBrush = Br(on ? "Accent" : "Line"), BorderThickness = new Thickness(on ? 2 : 1) });
        grid.Children.Add(new Border { Padding = new Thickness(10), Child = body });
        var button = new Button { Style = (Style)Resources["Bare"], Content = grid, HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Stretch };
        Motion.SetPress(button, true);
        button.Click += (_, _) => pick();
        return button;
    }

    // MARK: Practice

    private void PaintPractice()
    {
        bool first = step == Step.Rep1;
        var result = first ? rep1 : rep2;
        var phase = App.Shared.CurrentPhase;
        bool listening = phase == App.Phase.Listening, working = phase == App.Phase.Working;

        PracticeBadge.Text = first ? "Practice 1 of 2" : "Practice 2 of 2";
        PracticeBadge.Fill = Br("AccentSoft");
        PracticeBadge.IconBrush = Br("AccentText");
        PracticeBadge.TextBrush = Br("AccentText");
        PracticeTitle.Text = first ? "Say a quick message" : "Change your mind mid-sentence";
        PracticeHint.Text = first ? "Anything you would really send today."
            : AIAvailable ? "Say the wrong thing, then fix it. Sayd keeps the fix."
                          : "Say the wrong thing, then fix it. Once an AI model is set up, Sayd keeps only the fix.";
        PracticeScript.Text = first ? "Try: \"Hey, can we push the review to 3pm?\"" : "Try: \"Let's meet Tuesday, no, Wednesday at 10.\"";

        PracticeDone.Visibility = result != null ? Visibility.Visible : Visibility.Collapsed;
        PracticeWaiting.Visibility = result == null ? Visibility.Visible : Visibility.Collapsed;
        PracticeWaiting.Text = listening ? "Listening…" : working ? "Writing…" : "Your words show up here.";
        if (result is { } r)
        {
            PracticeText.Text = r.text;
            DiffInto(PracticeDiff, r.raw, r.text);
        }

        MicButtonCircle.Fill = Br(listening ? "Record" : "Ink");
        MicButtonIcon.Icon = listening ? "hi-pause" : "hi-mic";
        MicButtonIcon.Foreground = Br("Bg");
        MicButton.IsEnabled = !working;
        PracticeKey.Text = App.Shared.TalkKeyShort;
        PracticeHow.Text = listening ? " or click again to finish" : " or click the mic";

        PracticeWin.Visibility = result != null ? Visibility.Visible : Visibility.Collapsed;
        PracticeWin.Text = first ? "First dictation, +50 XP" : "Self-correction unlocked, +30 XP";
        PracticeWin.IconBrush = Br("Gold");

        // Errors (no internet, the week's cloud words used up) show under the mic instead of a toast.
        var status = App.Shared.Status;
        bool error = result == null && phase == App.Phase.Idle && !string.IsNullOrEmpty(status)
                     && status != "Practice done" && !status.StartsWith("Hold") && !status.StartsWith("Signed in") && !status.StartsWith("Pasted");
        PracticeError.Text = error ? status : "";
        PracticeError.Visibility = error ? Visibility.Visible : Visibility.Collapsed;
    }

    private void OnMicButton(object sender, RoutedEventArgs e) => App.Shared.ToggleDictation();

    // MARK: Apps

    private void PaintApps()
    {
        AppsGrid.Children.Clear();
        for (int i = 0; i < AppGroups.Length; i++)
        {
            var g = AppGroups[i];
            bool on = apps.Contains(g.Name);
            var top = new Grid();
            top.Children.Add(new Border
            {
                Width = 34, Height = 34, CornerRadius = new CornerRadius(9), HorizontalAlignment = HorizontalAlignment.Left,
                Background = Br(on ? "AccentSoft" : "Sunken"),
                Child = new HugeIcon { Icon = g.Icon, Size = 18, Foreground = Br(on ? "AccentText" : "Ink"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
            });
            if (on) top.Children.Add(new HugeIcon { Icon = "hi-check", Size = 16, Foreground = Br("AccentText"), HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Center });
            var styleRow = new StackPanel
            {
                Orientation = Orientation.Horizontal, Spacing = 5,
                Children =
                {
                    new HugeIcon { Icon = Writer.Icon(g.Style), Size = 13, Foreground = Br(on ? "AccentText" : "Muted"), VerticalAlignment = VerticalAlignment.Center },
                    new TextBlock { Text = g.Programs.Length == 0 ? "Default style" : Writer.ShortTitle(g.Style), FontFamily = Font("Geist"), FontSize = 12,
                                    Foreground = Br(on ? "AccentText" : "Muted"), VerticalAlignment = VerticalAlignment.Center },
                },
            };
            var body = new StackPanel
            {
                Spacing = 12, Padding = new Thickness(6),
                Children = { top, new TextBlock { Text = g.Name, FontFamily = Font("GeistSemiBold"), FontSize = 14, Foreground = Br("Ink") }, styleRow },
            };
            var name = g.Name;
            var card = Choice(body, on, () => { if (!apps.Remove(name)) apps.Add(name); Refresh(); });
            Grid.SetColumn(card, i % 3);
            Grid.SetRow(card, i / 3);
            AppsGrid.Children.Add(card);
        }
    }

    private void ApplyApps()
    {
        var s = Settings.Current;
        foreach (var g in AppGroups.Where(g => apps.Contains(g.Name)))
        {
            if (g.Programs.Length == 0) s.WritingMode = g.Style;
            foreach (var p in g.Programs) s.AppStyles.TryAdd(p, g.Style);
        }
        s.Save();
    }

    // MARK: Words

    private void PaintWords()
    {
        AddWord.IsEnabled = WordBox.Text.Trim().Length > 0;
        AddWord.Opacity = AddWord.IsEnabled ? 1 : 0.5;
        Chips.Children.Clear();
        Chips.RowDefinitions.Clear();
        var words = Settings.Current.Words;
        Chips.Visibility = words.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        for (int i = 0; i < words.Count; i++)
        {
            if (i % 4 == 0) Chips.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var word = words[i];
            var remove = new Button { Style = (Style)Resources["Bare"], Content = new HugeIcon { Icon = "hi-close", Size = 12, Foreground = Br("Muted") }, VerticalAlignment = VerticalAlignment.Center };
            Motion.SetPress(remove, true);
            remove.Click += (_, _) => { Settings.Current.Words.Remove(word); Settings.Current.Save(); Refresh(); };
            var row = new Grid { ColumnSpacing = 6 };
            row.ColumnDefinitions.Add(new ColumnDefinition());
            row.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            row.Children.Add(new TextBlock { Text = word, FontFamily = Font("GeistSemiBold"), FontSize = 13, Foreground = Br("Ink"), TextTrimming = TextTrimming.CharacterEllipsis, VerticalAlignment = VerticalAlignment.Center });
            Grid.SetColumn(remove, 1);
            row.Children.Add(remove);
            var chip = new Border { Height = 34, CornerRadius = new CornerRadius(17), Padding = new Thickness(12, 0, 12, 0), Background = Br("AccentSoft"), Child = row };
            Grid.SetColumn(chip, i % 4);
            Grid.SetRow(chip, i / 4);
            Chips.Children.Add(chip);
        }
    }

    private void OnWordChanged(object sender, TextChangedEventArgs e) { if (step == Step.Words) PaintWords(); }

    private void OnWordKey(object sender, KeyRoutedEventArgs e)
    {
        if (e.Key != Windows.System.VirtualKey.Enter) return;
        e.Handled = true;
        AddTypedWord();
    }

    private void OnAddWord(object sender, RoutedEventArgs e) => AddTypedWord();

    private void AddTypedWord()
    {
        var word = WordBox.Text.Trim();
        if (word.Length == 0) return;
        if (!Settings.Current.Words.Contains(word, StringComparer.OrdinalIgnoreCase)) Settings.Current.Words.Add(word);
        Settings.Current.Save();
        WordBox.Text = "";
        PaintWords();
    }

    // MARK: Done

    private void PaintDone()
    {
        GoalCards.Children.Clear();
        var goals = new[] { (500, "Easy", "hi-target"), (1500, "Steady", "hi-fire"), (3000, "All in", "hi-trophy") };
        for (int i = 0; i < goals.Length; i++)
        {
            var (words, label, icon) = goals[i];
            bool on = Settings.Current.DailyGoal == words;
            var body = new StackPanel
            {
                Spacing = 6, Padding = new Thickness(0, 6, 0, 6),
                Children =
                {
                    new HugeIcon { Icon = icon, Size = 20, Foreground = Br(on ? "Fire" : "Muted"), HorizontalAlignment = HorizontalAlignment.Center },
                    new TextBlock { Text = words.ToString("N0"), FontFamily = Font("GeistSerif"), FontSize = 28, Foreground = Br("Ink"), HorizontalAlignment = HorizontalAlignment.Center },
                    new TextBlock { Text = label, FontFamily = Font("Geist"), FontSize = 12, Foreground = Br("Muted"), HorizontalAlignment = HorizontalAlignment.Center },
                },
            };
            // The Mac's choice card lines its content up on the left.
            var card = Choice(body, on, () => { Settings.Current.DailyGoal = words; Settings.Current.Save(); Refresh(); }, HorizontalAlignment.Left);
            Grid.SetColumn(card, i);
            GoalCards.Children.Add(card);
        }
    }

    /// The tray logo, drawn from the same path as the Mac's menu bar logo, in the ink colour.
    private static Geometry? LoadLogo()
    {
        try
        {
            var svg = System.IO.File.ReadAllText(System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Brand", "MenuBarLogo.svg"));
            var paths = System.Text.RegularExpressions.Regex.Matches(svg, "\\sd=\"([^\"]+)\"").Select(m => m.Groups[1].Value);
            return (Geometry)Microsoft.UI.Xaml.Markup.XamlBindingHelper.ConvertValue(typeof(Geometry), string.Join(" ", paths));
        }
        catch { return null; }
    }
}
