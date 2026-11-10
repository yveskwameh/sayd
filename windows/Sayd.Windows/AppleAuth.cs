using System;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

namespace Sayd;

/// Sign in with Apple through Apple's web sign-in in the default browser, like AppleAuth.swift on the Mac (10 Nov 2026).
/// Sayd makes a secret verifier, asks Sayd's server to start (sending only the verifier's SHA-256) and opens Apple's page.
/// Apple sends the result to Sayd's server, which opens sayd://apple?state=…&code=… (Links.cs hands it to App.HandleLink).
/// The app then trades that one-time code plus its verifier for a session (backend/src/apple.ts), so a copied link is
/// useless without the verifier, which never leaves this PC.
internal static class AppleAuth
{
    public sealed class Cancelled : Exception { public Cancelled() : base("Sign in with Apple was cancelled.") { } }

    private static TaskCompletionSource<string>? pending;
    private static string? pendingState;

    public static void Cancel()
    {
        pending?.TrySetException(new Cancelled());
        pending = null;
        pendingState = null;
    }

    /// Opens Apple's sign-in page and waits until Sayd's server sends the person back. Returns (state, code, verifier).
    public static async Task<(string state, string code, string verifier)> SignIn()
    {
        Cancel(); // clicking again starts over (for example if the browser tab was closed)
        string verifier = Base64Url(RandomNumberGenerator.GetBytes(32));
        string challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var (url, state) = await SaydApi.AppleStart(challenge);
        var wait = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending = wait;
        pendingState = state;
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        string code = await wait.Task;
        return (state, code, verifier);
    }

    /// A sayd:// link. True when it was Apple's hand-back (sayd://apple), handled or not.
    public static bool Handle(string link)
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) || !uri.Host.Equals("apple", StringComparison.OrdinalIgnoreCase)) return false;
        var wait = pending;
        if (wait == null) return true;
        var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
        string? state = pendingState;
        pending = null;
        pendingState = null;
        if (query["error"] == "cancelled") wait.TrySetException(new Cancelled());
        else if (query["state"] == state && !string.IsNullOrEmpty(query["code"])) wait.TrySetResult(query["code"]!);
        else wait.TrySetException(new Exception("Sign in with Apple didn't work. Try again."));
        return true;
    }

    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
