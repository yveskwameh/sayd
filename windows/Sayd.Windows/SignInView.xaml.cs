using System;
using System.Linq;
using System.Numerics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Hosting;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;

namespace Sayd;

/// Sign-in, rebuilt from AccountViews.swift SignInFlow. Raises SignedIn once the account is ready (and named).
public sealed partial class SignInView : UserControl
{
    internal event Action<SaydApi.AccountInfo>? SignedIn;
    private string email = "";
    private bool busy;
    private StackPanel current;
    private readonly Border[] boxes = new Border[6];
    private readonly TextBlock[] digits = new TextBlock[6];

    public SignInView()
    {
        InitializeComponent();
        current = ChooseStep;
        // Every step animates on its composition visual (opacity and a 12 pt rise), so it is claimed up front.
        foreach (var step in new[] { ChooseStep, EmailStep, CodeStep, NameStep, DoneStep })
        {
            ElementCompositionPreview.SetIsTranslationEnabled(step, true);
            Motion.VisualOf(step);
        }
        PaintChooseLead();
        DoneLead.Text = $"Your free plan is ready: unlimited private dictation and {Pricing.FreeCloudWordsText} cloud words every week.";
        BuildBoxes();
        Focus(EmailBox, EmailRing, EmailHalo);
        Focus(NameBox, NameRing, NameHalo);
        CodeInput.GotFocus += (_, _) => PaintBoxes();
        CodeInput.LostFocus += (_, _) => PaintBoxes();
        Loaded += (_, _) => { Paint(SendButton, false); Paint(NameButton, false); };
    }

    /// The first step's line: the free plan, or why this PC was signed out (one computer per account).
    private void PaintChooseLead()
    {
        ChooseLead.Text = Settings.Current.SignedOutElsewhere
            ? "Your account was signed in on another computer, so Sayd signed out here. An account works on one computer at a time. Sign in to use this one instead."
            : $"Free forever on this PC: unlimited private dictation and {Pricing.FreeCloudWordsText} cloud words every week.";
    }

    /// Shows the right step for an account that is already signed in (coming back to this step in setup).
    internal void ShowAccount(SaydApi.AccountInfo? a)
    {
        PaintChooseLead();
        if (a == null) { Go(ChooseStep); return; }
        if (a.NeedsName) { Go(NameStep); return; }
        Initials.Text = a.Initials; UserName.Text = a.Name; UserLine.Text = a.SignedInLine;
        Go(DoneStep);
    }

    // MARK: Steps and the transition between them

    /// The old step fades out in 0.1 s (easeOut), then the new one rises in from 12 pt with spring(0.4, bounce 0.2), 0.12 s later,
    /// so the two never overlap (SignInFlow's asymmetric transition).
    private void Go(StackPanel next)
    {
        if (next == current) return;
        var old = current;
        current = next;
        Motion.Ease(old, "Opacity", 0, 0.1);
        Motion.After(old, 0.1, () => { old.Visibility = Visibility.Collapsed; Motion.VisualOf(old).Opacity = 1; });
        var v = Motion.VisualOf(next);
        v.Opacity = 0;
        v.Properties.InsertVector3("Translation", new Vector3(0, 12, 0));
        next.Visibility = Visibility.Visible;
        Motion.Spring(next, "Translation", Vector3.Zero, 0.4, 0.2, 0.12);
        Motion.Ease(next, "Opacity", 1, 0.3, "easeOut", 0.12);
        if (next == EmailStep) Motion.After(next, 0.2, () => EmailBox.Focus(FocusState.Programmatic));
        if (next == CodeStep) Motion.After(next, 0.2, () => CodeInput.Focus(FocusState.Programmatic));
        if (next == NameStep) Motion.After(next, 0.2, () => NameBox.Focus(FocusState.Programmatic));
    }

    private static void ShowError(TextBlock line, string? text)
    {
        line.Text = text ?? "";
        line.Visibility = string.IsNullOrEmpty(text) ? Visibility.Collapsed : Visibility.Visible;
    }

    /// Wobbles sideways for a wrong email or code: x = sin(p * 6 pi) * 7, easeOut 0.45 s (Shake in AccountViews.swift).
    private static void Shake(UIElement e)
    {
        if (Motion.ReducedMotion) return;
        ElementCompositionPreview.SetIsTranslationEnabled(e, true);
        var v = Motion.VisualOf(e);
        var c = v.Compositor;
        var a = c.CreateVector3KeyFrameAnimation();
        var easeOut = c.CreateCubicBezierEasingFunction(new Vector2(0, 0), new Vector2(0.58f, 1));
        for (int i = 1; i <= 24; i++)
        {
            double t = i / 24.0;
            double p = 1 - Math.Pow(1 - t, 2); // eased time
            a.InsertKeyFrame((float)t, new Vector3((float)(Math.Sin(p * Math.PI * 6) * 7), 0, 0), c.CreateLinearEasingFunction());
        }
        a.Duration = TimeSpan.FromSeconds(0.45);
        v.StartAnimation("Translation", a);
    }

