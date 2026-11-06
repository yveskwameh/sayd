using System;
using System.Collections.Generic;
using System.IO;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace Sayd;

/// Records the default microphone through WASAPI and hands back 16 kHz mono 16-bit audio, the format Whisper wants.
internal sealed class Recorder
{
    private WasapiCapture? capture;
    private readonly List<float> mono = new();
    private int sourceRate;
    private readonly object gate = new();

    public bool IsRecording => capture != null;
    /// What the last recording got, for the test screen.
    public string LastInfo { get; private set; } = "";
    private int chunks;
    private bool keep;

    /// Loudness of each chunk, 0 to 1, raised on the audio thread. Drives the setup's mic test bars and, later, the pill.
    public event Action<float>? Level;

    /// The microphone in use: the one picked in Settings, or Windows' default.
    public static string DeviceName
    {
        get
        {
            try { using var d = Pick(); return d.FriendlyName; }
            catch { return "Default microphone"; }
        }
    }

    public sealed record Mic(string Id, string Name);

    /// Every microphone Windows has switched on (Settings, Microphone).
    public static List<Mic> Microphones()
    {
        var list = new List<Mic>();
        try
        {
            using var e = new MMDeviceEnumerator();
            foreach (var d in e.EnumerateAudioEndPoints(DataFlow.Capture, DeviceState.Active)) { list.Add(new Mic(d.ID, d.FriendlyName)); d.Dispose(); }
        }
        catch { }
        return list;
    }

    /// The microphone picked in Settings if it's still there, otherwise Windows' default.
    private static MMDevice Pick()
    {
        var e = new MMDeviceEnumerator();
        var id = Settings.Current.MicrophoneId;
        if (id.Length > 0) { try { var d = e.GetDevice(id); if (d.State == DeviceState.Active) return d; } catch { } }
        return e.GetDefaultAudioEndpoint(DataFlow.Capture, Role.Communications);
    }

    /// True when Windows' privacy settings block desktop apps from the microphone.
    public static bool BlockedBySystem
    {
        get
        {
            const string root = @"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
            static string? read(Microsoft.Win32.RegistryKey hive, string path)
            {
                try { using var k = hive.OpenSubKey(path); return k?.GetValue("Value") as string; } catch { return null; }
            }
            return read(Microsoft.Win32.Registry.LocalMachine, root) == "Deny"
                || read(Microsoft.Win32.Registry.CurrentUser, root) == "Deny"
                || read(Microsoft.Win32.Registry.CurrentUser, root + "\\NonPackaged") == "Deny";
        }
    }

    /// keep: false listens for the level only (the mic test) and keeps no audio.
    public void Start(bool keep = true)
    {
        this.keep = keep;
        lock (gate) mono.Clear();
        chunks = 0;
        capture = new WasapiCapture(Pick()); // the chosen microphone, shared mode
        sourceRate = capture.WaveFormat.SampleRate;
        capture.DataAvailable += OnData;
        capture.StartRecording();
    }

    private void OnData(object? sender, WaveInEventArgs e)
    {
        // The sound card can hand over one last chunk just after a stop, when capture is already gone: use the sender.
        if (sender is not WasapiCapture source) return;
        var f = source.WaveFormat;
        chunks++;
        int ch = f.Channels;
        int before;
        lock (gate) before = mono.Count;
        lock (gate)
        {
            if (f.Encoding == WaveFormatEncoding.IeeeFloat || (f.Encoding == WaveFormatEncoding.Extensible && f.BitsPerSample == 32))
            {
                for (int i = 0; i + 4 * ch <= e.BytesRecorded; i += 4 * ch)
                {
                    float sum = 0;
                    for (int c = 0; c < ch; c++) sum += BitConverter.ToSingle(e.Buffer, i + 4 * c);
                    mono.Add(sum / ch);
                }
            }
            else if (f.BitsPerSample == 16)
            {
                for (int i = 0; i + 2 * ch <= e.BytesRecorded; i += 2 * ch)
                {
                    float sum = 0;
                    for (int c = 0; c < ch; c++) sum += BitConverter.ToInt16(e.Buffer, i + 2 * c) / 32768f;
                    mono.Add(sum / ch);
                }
            }
            // Loudness of this chunk: RMS in decibels, -50 dB (silence) to -10 dB (loud) mapped to 0 to 1.
            int count = mono.Count - before;
            if (count > 0)
            {
                double sq = 0;
                for (int i = before; i < mono.Count; i++) sq += mono[i] * mono[i];
                double db = 20 * Math.Log10(Math.Sqrt(sq / count) + 1e-9);
                Level?.Invoke((float)Math.Clamp((db + 50) / 40, 0, 1));
                if (!keep) mono.Clear();
            }
        }
    }

    /// Stops without keeping anything (the mic test, or a cancelled dictation).
    public void Cancel()
    {
        var c = capture;
        capture = null;
        if (c == null) return;
        try { c.StopRecording(); } catch { }
        c.DataAvailable -= OnData;
        c.Dispose();
        lock (gate) mono.Clear();
    }

    /// Stops and returns a WAV file at 16 kHz, or null if there was almost nothing.
    public byte[]? Stop()
    {
        var c = capture;
        capture = null;
        if (c == null) return null;
        c.StopRecording();
        c.DataAvailable -= OnData;

        float[] src;
        lock (gate) src = mono.ToArray();
        var wf = c.WaveFormat;
        LastInfo = $"{src.Length / (double)Math.Max(sourceRate, 1):0.00} s of audio in {chunks} chunks, {wf.Encoding} {wf.BitsPerSample}-bit {wf.Channels} ch {wf.SampleRate} Hz";
        c.Dispose();
        if (src.Length == 0 || sourceRate <= 0) return null;

        // Linear resample to 16 kHz.
        double ratio = sourceRate / 16000.0;
        int n = (int)(src.Length / ratio);
        if (n < 1600) return null; // under 0.1 s
        var pcm = new short[n];
        for (int i = 0; i < n; i++)
        {
            double pos = i * ratio;
            int a = (int)pos;
            int b = Math.Min(a + 1, src.Length - 1);
            double t = pos - a;
            double v = src[a] * (1 - t) + src[b] * t;
            pcm[i] = (short)Math.Clamp(v * 32767, short.MinValue, short.MaxValue);
        }
        return Wav(pcm, 16000);
    }

    private static byte[] Wav(short[] pcm, int rate)
    {
        using var ms = new MemoryStream();
        using var w = new BinaryWriter(ms);
        int bytes = pcm.Length * 2;
        w.Write("RIFF"u8); w.Write(36 + bytes); w.Write("WAVE"u8);
        w.Write("fmt "u8); w.Write(16); w.Write((short)1); w.Write((short)1);
        w.Write(rate); w.Write(rate * 2); w.Write((short)2); w.Write((short)16);
        w.Write("data"u8); w.Write(bytes);
        foreach (var s in pcm) w.Write(s);
        w.Flush();
        return ms.ToArray();
    }
}
