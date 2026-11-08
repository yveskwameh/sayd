using System;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using LLama;
using LLama.Common;
using LLama.Sampling;

namespace Sayd;

/// Private mode's writing styles: Qwen on this PC through llama.cpp (LLamaSharp), the Windows side of QwenEngine.swift,
/// so Polish, Structure and Pidgin to English work with nothing leaving the PC, and offline.
/// The model (Qwen3.5 2B, the same model as the Mac's smaller size, quantised to 4 bits, about 1.3 GB) is downloaded once
/// from Hugging Face into %LOCALAPPDATA%\Sayd\models, like private speech. It runs on the processor (no graphics card
/// needed), loads on the first polish and frees its memory after 15 minutes without dictating, like the Mac.
internal static class PrivateWriter
{
    public const string ModelName = "Qwen3.5-2B-Q4_K_M.gguf";
    public const string DownloadSize = "1.3 GB";
    private const string Url = "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/" + ModelName;
    private static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd", "models");
    public static string ModelPath => Path.Combine(Folder, ModelName);

    public enum State { NotDownloaded, Downloading, Ready, Failed }
    public static State Status { get; private set; } = File.Exists(ModelPath) ? State.Ready : State.NotDownloaded;
    public static double Progress { get; private set; }
    public static string? Error { get; private set; }
    public static bool IsReady => Status == State.Ready;
    /// What the model wrote last, before any clean-up (for the build check and the crash file).
    public static string LastRaw { get; private set; } = "";
    /// Timings of the last polish, for the build check: loading, reading the prompt (until the first word), writing.
    public static string LastTimings { get; private set; } = "";
    /// How long reading the instructions and the dictation may take before the first word. The build check raises it
    /// to measure how slow a machine really is.
    public static TimeSpan FirstWordLimit { get; set; } = TimeSpan.FromSeconds(30);

    /// Download progress or a state change. Raised on any thread.
    public static event Action? Changed;

    private static CancellationTokenSource? download;
    private static LLamaWeights? weights;
    private static ModelParams? parameters;
    private static readonly SemaphoreSlim one = new(1, 1); // one polish at a time
    private static Timer? unload;

    public static string StatusLine => Status switch
    {
        State.Downloading => $"Downloading, {(int)(Progress * 100)}%",
        State.Ready => "Downloaded. Polishes on this PC, a few seconds each.",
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
            long total = res.Content.Headers.ContentLength ?? 1_280_835_840;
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
            File.Move(part, ModelPath, overwrite: true);
            Status = State.Ready;
        }
        catch (OperationCanceledException) { Status = State.NotDownloaded; TryDelete(part); }
        catch (Exception e) { App.Log(e); Status = State.Failed; Error = "The download didn't finish. Check the internet and try again."; TryDelete(part); }
        Changed?.Invoke();
    }

    public static void CancelDownload() => download?.Cancel();

    public static void Remove()
    {
        Unload();
        TryDelete(ModelPath);
        Status = State.NotDownloaded;
        Changed?.Invoke();
    }

    /// Rewrites with Qwen on this PC: the same instructions and prompt the cloud gets (Writer.cs). Throws on a timeout,
    /// so the dictation falls back to Instant like the Mac.
    public static async Task<string> Respond(string instructions, string prompt, int maxTokens, TimeSpan timeout)
    {
        if (!IsReady) throw new InvalidOperationException("The private writing model isn't downloaded yet.");
        await one.WaitAsync();
        try
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            double loaded = 0;
            if (weights == null)
            {
                // Loading takes a few seconds the first time and doesn't count toward the time limit.
                // Threads: leave one core for the app you're typing into. Context: instructions plus a long dictation.
                parameters = new ModelParams(ModelPath) { ContextSize = 4096, GpuLayerCount = 0, Threads = Math.Max(1, Environment.ProcessorCount - 1) };
                weights = await LLamaWeights.LoadFromFileAsync(parameters);
                loaded = clock.Elapsed.TotalSeconds;
            }
            // Two limits: reading the prompt until the first word (slow on the processor, longer prompt = longer wait),
            // then writing the answer.
            using var cancel = new CancellationTokenSource(FirstWordLimit);
            var executor = new StatelessExecutor(weights, parameters!);
            var settings = new InferenceParams
            {
                MaxTokens = maxTokens,
                AntiPrompts = new[] { "<|im_end|>", "<|endoftext|>" },
                SamplingPipeline = new DefaultSamplingPipeline { Temperature = 0 },
            };
            var output = new StringBuilder();
            var started = clock.Elapsed.TotalSeconds;
            double first = -1;
            int pieces = 0;
            try
            {
                await foreach (var piece in executor.InferAsync(Chat(instructions, prompt), settings, cancel.Token))
                {
                    if (first < 0) { first = clock.Elapsed.TotalSeconds - started; cancel.CancelAfter(timeout); }
                    pieces++;
                    output.Append(piece);
                }
            }
            catch (OperationCanceledException) { }
            var writing = first < 0 ? 0 : clock.Elapsed.TotalSeconds - started - first;
            LastRaw = output.ToString();
            LastTimings = $"{Environment.ProcessorCount} threads, load {loaded:0.0} s, prompt about {(Chat(instructions, prompt).Length / 4)} tokens, "
                        + (first < 0 ? $"no first word within {FirstWordLimit.TotalSeconds:0} s"
                                     : $"first word after {first:0.0} s, {pieces} pieces in {writing:0.0} s ({(writing > 0 ? pieces / writing : 0):0.0} a second)");
            // Out of time: never paste half an answer, Writer falls back to Instant.
            if (cancel.IsCancellationRequested) throw new TimeoutException("Private writing took too long: " + LastTimings);
            return Clean(LastRaw);
        }
        finally
        {
            ScheduleUnload();
            one.Release();
        }
    }

    /// Qwen's chat format, with an empty thinking block so it answers straight away (the Mac turns thinking off too).
    private static string Chat(string instructions, string prompt) =>
        $"<|im_start|>system\n{instructions}<|im_end|>\n<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n";

    /// Drops any <think> block and the end markers that slip through.
    private static string Clean(string text)
    {
        while (text.IndexOf("<think>", StringComparison.Ordinal) is int start and >= 0)
        {
            int end = text.IndexOf("</think>", start, StringComparison.Ordinal);
            text = end < 0 ? text[..start] : text.Remove(start, end + "</think>".Length - start);
        }
        foreach (var marker in new[] { "<|im_end|>", "<|endoftext|>" }) text = text.Replace(marker, "");
        return text.Trim();
    }

    /// Frees about 1.5 GB of memory when you haven't dictated for 15 minutes.
    private static void ScheduleUnload()
    {
        unload?.Dispose();
        unload = new Timer(_ => { if (one.Wait(0)) { try { Unload(); } finally { one.Release(); } } }, null, TimeSpan.FromMinutes(15), Timeout.InfiniteTimeSpan);
    }

    public static void Unload()
    {
        weights?.Dispose();
        weights = null;
    }

    private static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }
}
