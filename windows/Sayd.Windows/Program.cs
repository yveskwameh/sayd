using System;
using System.Threading;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Velopack;

namespace Sayd;

/// Sayd's own start (instead of the one XAML generates), so Velopack runs first. During install, update and
/// uninstall, Velopack starts Sayd.exe with its own arguments; Run() handles those and exits before any window opens.
public static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
#if !SAYD_STORE
        // The Microsoft Store build installs and updates through the Store, so it has no Velopack.
        VelopackApp.Build()
            // Uninstalling also removes "Open at login", so Windows doesn't try to start a Sayd that's gone.
            .OnBeforeUninstallFastCallback(_ => { App.LaunchAtLogin = false; Links.UnregisterScheme(); })
            .Run();
#endif

        // The build machine's check of private writing (windows-app.yml): one Pidgin sentence through Qwen on the
        // processor, the result written to a file, no window.
        if (args.Length >= 2 && args[0] == "--check-private-writing") { CheckPrivateWriting(args[1]); return; }

        // Started by a sayd:// link while Sayd is already running: hand the link over and stop here.
        if (Links.HandOver()) return;

        WinRT.ComWrappersSupport.InitializeComWrappers();
        Application.Start(p =>
        {
            var context = new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread());
            SynchronizationContext.SetSynchronizationContext(context);
            _ = new App();
        });
    }

    private static void CheckPrivateWriting(string output)
    {
        string line;
        var watch = System.Diagnostics.Stopwatch.StartNew();
        try
        {
            const string said = "abeg tell the team say the launch go shift to Monday, we still dey wait for legal";
            // Measure how slow this machine really is: up to 3 minutes for the first word.
            PrivateWriter.FirstWordLimit = TimeSpan.FromMinutes(3);
            var text = System.Threading.Tasks.Task.Run(() =>
                Writer.Rewrite(said, "pidgin", StyleTuning.Standard("pidgin"), onDevice: true)).GetAwaiter().GetResult();
            // The same text back means the model's answer was dropped (empty, or far too long): that's a failure too.
            line = string.Equals(text.Trim(), said, StringComparison.OrdinalIgnoreCase)
                ? $"failed in {watch.Elapsed.TotalSeconds:0.0} s: the text came back unchanged"
                : $"ok in {watch.Elapsed.TotalSeconds:0.0} s: {text}";
        }
        catch (Exception e) { line = $"failed after {watch.Elapsed.TotalSeconds:0.0} s: {e.GetType().Name}: {e.Message}"; }
        var raw = PrivateWriter.LastRaw.Replace("\r", "").Replace("\n", " \u23CE ");
        line += $"\ntimings: {PrivateWriter.LastTimings}";
        line += $"\nraw ({PrivateWriter.LastRaw.Length} characters): {(raw.Length > 1500 ? raw[..1500] + "..." : raw)}";
        try { System.IO.File.WriteAllText(output, line); } catch { }
    }
}
