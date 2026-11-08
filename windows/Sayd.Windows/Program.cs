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
            .OnBeforeUninstallFastCallback(_ => App.LaunchAtLogin = false)
            .Run();
#endif

        WinRT.ComWrappersSupport.InitializeComWrappers();
        Application.Start(p =>
        {
            var context = new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread());
            SynchronizationContext.SetSynchronizationContext(context);
            _ = new App();
        });
    }
}
