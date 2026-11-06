using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Sayd;

/// Google sign-in in the default browser, like GoogleAuth.swift on the Mac: PKCE, prompt=select_account.
/// Windows uses a loopback address (http://127.0.0.1:<port>/) for Google's reply, and the server swaps the code
/// (Google's Desktop app clients need a secret for that, which stays on the server).
internal static class GoogleAuth
{
    public const string ClientId = "6285970191-2k8e5iumt8qj0o90b1ngltcuqj06mghh.apps.googleusercontent.com";
    public sealed class Cancelled : Exception { public Cancelled() : base("Google sign-in was cancelled.") { } }

    private static CancellationTokenSource? running;

    public static void Cancel() { running?.Cancel(); running = null; }

    /// Opens Google, waits for the browser to come back, and returns (code, verifier, redirect address).
    public static async Task<(string code, string verifier, string redirect)> SignIn()
    {
        Cancel(); // clicking again starts over
        var cts = running = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        string verifier = Base64Url(RandomNumberGenerator.GetBytes(48));
        string challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        string state = Base64Url(RandomNumberGenerator.GetBytes(24));

        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        int port = ((IPEndPoint)listener.LocalEndpoint).Port;
        string redirect = $"http://127.0.0.1:{port}/";
        string url = "https://accounts.google.com/o/oauth2/v2/auth"
            + "?client_id=" + Uri.EscapeDataString(ClientId)
            + "&redirect_uri=" + Uri.EscapeDataString(redirect)
            + "&response_type=code&scope=" + Uri.EscapeDataString("openid email profile")
            + "&code_challenge=" + challenge + "&code_challenge_method=S256"
            + "&state=" + state + "&prompt=select_account";
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

        try
        {
            while (true)
            {
                using var client = await listener.AcceptTcpClientAsync(cts.Token);
                string? path = null;
                NetworkStream? stream = null;
                try
                {
                    // Browsers open spare "warm-up" connections that send nothing; skip those instead of stopping.
                    stream = client.GetStream();
                    using var readTimeout = CancellationTokenSource.CreateLinkedTokenSource(cts.Token);
                    readTimeout.CancelAfter(TimeSpan.FromSeconds(3));
                    var buf = new byte[8192];
                    int n = await stream.ReadAsync(buf, readTimeout.Token);
                    if (n <= 0) continue;
                    string line = Encoding.ASCII.GetString(buf, 0, n).Split("\r\n")[0];   // GET /?state=...&code=... HTTP/1.1
                    var parts = line.Split(' ');
                    if (parts.Length > 1 && parts[0] == "GET") path = parts[1];
                }
                catch (OperationCanceledException) when (!cts.IsCancellationRequested) { continue; }
                catch (System.IO.IOException) { continue; }
                if (path == null || stream == null) continue;

                var query = System.Web.HttpUtility.ParseQueryString(path.Contains('?') ? path[(path.IndexOf('?') + 1)..] : "");
                if (query["state"] == null && query["code"] == null && query["error"] == null)
                {
                    try { await Reply(stream, 404, ""); } catch { }
                    continue; // favicon and the like
                }
                bool ok = query["state"] == state && query["code"] != null;
                try
                {
                    await Reply(stream, 200, ok
                        ? Page("You're signed in", "You can close this tab and go back to Sayd.")
                        : Page("Sign-in didn't finish", "Go back to Sayd and try again."));
                }
                catch { }
                if (query["error"] == "access_denied") throw new Cancelled();
                if (!ok) throw new Exception("Google sign-in didn't work. Try again.");
                App.Shared.BringToFront();
                return (query["code"]!, verifier, redirect);
            }
        }
        catch (OperationCanceledException) { throw new Cancelled(); }
        finally { listener.Stop(); }
    }

    private static async Task Reply(NetworkStream s, int status, string html)
    {
        var body = Encoding.UTF8.GetBytes(html);
        var head = Encoding.ASCII.GetBytes($"HTTP/1.1 {status} OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n");
        await s.WriteAsync(head);
        await s.WriteAsync(body);
    }

    /// The page the browser shows after Google: plain, in Sayd's colours, no external files.
    private static string Page(string title, string line) =>
        "<!doctype html><meta charset=utf-8><title>Sayd</title><style>body{margin:0;height:100vh;display:grid;place-items:center;background:#F7FAF7;color:#0F1A14;"
        + "font:15px system-ui,sans-serif}@media(prefers-color-scheme:dark){body{background:#09100C;color:#EEF6F0}}h1{font:400 34px Georgia,serif;margin:0 0 8px}p{margin:0;color:#4F5F56}"
        + "@media(prefers-color-scheme:dark){p{color:#9DB1A4}}</style><main style=\"text-align:center\"><h1>" + title + "</h1><p>" + line + "</p></main>";

    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
