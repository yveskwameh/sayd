using System;
using System.IO;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace Sayd;

/// The soft click when Sayd starts and stops listening (the Mac plays Tink at 35%), made here so there is no sound file.
internal static class Sound
{
    public static void Start() => Play(1320, 0.05);
    public static void Stop() => Play(880, 0.05);

    private static void Play(double hz, double seconds)
    {
        if (!Settings.Current.PlaySounds) return;
        try
        {
            const int rate = 44100;
            int n = (int)(rate * seconds);
            var bytes = new byte[n * 4];
            for (int i = 0; i < n; i++)
            {
                double t = (double)i / rate;
                // A short bell: a quick attack, then a fast fade. 35% volume, like the Mac.
                double env = Math.Min(1, t / 0.003) * Math.Exp(-t * 70);
                float v = (float)(0.35 * env * Math.Sin(2 * Math.PI * hz * t));
                BitConverter.TryWriteBytes(bytes.AsSpan(i * 4), v);
            }
            var output = new WasapiOut(AudioClientShareMode.Shared, 40);
            output.Init(new RawSourceWaveStream(new MemoryStream(bytes), WaveFormat.CreateIeeeFloatWaveFormat(rate, 1)));
            output.PlaybackStopped += (_, _) => output.Dispose();
            output.Play();
        }
        catch (Exception e) { App.Log(e); }
    }
}