    /// The focused field: 2 pt accent ring and the soft halo 4 pt outside, easeOut 0.15 s.
    private static void Focus(TextBox box, UIElement ring, UIElement halo)
    {
        box.GotFocus += (_, _) => { Motion.FadeTo(ring, 1, 0.15); Motion.FadeTo(halo, 1, 0.15); };
        box.LostFocus += (_, _) => { Motion.FadeTo(ring, 0, 0.15); Motion.FadeTo(halo, 0, 0.15); };
        box.Loaded += (_, _) => Placeholder(box);
        box.TextChanged += (_, _) => Placeholder(box);
    }

    private static void Placeholder(TextBox box)
    {
        if (Motion.Find(box, "PlaceholderTextContentPresenter") is UIElement p) p.Opacity = string.IsNullOrEmpty(box.Text) ? 1 : 0;
    }

    /// BigButton green: accent when enabled; sunken with muted text when not.
    private void Paint(Button b, bool enabled)
    {
        b.IsEnabled = enabled;
        b.Background = (Brush)ThemeLookup.Brush(enabled ? "Accent" : "Sunken", this);
        b.Foreground = (Brush)ThemeLookup.Brush(enabled ? "OnAccent" : "Muted", this);
    }

    private void SetBusy(bool on, Spinner? spinner = null, Button? button = null)
    {
        busy = on;
        if (spinner != null) spinner.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
        // Waiting on a browser sign-in (Apple or Google) leaves that button and email free, so the person can start over.
        bool browser = spinner == AppleSpinner || spinner == GoogleSpinner;
        AppleButton.IsEnabled = !on || spinner == AppleSpinner;
        GoogleButton.IsEnabled = !on || spinner == GoogleSpinner;
        EmailButton.IsEnabled = !on || browser;
    }

    // MARK: 1. Choose

    private async void OnGoogle(object sender, RoutedEventArgs e)
    {
        ShowError(ChooseError, null);
        GoogleLogo.Visibility = Visibility.Collapsed;
        SetBusy(true, GoogleSpinner);
        try
        {
            var (code, verifier, redirect) = await GoogleAuth.SignIn();
            var account = await SaydApi.GoogleCode(code, verifier, redirect);
            Finish(account);
        }
        catch (GoogleAuth.Cancelled) { }
        catch (Exception ex) { ShowError(ChooseError, ex.Message); }
        finally { SetBusy(false, GoogleSpinner); GoogleLogo.Visibility = Visibility.Visible; }
    }

    private async void OnApple(object sender, RoutedEventArgs e)
    {
        ShowError(ChooseError, null);
        AppleLogo.Visibility = Visibility.Collapsed;
        SetBusy(true, AppleSpinner);
        try
        {
            var (state, code, verifier) = await AppleAuth.SignIn();
            var account = await SaydApi.AppleFinish(state, code, verifier);
            Finish(account);
        }
        catch (AppleAuth.Cancelled) { }
        catch (Exception ex) { ShowError(ChooseError, ex.Message); }
        finally { SetBusy(false, AppleSpinner); AppleLogo.Visibility = Visibility.Visible; }
    }

    private void OnChooseEmail(object sender, RoutedEventArgs e) { ShowError(ChooseError, null); Go(EmailStep); }

    // MARK: 2. Email

    private static bool LooksLikeEmail(string s) => Regex.IsMatch(s.Trim(), @"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$");

    private void OnEmailChanged(object sender, TextChangedEventArgs e) => Paint(SendButton, LooksLikeEmail(EmailBox.Text) && !busy);
    private void OnEmailKey(object sender, KeyRoutedEventArgs e) { if (e.Key == Windows.System.VirtualKey.Enter) OnSendCode(sender, e); }
    private void OnBackToChoose(object sender, RoutedEventArgs e) { ShowError(EmailError, null); Go(ChooseStep); }

    private async void OnSendCode(object sender, RoutedEventArgs e)
    {
        if (busy || !LooksLikeEmail(EmailBox.Text)) return;
        ShowError(EmailError, null);
        SetBusy(true, SendSpinner);
        Paint(SendButton, false);
        try
        {
            email = EmailBox.Text.Trim();
            await SaydApi.SendCode(email);
            CodeInput.Text = "";
            CodeLead.Inlines.Clear();
            CodeLead.Inlines.Add(new Run { Text = "Enter the code we sent to " });
            CodeLead.Inlines.Add(new Run { Text = email, FontFamily = (FontFamily)Application.Current.Resources["GeistSemiBold"], Foreground = (Brush)ThemeLookup.Brush("Ink", this) });
            CodeLead.Inlines.Add(new Run { Text = "." });
            Go(CodeStep);
        }
        catch (Exception ex) { ShowError(EmailError, ex.Message); Shake(EmailFrame); }
        finally { SetBusy(false, SendSpinner); Paint(SendButton, LooksLikeEmail(EmailBox.Text)); }
    }

