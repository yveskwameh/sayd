using System;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Whisper.net;

namespace Sayd;

/// Private mode's speech: Whisper on this PC through whisper.cpp (Whisper.net), so nothing leaves the PC and it works offline.
/// Used when you choose This PC for speech, and on Free once the week's cloud words are used up.
/// The model (Whisper small, quantised, about 190 MB) is downloaded once from Hugging Face into %LOCALAPPDATA%\Sayd\models.
internal static class PrivateSpeech
{
    public const string ModelName = "ggml-small-q5_1.bin";
    public const string DownloadSize = "190 MB";
    private const string Url = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/" + ModelName;
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd", "models");
    public static string ModelPath => Path.Combine(Folder, ModelName);

    public enum State { NotDownloaded, Downloading, Ready, Failed }
    public static State Status { get; private set; } = File.Exists(Path.Combine(Folder, ModelName)) ? State.Ready : State.NotDownloaded;
    public static double Progress { get; private set; }
    public static string? Error { get; private set; }
    public static bool IsReady => Status == State.Ready;

    /// Raised on the thread that changed it; the UI enqueues itself.
    public static event Action? Changed;

    private static WhisperFactory? factory;
    private static CancellationTokenSource? download;

    public static string StatusLine => Status switch
    {
        State.Downloading => $"Downloading, {(int)(Progress * 100)}%",
        State.Ready => "Ready, works offline",
        State.Failed => Error ?? "The download didn't finish. Try again.",
        _ => $"{DownloadSize} download",
    };

    public static async Task Download()
    {
        if (Status is State.Downloading or State.Ready) return;
        Status = State.Downloading; Progress = 0; Error = null; Changed?.Invoke();
        download = new CancellationTokenSource();
        var part = ModelPath + ".part";
        try
        {
            Directory.CreateDirectory(Folder);
            using var http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
            using var res = await http.GetAsync(Url, HttpCompletionOption.ResponseHeadersRead, download.Token);
            res.EnsureSuccessStatusCode();
            long total = res.Content.Headers.ContentLength ?? 190_000_000;
            await using (var input = await res.Content.ReadAsStreamAsync(download.Token))
            await using (var output = File.Create(part))
            {
                var buffer = new byte[1 << 16];
                long done = 0; int n; var last = DateTime.MinValue;
                while ((n = await input.ReadAsync(buffer, download.Token)) > 0)
                {
                    await output.WriteAsync(buffer.AsMemory(0, n), download.Token);
                    done += n;
                    Progress = Math.Min(1, (double)done / total);
                    if ((DateTime.Now - last).TotalMilliseconds > 250) { last = DateTime.Now; Changed?.Invoke(); }
                }
            }
            File.Move(part, ModelPath, true);
            Status = State.Ready;
        }
        catch (OperationCanceledException) { Status = State.NotDownloaded; TryDelete(part); }
        catch (Exception e) { App.Log(e); Status = State.Failed; Error = "The download didn't finish. Check the internet and try again."; TryDelete(part); }
        Changed?.Invoke();
    }

    public static void CancelDownload() => download?.Cancel();

    /// Removes the model to free the space.
    public static void Remove()
    {
        factory?.Dispose(); factory = null;
        TryDelete(ModelPath);
        Status = State.NotDownloaded;
        Changed?.Invoke();
    }

    private static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }

    /// Turns 16 kHz mono WAV into text on this PC. Your dictionary words are given to Whisper as a hint, like the cloud.
    public static async Task<string> Transcribe(byte[] wav)
    {
        if (!IsReady) throw new InvalidOperationException("Private speech isn't downloaded yet. Get it in Settings, AI and privacy.");
        return await Task.Run(async () =>
        {
            factory ??= WhisperFactory.FromPath(ModelPath);
            string words = string.Join(", ", new[] { "Sayd" }.Concat(Store.Words).Take(40));
            using var processor = factory.CreateBuilder().WithLanguage("auto").WithPrompt($"Names and terms: {words}.").Build();
            using var stream = new MemoryStream(wav);
            var text = new StringBuilder();
            await foreach (var segment in processor.ProcessAsync(stream)) text.Append(segment.Text);
            return text.ToString().Trim();
        });
    }

    /// Frees the model's memory when Sayd has been idle a while (it loads again on the next private dictation).
    public static void Unload() { factory?.Dispose(); factory = null; }
}
