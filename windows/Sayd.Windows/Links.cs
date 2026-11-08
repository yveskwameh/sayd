using System;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Windows.AppLifecycle;

namespace Sayd;

/// sayd:// links, the Mac's application(_:open:) in SaydApp.swift. The checkout's "Back to Sayd" (sayd://upgraded) and the
/// page every email button opens (sayd://open) bring Sayd forward; upgraded also re-checks the plan until the payment shows.
///
/// How a link reaches Sayd: the website build registers sayd: for this user (HKCU\Software\Classes\sayd, written at every
/// start so it follows the installed Sayd.exe); the Microsoft Store build declares it in Package.appxmanifest. Windows then
/// starts a new Sayd.exe with the link. If Sayd is already running, that new copy hands the link to it and exits
/// (Windows App SDK single instance: AppInstance.FindOrRegisterForKey and RedirectActivationToAsync), so the running copy
/// keeps its state. A plain start of Sayd.exe still closes an older copy (App.CloseOldCopy), as before.
internal static class Links
{
    private const string Key = "Sayd.Main";

    /// The link Sayd was started with when no other copy was running. App.OnLaunched handles it.
    public static string? Pending { get; private set; }

    /// First thing in Main. True when another Sayd is running and the link was handed to it, so this copy should exit.
    public static bool HandOver()
    {
        AppActivationArguments args;
        try { args = AppInstance.GetCurrent().GetActivatedEventArgs(); }
        catch { return false; }
        var link = From(args, fromCommandLine: true);
        if (link == null) return false; // a plain start
        Pending = link;
        try
        {
            var key = AppInstance.FindOrRegisterForKey(Key);
            if (key.IsCurrent) return false; // no Sayd running: this copy starts and handles the link itself
            Redirect(key, args);
            return true;
        }
        catch (Exception e) { App.Log(e); return false; }
    }

    /// After a plain start has closed any older copy: this copy owns the key, so later links come here.
    public static void Listen(Action<string> handle)
    {
        try
        {
            var key = AppInstance.FindOrRegisterForKey(Key);
            if (!key.IsCurrent) return;
            AppInstance.GetCurrent().Activated += (_, a) => { var link = From(a, fromCommandLine: false); if (link != null) handle(link); };
        }
        catch (Exception e) { App.Log(e); }
    }

    /// The sayd: link inside an activation: a Store protocol activation, or a website build started with the link
    /// as its argument (the registry command passes it as "%1").
    private static string? From(AppActivationArguments a, bool fromCommandLine)
    {
        try
        {
            if (a.Kind == ExtendedActivationKind.Protocol && a.Data is Windows.ApplicationModel.Activation.IProtocolActivatedEventArgs p)
                return IsOurs(p.Uri?.AbsoluteUri);
            if (a.Kind == ExtendedActivationKind.Launch && a.Data is Windows.ApplicationModel.Activation.ILaunchActivatedEventArgs l
                && Find(l.Arguments) is string fromArgs)
                return fromArgs;
        }
        catch { }
        return fromCommandLine ? Environment.GetCommandLineArgs().Skip(1).Select(IsOurs).FirstOrDefault(x => x != null) : null;
    }

    private static string? Find(string? text) =>
        text?.Split(new[] { ' ', '"' }, StringSplitOptions.RemoveEmptyEntries).Select(IsOurs).FirstOrDefault(x => x != null);

    private static string? IsOurs(string? s) =>
        s != null && s.StartsWith("sayd:", StringComparison.OrdinalIgnoreCase) ? s : null;

    /// Hands the activation to the running copy. The main thread is single-threaded COM, so the hand-over runs on another
    /// thread and this one waits in a way that keeps COM messages moving (Microsoft's single-instance sample).
    private static void Redirect(AppInstance key, AppActivationArguments args)
    {
        try { AllowSetForegroundWindow((uint)key.ProcessId); } catch { }
        var done = CreateEvent(IntPtr.Zero, true, false, null);
        Task.Run(() =>
        {
            try { key.RedirectActivationToAsync(args).AsTask().Wait(); }
            catch (Exception e) { App.Log(e); }
            SetEvent(done);
        });
        CoWaitForMultipleObjects(0, 8000, 1, new[] { done }, out _);
        CloseHandle(done);
    }

#if !SAYD_STORE
    /// The website build: sayd: opens this Sayd.exe. Written at every start, so it follows wherever Sayd is installed.
    public static void RegisterScheme()
    {
        try
        {
            var exe = Environment.ProcessPath;
            if (string.IsNullOrEmpty(exe)) return;
            using var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\sayd");
            k.SetValue("", "URL:Sayd");
            k.SetValue("URL Protocol", "");
            using (var icon = k.CreateSubKey("DefaultIcon")) icon.SetValue("", $"\"{exe}\",0");
            using var command = k.CreateSubKey(@"shell\open\command");
            command.SetValue("", $"\"{exe}\" \"%1\"");
        }
        catch (Exception e) { App.Log(e); }
    }

    /// Uninstalling removes the link too, so a browser never offers a Sayd that's gone.
    public static void UnregisterScheme()
    {
        try { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\sayd", false); } catch { }
    }
#endif

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateEvent(IntPtr attributes, bool manualReset, bool initialState, string? name);
    [DllImport("kernel32.dll")] private static extern bool SetEvent(IntPtr handle);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("ole32.dll")] private static extern uint CoWaitForMultipleObjects(uint flags, uint timeout, uint count, IntPtr[] handles, out uint index);
    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(uint processId);
}
