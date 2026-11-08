using System;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using LLama;
using LLama.Batched;
using LLama.Common;
using LLama.Native;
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
    private static BatchedExecutor? executor;
    // The instructions, already read: Qwen's memory right after reading them, saved once per writing style and copied
    // back for every polish, so a polish only reads your dictation. Reading about 500 tokens of instructions takes up to
    // half a minute on a slow two-core processor.
    private static string? readInstructions;
    private static Conversation.State? afterInstructions;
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

    /// Loads the model and reads the instructions while you're still talking, so the polish after it only reads what you
    /// said. Called when a dictation starts in Private mode. Does nothing when it's all ready already.
    public static void Warm(string instructions)
    {
        if (!IsReady) return;
        _ = Task.Run(async () =>
        {
            if (!await one.WaitAsync(0)) return; // a polish is running and keeps everything loaded
            try { await Prepare(instructions); }
            catch (Exception e) { App.Log(e); }
            finally { ScheduleUnload(); one.Release(); }
        });
    }

    /// The model in memory and the instructions read. Returns the seconds each took (0 when it was ready already).
    private static async Task<(double load, double instructions)> Prepare(string instructions)
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        double load = 0;
        if (weights == null || executor == null)
        {
            // Every core: you aren't typing while Sayd writes, and reading the text is the slow part on a processor.
            // Context: instructions plus a long dictation and its rewrite. One conversation at a time.
            var cores = Math.Max(1, Environment.ProcessorCount);
            var parameters = new ModelParams(ModelPath) { ContextSize = 4096, GpuLayerCount = 0, Threads = cores, BatchThreads = cores, SeqMax = 1 };
            weights = await LLamaWeights.LoadFromFileAsync(parameters);
            executor = new BatchedExecutor(weights, parameters);
            load = clock.Elapsed.TotalSeconds;
        }
        if (readInstructions == instructions && afterInstructions != null) return (load, 0);
        afterInstructions?.Dispose();
        afterInstructions = null; readInstructions = null;
        var reading = clock.Elapsed.TotalSeconds;
        using (var system = executor.Create())
        {
            system.Prompt(executor.Context.Tokenize($"<|im_start|>system\n{instructions}<|im_end|>\n", true, true));
            await InferAll(system, CancellationToken.None);
            afterInstructions = system.Save();
        }
        readInstructions = instructions;
        return (load, clock.Elapsed.TotalSeconds - reading);
    }

    /// Runs the model until everything given to the conversation is read (long text is read in several batches).
    private static async Task InferAll(Conversation conversation, CancellationToken token)
    {
        while (conversation.RequiresInference)
        {
            token.ThrowIfCancellationRequested();
            var result = await executor!.Infer(token);
            if (result != DecodeResult.Ok) throw new InvalidOperationException("Private writing couldn't run: " + result);
        }
    }

    /// Rewrites with Qwen on this PC: the same instructions and prompt the cloud gets (Writer.cs). Throws on a timeout,
    /// so the dictation falls back to Instant like the Mac.
    public static async Task<string> Respond(string instructions, string prompt, int maxTokens, TimeSpan timeout)
    {
        if (!IsReady) throw new InvalidOperationException("The private writing model isn't downloaded yet.");
        await one.WaitAsync();
        Conversation? chat = null;
        try
        {
            // Loading the model and reading the instructions happen once (often while you talk, see Warm) and don't
            // count toward the time limits.
            var (loaded, read) = await Prepare(instructions);
            var vocab = weights!.Vocab;
            var stops = new[] { vocab.EOS, vocab.EOT };

            // Two limits: reading the dictation until the first word, then writing the answer.
            using var cancel = new CancellationTokenSource(FirstWordLimit);
            var clock = System.Diagnostics.Stopwatch.StartNew();
            var user = executor!.Context.Tokenize($"<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n", false, true);
            chat = executor.Load(afterInstructions!);
            using var sampler = new DefaultSamplingPipeline { Temperature = 0 };
            var decoder = new StreamingTokenDecoder(executor.Context) { DecodeSpecialTokens = true };
            var output = new StringBuilder();
            double first = -1;
            int pieces = 0;
            try
            {
                chat.Prompt(user);
                await InferAll(chat, cancel.Token);
                first = clock.Elapsed.TotalSeconds;
                cancel.CancelAfter(timeout);
                while (pieces < maxTokens)
                {
                    var token = sampler.Sample(executor.Context, chat.GetSampleIndex());
                    if (Array.IndexOf(stops, token) >= 0) break;
                    decoder.Add(token);
                    output.Append(decoder.Read());
                    pieces++;
                    var text = output.ToString();
                    if (text.Contains("<|im_end|>") || text.Contains("<|endoftext|>")) break;
                    chat.Prompt(token);
                    await InferAll(chat, cancel.Token);
                }
            }
            catch (OperationCanceledException) { }
            var writing = first < 0 ? 0 : clock.Elapsed.TotalSeconds - first;
            LastRaw = output.ToString();
            LastTimings = $"{Environment.ProcessorCount} threads, load {loaded:0.0} s, instructions {(read > 0 ? $"read in {read:0.0} s" : "already read")}, "
                        + $"dictation {user.Length} tokens, "
                        + (first < 0 ? $"no first word within {FirstWordLimit.TotalSeconds:0} s"
                                     : $"first word after {first:0.0} s, {pieces} pieces in {writing:0.0} s ({(writing > 0 ? pieces / writing : 0):0.0} a second)");
            // Out of time: never paste half an answer, Writer falls back to Instant.
            if (cancel.IsCancellationRequested) throw new TimeoutException("Private writing took too long: " + LastTimings);
            return Clean(LastRaw);
        }
        finally
        {
            chat?.Dispose();
            ScheduleUnload();
            one.Release();
        }
    }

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
        afterInstructions?.Dispose();
        afterInstructions = null; readInstructions = null;
        executor?.Dispose();
        executor = null;
        weights?.Dispose();
        weights = null;
    }

    private static void TryDelete(string path) { try { if (File.Exists(path)) File.Delete(path); } catch { } }
}
