using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Linq;
using System.Threading.Tasks;
using Windows.Security.Credentials;

namespace Sayd;

/// Talks to Sayd's backend, the same Cloudflare Worker the Mac app uses (SaydAPI.swift).
internal static class SaydApi
{
    public static readonly Uri Base = new("https://api.getsayd.xyz");
    private const string VaultResource = "Sayd";
    private const string VaultUser = "sayd.session";
    private static readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(20) };

    /// "Windows 0.3 (14)", in the Mac's "1.0 (5)" shape: version 0.3.14, where 14 is GitHub's build number.
    public static string AppVersion
    {
        get
        {
            var parts = Updates.Version.Split('.');
            return parts.Length >= 3 ? $"Windows {parts[0]}.{parts[1]} ({parts[2]})" : $"Windows {Updates.Version}";
        }
    }
    public static string DeviceLabel =>
        $"PC {System.Runtime.InteropServices.RuntimeInformation.OSArchitecture}, Windows {Environment.OSVersion.Version.Build}";

    public class ApiError(string code, string message) : Exception(message) { public string Code { get; } = code; }

    /// The session token from sign-in, kept in Windows Credential Manager.
    public static string? Token
    {
        get
        {
            try { var c = new PasswordVault().Retrieve(VaultResource, VaultUser); c.RetrievePassword(); return c.Password; }
            catch { return null; }
        }
        set
        {
            var vault = new PasswordVault();
            try { vault.Remove(vault.Retrieve(VaultResource, VaultUser)); } catch { }
            if (!string.IsNullOrEmpty(value)) vault.Add(new PasswordCredential(VaultResource, VaultUser, value));
        }
    }

    private static async Task<JsonElement> Send(string path, HttpMethod method, HttpContent? content, TimeSpan? timeout = null)
    {
        using var req = new HttpRequestMessage(method, new Uri(Base, path)) { Content = content };
        var token = Token;
        if (token != null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        req.Headers.Add("X-Sayd-Version", AppVersion);
        req.Headers.Add("X-Sayd-Device", DeviceLabel);
        using var cts = new System.Threading.CancellationTokenSource(timeout ?? TimeSpan.FromSeconds(20));
        using var res = await http.SendAsync(req, cts.Token);
        var text = await res.Content.ReadAsStringAsync();
        JsonElement json = default;
        try { json = JsonDocument.Parse(string.IsNullOrWhiteSpace(text) ? "{}" : text).RootElement.Clone(); } catch { }
        if (res.IsSuccessStatusCode) return json;
        string code = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("error", out var e) ? e.GetString() ?? "" : "";
        string msg = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("message", out var m) ? m.GetString() ?? "" : "";
        if ((int)res.StatusCode == 401)
        {
            // The server ended this sign-in (signed out everywhere, the account deleted, or signed in on another
            // computer: one account works on one computer at a time). Sign out here too, whichever call found out.
            if (code == "signed_out" && token != null && Token == token)
            {
                string reason = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("reason", out var why) ? why.GetString() ?? "" : "";
                Settings.Current.SignedOutElsewhere = reason == "other_computer";
                Settings.Current.Save();
                Token = null;
                try { SignedOut?.Invoke(); } catch (Exception ex) { App.Log(ex); }
            }
            throw new ApiError("signed_out", "Sign in to Sayd again.");
        }
        if ((int)res.StatusCode == 402)
        {
            if (json.ValueKind == JsonValueKind.Object && json.TryGetProperty("usage", out var u)) Sayd.Account.SyncUsage(u, withTaste: true);
            throw new ApiError("weekly_limit", "This week's cloud words are used up.");
        }
        // This week's Pro words are used, by the server's count (it keeps the true one): take it, then fall back.
        if ((int)res.StatusCode == 403 && code == "taste_used" && json.TryGetProperty("usage", out var tu)) Sayd.Account.SyncUsage(tu, withTaste: true);
        throw new ApiError(code, msg.Length > 0 ? msg : $"Sayd's server didn't answer ({(int)res.StatusCode}). Try again.");
    }

    private static StringContent Json(object body) =>
        new(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

    /// The signed-in account, from any account reply (sign-in, /v1/me, PATCH /v1/me).
    public sealed record AccountInfo(string Email, string Name, string Method, bool NeedsName)
    {
        public string Initials
        {
            get
            {
                var parts = Name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                var s = string.Concat(System.Linq.Enumerable.Take(parts, 2).Select(p => char.ToUpperInvariant(p[0])));
                return s.Length == 0 ? "S" : s;
            }
        }
        /// "yves@example.com · Signed in with Google"
        public string SignedInLine => $"{Email} · Signed in with {(Method == "google" ? "Google" : Method == "apple" ? "Apple" : "email")}";
    }

    public static Task<JsonElement> Get(string path, TimeSpan? timeout = null) => Send(path, HttpMethod.Get, null, timeout);
    public static Task<JsonElement> Post(string path, object? body) => Send(path, HttpMethod.Post, body == null ? null : Json(body));
    public static Task<JsonElement> Delete(string path) => Send(path, HttpMethod.Delete, null);

    /// The server ended this PC's sign-in. Raised on whichever thread made the request.
    public static event Action? SignedOut;

    private static AccountInfo Info(JsonElement r)
    {
        if (Settings.Current.SignedOutElsewhere) { Settings.Current.SignedOutElsewhere = false; Settings.Current.Save(); }
        if (r.TryGetProperty("token", out var t) && t.ValueKind == JsonValueKind.String) Token = t.GetString();
        Sayd.Account.Apply(r);
        var u = r.GetProperty("user");
        bool needs = r.TryGetProperty("needsName", out var nn) && nn.ValueKind == JsonValueKind.True;
        return new AccountInfo(u.GetProperty("email").GetString() ?? "", u.GetProperty("name").GetString() ?? "",
                               u.GetProperty("method").GetString() ?? "email", needs);
    }

    public static async Task<AccountInfo> GoogleCode(string code, string verifier, string redirect) =>
        Info(await Send("/v1/auth/google/code", HttpMethod.Post, Json(new { code, verifier, redirectUri = redirect })));

    /// Sign in with Apple (AppleAuth.cs): start returns Apple's page and the attempt's state; finish trades the
    /// one-time code from sayd://apple, plus the secret verifier, for a session.
    public static async Task<(string url, string state)> AppleStart(string challenge)
    {
        var r = await Send("/v1/auth/apple/start", HttpMethod.Post, Json(new { challenge }));
        return (r.GetProperty("url").GetString()!, r.GetProperty("state").GetString()!);
    }

    public static async Task<AccountInfo> AppleFinish(string state, string code, string verifier) =>
        Info(await Send("/v1/auth/apple/finish", HttpMethod.Post, Json(new { state, code, verifier })));

    public static async Task<AccountInfo> SetName(string name) =>
        Info(await Send("/v1/me", HttpMethod.Patch, Json(new { name })));

    public static async Task<AccountInfo?> Account()
    {
        if (Token == null) return null;
        try { return Info(await Send("/v1/me", HttpMethod.Get, null)); }
        catch (ApiError e) when (e.Code == "signed_out") { Token = null; return null; }
    }

    public static Task SendCode(string email) =>
        Send("/v1/auth/email/start", HttpMethod.Post, Json(new { email }));

    /// Verifies the code and saves the session token.
    public static async Task<AccountInfo> Verify(string email, string code) =>
        Info(await Send("/v1/auth/email/verify", HttpMethod.Post, Json(new { email, code })));

    /// The signed-in account's email, or null when signed out.
    public static async Task<string?> Me()
    {
        if (Token == null) return null;
        try { var r = await Send("/v1/me", HttpMethod.Get, null); return r.GetProperty("user").GetProperty("email").GetString(); }
        catch (ApiError e) when (e.Code == "signed_out") { Token = null; return null; }
    }

    public static async Task SignOut()
    {
        try { await Send("/v1/auth/signout", HttpMethod.Post, null); } catch { }
        Token = null;
        Sayd.Account.Forget();
    }

    /// The cloud model through Sayd's server (CloudAI.swift, Sayd's own provider): rewrites count toward the week's cloud words.
    public static async Task<string> Chat(string instructions, string prompt, int maxTokens, TimeSpan timeout, string kind = "rewrite")
    {
        var r = await Send("/v1/chat", HttpMethod.Post, Json(new { instructions, prompt, maxTokens, kind }), timeout);
        if (r.TryGetProperty("usage", out var usage)) Sayd.Account.SyncUsage(usage);
        return r.GetProperty("text").GetString() ?? "";
    }

    /// Whisper through Sayd's server, which checks the plan and counts the words. The server takes up to 12 MB a
    /// request (about 6 minutes), so anything over 4 minutes goes in pieces cut at pauses and the words are joined
    /// (Recordings.Pieces, 3 Dec 2026). Each piece of a long one gets a second try after a dropped connection.
    public static async Task<string> Transcribe(byte[] wav)
    {
        var pieces = Recordings.Pieces(wav);
        if (pieces.Count == 1) return await TranscribeOne(wav);
        var parts = new System.Collections.Generic.List<string>();
        foreach (var (start, end) in pieces)
        {
            var piece = Recordings.PieceWav(wav, start, end);
            string text;
            try { text = await TranscribeOne(piece); }
            catch (Exception e) when (e is not ApiError api || api.Code is "server" or "rate_limited" or "server_error")
            {
                await Task.Delay(2000);
                text = await TranscribeOne(piece);
            }
            if (text.Length > 0) parts.Add(text);
        }
        return string.Join(" ", parts);
    }

    private static async Task<string> TranscribeOne(byte[] wav)
    {
        // Built by hand, byte for byte like the Mac app (WhisperCloud.swift), so the server reads it the same way.
        string boundary = "sayd-" + Guid.NewGuid().ToString("N");
        using var body = new System.IO.MemoryStream();
        void Text(string t) { var b = Encoding.UTF8.GetBytes(t); body.Write(b, 0, b.Length); }
        string words = string.Join(", ", new[] { "Sayd" }.Concat(Store.Words).Take(40));
        Text($"--{boundary}\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nNames and terms: {words}.\r\n");
        Text($"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n");
        body.Write(wav, 0, wav.Length);
        Text($"\r\n--{boundary}--\r\n");
        var form = new ByteArrayContent(body.ToArray());
        form.Headers.TryAddWithoutValidation("Content-Type", $"multipart/form-data; boundary={boundary}");
        var r = await Send("/v1/transcribe", HttpMethod.Post, form, TimeSpan.FromSeconds(15));
        if (r.TryGetProperty("usage", out var usage)) Sayd.Account.SyncUsage(usage);
        return (r.GetProperty("text").GetString() ?? "").Trim();
    }
}