    // MARK: 3. Code

    /// Six boxes 52 x 62, radius 12, Geist 26 semibold; the current box has a 2 pt accent border;
    /// empty boxes sit at 97% and pop to full size with spring(0.25, bounce 0.4) as digits arrive.
    private void BuildBoxes()
    {
        for (int i = 0; i < 6; i++)
        {
            digits[i] = new TextBlock
            {
                FontFamily = (FontFamily)Application.Current.Resources["GeistSemiBold"], FontSize = 26,
                HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            };
            boxes[i] = new Border { Width = 52, Height = 62, CornerRadius = new CornerRadius(12), BorderThickness = new Thickness(1), Child = digits[i] };
            BoxRow.Children.Add(boxes[i]);
            var b = boxes[i];
            b.Loaded += (_, _) => { Motion.VisualOf(b).CenterPoint = new Vector3(26, 31, 0); Motion.VisualOf(b).Scale = new Vector3(0.97f, 0.97f, 1); PaintBoxes(); };
        }
    }

    private void PaintBoxes()
    {
        string code = CodeInput.Text;
        bool focused = CodeInput.FocusState != FocusState.Unfocused;
        for (int i = 0; i < 6; i++)
        {
            bool now = focused && i == Math.Min(code.Length, 5) && !busy;
            boxes[i].Background = (Brush)ThemeLookup.Brush("Surface", this);
            boxes[i].BorderBrush = (Brush)ThemeLookup.Brush(now ? "Accent" : "Line", this);
            boxes[i].BorderThickness = new Thickness(now ? 2 : 1);
            digits[i].Foreground = (Brush)ThemeLookup.Brush("Ink", this);
            digits[i].Text = i < code.Length ? code[i].ToString() : "";
            float s = i < code.Length ? 1f : 0.97f;
            Motion.Spring(boxes[i], "Scale", new Vector3(s, s, 1), 0.25, 0.4);
        }
    }

    private void OnBoxesTapped(object sender, TappedRoutedEventArgs e) => CodeInput.Focus(FocusState.Programmatic);

    private void OnCodeChanged(object sender, TextChangedEventArgs e)
    {
        string only = new string(CodeInput.Text.Where(char.IsDigit).Take(6).ToArray());
        if (only != CodeInput.Text) { CodeInput.Text = only; CodeInput.SelectionStart = only.Length; return; }
        PaintBoxes();
        if (only.Length == 6) _ = Verify(only);
    }

    private async Task Verify(string code)
    {
        if (busy) return;
        ShowError(CodeError, null);
        busy = true; Checking.Visibility = Visibility.Visible; PaintBoxes();
        try { Finish(await SaydApi.Verify(email, code)); }
        catch (Exception ex) { ShowError(CodeError, ex.Message); CodeInput.Text = ""; Shake(CodeBoxes); }
        finally { busy = false; Checking.Visibility = Visibility.Collapsed; PaintBoxes(); }
    }

    private async void OnResend(Hyperlink sender, HyperlinkClickEventArgs args)
    {
        CodeInput.Text = ""; ShowError(CodeError, null);
        try { await SaydApi.SendCode(email); } catch { }
    }

    private void OnBackToEmail(object sender, RoutedEventArgs e) { ShowError(CodeError, null); CodeInput.Text = ""; Go(EmailStep); }

    // MARK: 4. Name

    private void OnNameChanged(object sender, TextChangedEventArgs e) => Paint(NameButton, NameBox.Text.Trim().Length > 0 && !busy);
    private void OnNameKey(object sender, KeyRoutedEventArgs e) { if (e.Key == Windows.System.VirtualKey.Enter) OnSaveName(sender, e); }

    private async void OnSaveName(object sender, RoutedEventArgs e)
    {
        if (busy || NameBox.Text.Trim().Length == 0) return;
        ShowError(NameError, null);
        SetBusy(true, NameSpinner); Paint(NameButton, false);
        try { Finish(await SaydApi.SetName(NameBox.Text.Trim())); }
        catch (Exception ex) { ShowError(NameError, ex.Message); Shake(NameFrame); }
        finally { SetBusy(false, NameSpinner); Paint(NameButton, NameBox.Text.Trim().Length > 0); }
    }

    // MARK: Done

    private void Finish(SaydApi.AccountInfo account)
    {
        if (account.NeedsName) { Go(NameStep); return; }
        SignedIn?.Invoke(account);
    }

    private async void OnNotYou(object sender, RoutedEventArgs e)
    {
        await SaydApi.SignOut();
        Go(ChooseStep);
    }
}
