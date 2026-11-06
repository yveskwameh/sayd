using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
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

    public const string AppVersion = "Windows 0.1 (1)";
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
        if ((int)res.StatusCode == 401) throw new ApiError("signed_out", "Sign in to Sayd again.");
        if ((int)res.StatusCode == 402) throw new ApiError("weekly_limit", "This week's cloud words are used up.");
        throw new ApiError(code, msg.Length > 0 ? msg : $"Sayd's server didn't answer ({(int)res.StatusCode}). Try again.");
    }

    private static StringContent Json(object body) =>
        new(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

    public static Task SendCode(string email) =>
        Send("/v1/auth/email/start", HttpMethod.Post, Json(new { email }));

    /// Verifies the code, saves the token and returns the account's email.
    public static async Task<string> Verify(string email, string code)
    {
        var r = await Send("/v1/auth/email/verify", HttpMethod.Post, Json(new { email, code }));
        if (r.TryGetProperty("token", out var t)) Token = t.GetString();
        return r.GetProperty("user").GetProperty("email").GetString() ?? email;
    }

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
    }

    /// Whisper through Sayd's server, which checks the plan and counts the words.
    public static async Task<string> Transcribe(byte[] wav)
    {
        // Built by hand, byte for byte like the Mac app (WhisperCloud.swift), so the server reads it the same way.
        string boundary = "sayd-" + Guid.NewGuid().ToString("N");
        using var body = new System.IO.MemoryStream();
        void Text(string t) { var b = Encoding.UTF8.GetBytes(t); body.Write(b, 0, b.Length); }
        Text($"--{boundary}\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nNames and terms: Sayd.\r\n");
        Text($"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n");
        body.Write(wav, 0, wav.Length);
        Text($"\r\n--{boundary}--\r\n");
        var form = new ByteArrayContent(body.ToArray());
        form.Headers.TryAddWithoutValidation("Content-Type", $"multipart/form-data; boundary={boundary}");
        var r = await Send("/v1/transcribe", HttpMethod.Post, form, TimeSpan.FromSeconds(15));
        return (r.GetProperty("text").GetString() ?? "").Trim();
    }
}
