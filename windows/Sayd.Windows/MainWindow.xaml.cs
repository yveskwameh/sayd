using System;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;

namespace Sayd;

public sealed partial class MainWindow : Window
{
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(1) };
    private string? email;

    public MainWindow()
    {
        InitializeComponent();
        AppWindow.Resize(new Windows.Graphics.SizeInt32(1000, 680));
        if (AppWindow.Presenter is OverlappedPresenter p) { p.PreferredMinimumWidth = 1000; p.PreferredMinimumHeight = 680; }
        if (System.IO.File.Exists(System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Sayd.ico")))
            AppWindow.SetIcon(System.IO.Path.Combine(AppContext.BaseDirectory, "Assets", "Sayd.ico"));

        App.Shared.Changed += Refresh;
        Closed += (_, _) => { App.Shared.Changed -= Refresh; timer.Stop(); };
        timer.Tick += (_, _) => MemoryText.Text = App.MemoryLine();
        timer.Start();
        Refresh();
        _ = LoadAccount();
    }

    private async System.Threading.Tasks.Task LoadAccount()
    {
        try { ShowAccount(await SaydApi.Me()); }
        catch (Exception e) { App.Shared.SetStatus(e.Message); }
    }

    private void ShowAccount(string? account)
    {
        SignInPanel.Visibility = account == null ? Visibility.Visible : Visibility.Collapsed;
        SignedInPanel.Visibility = account == null ? Visibility.Collapsed : Visibility.Visible;
        AccountText.Text = account == null ? "" : $"Signed in as {account}";
    }

    private void Refresh()
    {
        StatusText.Text = App.Shared.Status;
        LastText.Text = App.Shared.LastText.Length > 0 ? "Last: " + App.Shared.LastText : "";
        MemoryText.Text = App.MemoryLine();
    }

    private async void OnSendCode(object sender, RoutedEventArgs e)
    {
        email = EmailBox.Text.Trim();
        if (email.Length == 0) return;
        SendButton.IsEnabled = false;
        try { await SaydApi.SendCode(email); App.Shared.SetStatus("Code sent. Check your email."); }
        catch (Exception ex) { App.Shared.SetStatus(ex.Message); }
        finally { SendButton.IsEnabled = true; }
    }

    private async void OnVerify(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrEmpty(email)) email = EmailBox.Text.Trim();
        VerifyButton.IsEnabled = false;
        try
        {
            var account = await SaydApi.Verify(email!, CodeBox.Text.Trim());
            ShowAccount(account);
            App.Shared.SetStatus("Signed in. Hold Right Alt and talk");
        }
        catch (Exception ex) { App.Shared.SetStatus(ex.Message); }
        finally { VerifyButton.IsEnabled = true; }
    }

    private async void OnSignOut(object sender, RoutedEventArgs e)
    {
        await SaydApi.SignOut();
        ShowAccount(null);
        App.Shared.SetStatus("Signed out");
    }
}
