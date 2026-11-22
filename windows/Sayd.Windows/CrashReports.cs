using System;
using System.Linq;
using System.Text.RegularExpressions;
using Sentry;
using Sentry.Protocol;

namespace Sayd;

/// Crash reports (Yves, 8 Nov 2026), like the Mac's: Sentry's free plan, data stored in the EU (project sayd-windows).
/// Anonymous: no IP address (SendDefaultPii off), no user or install id, no PC name, no Windows account name in file
/// paths, no locale or timezone, no breadcrumbs (they could hold window titles), no tracing, no session tracking.
/// A report holds the error itself: where in Sayd's code it happened, the Sayd version and the Windows version.
/// On by default, with "Share anonymous crash reports" in Settings, AI and privacy. Only real crashes are sent
/// (the three handlers in App), never the everyday errors App.Log writes down.
internal static class CrashReports
{
    /// Not a secret: it only allows sending reports to Sayd's Sentry project, never reading them.
    private const string Dsn = "https://c78c40e71f68074fd4fdfd6a83341dcf@o4512386739666944.ingest.de.sentry.io/4512395311251536";
    private static IDisposable? running;

    /// At start, and whenever the switch changes.
    public static void Update()
    {
        try
        {
            bool on = Settings.Current.ShareCrashReports;
            if (on && running == null) Start();
            else if (!on && running != null) { running.Dispose(); running = null; }
        }
        catch { }
    }

    /// Sends one crash. Does nothing while the switch is off.
    public static void Capture(Exception? e)
    {
        if (running == null || e == null) return;
        try { SentrySdk.CaptureException(e); SentrySdk.FlushAsync(TimeSpan.FromSeconds(2)).Wait(TimeSpan.FromSeconds(3)); } catch { }
    }

    /// A dictation that failed on Sayd's side (not a lost connection), so we hear about it without anyone writing in.
    /// Only the error, never what was said. Nothing is sent with the switch off.
    public static void ReportProblem(string what, Exception? e)
    {
        if (running == null) return;
        try
        {
            if (e != null) SentrySdk.CaptureException(e, scope => scope.SetTag("problem", what));
            else SentrySdk.CaptureMessage("Dictation didn't go through: " + what, SentryLevel.Error);
        }
        catch { }
    }

    private static void Start()
    {
        running = SentrySdk.Init(o =>
        {
            o.Dsn = Dsn;
            o.Debug = false;
            o.SendDefaultPii = false;
            o.AutoSessionTracking = false;
            o.MaxBreadcrumbs = 0;
            o.IsGlobalModeEnabled = true; // a desktop app: one user, one scope
            o.Release = $"sayd-windows@{Updates.Version}";
#if DEBUG
            o.Environment = "debug";
#else
            o.Environment = "production";
#endif
            o.SetBeforeSend((e, _) => Scrub(e));
        });
    }

    /// Removes anything that could point to a person or a PC before a report leaves.
    private static SentryEvent Scrub(SentryEvent e)
    {
        e.User = new SentryUser();
        e.ServerName = null;
        e.Contexts.Remove("culture");
        e.Contexts.Device.Name = null;
        e.Contexts.Device.Timezone = null;
        foreach (var ex in e.SentryExceptions ?? Enumerable.Empty<SentryException>())
        {
            foreach (var f in ex.Stacktrace?.Frames ?? Enumerable.Empty<SentryStackFrame>())
            {
                f.FileName = HidePath(f.FileName);
                f.AbsolutePath = HidePath(f.AbsolutePath);
            }
            ex.Value = HidePath(ex.Value);
        }
        if (e.Message is { } m) m.Formatted = HidePath(m.Formatted);
        return e;
    }

    /// "C:\Users\yves\AppData\…" becomes "C:\Users\~\AppData\…".
    private static string? HidePath(string? path) =>
        path == null ? null : Regex.Replace(path, @"([A-Za-z]:\\Users\\)[^\\]+", "$1~", RegexOptions.IgnoreCase);
}
