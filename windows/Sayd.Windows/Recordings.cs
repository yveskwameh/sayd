using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace Sayd;

/// Recordings on this PC (Yves, 3 Dec 2026), the same idea as the Mac's RecordingStore and the phones' Recordings.
///   - Long dictations go to Whisper in pieces of about 3 minutes, cut at a pause (Pieces), because Sayd's server
///     takes up to 12 MB a request (about 6 minutes). An 11-minute dictation was refused as too long on Android.
///   - Each dictation that went through keeps its recording in %LOCALAPPDATA%\Sayd\Recordings, named by its History
///     id, squeezed to .m4a when Windows can (a .wav otherwise), for 30 days by default (Settings, AI and privacy,
///     Keep recordings for), so it can be played and saved from History. Never sent anywhere to be stored.
internal static class Recordings
{
    private const int Rate = 16_000;
    private const int Header = 44;
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sayd", "Recordings");

    // MARK: Pieces for the server

    /// Up to 4 minutes goes in one piece; longer ones are cut at the quietest half second between 2.5 and 3.5 minutes in.
    public static List<(int Start, int End)> Pieces(byte[] wav)
    {
        int total = Math.Max(0, (wav.Length - Header) / 2);
        var out_ = new List<(int, int)>();
        int start = 0;
        while (total - start > 240 * Rate)
        {
            int cut = Quietest(wav, start + 150 * Rate, Math.Min(start + 210 * Rate, total));
            out_.Add((start, cut));
            start = cut;
        }
        out_.Add((start, total));
        return out_;
    }

    private static int Quietest(byte[] wav, int from, int to)
    {
        const int frame = 320; // 20 ms
        int frames = (to - from) / frame;
        if (frames < 30) return to;
        var energy = new double[frames];
        for (int i = 0; i < frames; i++)
        {
            double sum = 0;
            int baseByte = Header + (from + i * frame) * 2;
            for (int j = 0; j < frame; j++)
            {
                double v = BitConverter.ToInt16(wav, baseByte + j * 2);
                sum += v * v;
            }
            energy[i] = sum;
        }
        const int span = 25; // 0.5 s
        double run = 0;
        for (int i = 0; i < span; i++) run += energy[i];
        double best = run;
        int bestAt = 0;
        for (int i = span; i < frames; i++)
        {
            run += energy[i] - energy[i - span];
            if (run < best) { best = run; bestAt = i - span + 1; }
        }
        return from + (bestAt + span / 2) * frame;
    }

    /// One piece as its own WAV.
    public static byte[] PieceWav(byte[] wav, int start, int end)
    {
        int len = (end - start) * 2;
        var outWav = new byte[Header + len];
        Buffer.BlockCopy(wav, 0, outWav, 0, Header);
        Buffer.BlockCopy(wav, Header + start * 2, outWav, Header, len);
        BitConverter.GetBytes(36 + len).CopyTo(outWav, 4);
        BitConverter.GetBytes(len).CopyTo(outWav, 40);
        return outWav;
    }

    // MARK: Kept recordings

    /// The kept recording of a History dictation, if there is one.
    public static string? PathFor(Guid id)
    {
        foreach (var ext in new[] { ".m4a", ".wav" })
        {
            var p = Path.Combine(Folder, id.ToString("N") + ext);
            if (File.Exists(p)) return p;
        }
        return null;
    }

    /// Keeps a dictation's recording, in the background.
    public static void Save(byte[] wav, Guid id)
    {
        if (Settings.Current.RecordingKeepDays == 0 || wav.Length < Header + Rate) return;
        _ = Task.Run(async () =>
        {
            try
            {
                Directory.CreateDirectory(Folder);
                var wavPath = Path.Combine(Folder, id.ToString("N") + ".wav");
                File.WriteAllBytes(wavPath, wav);
                if (await Squeeze(wavPath, Path.Combine(Folder, id.ToString("N") + ".m4a"))) File.Delete(wavPath);
            }
            catch (Exception e) { App.Log(e); }
        });
    }

    /// AAC in an .m4a through Windows' own encoder (about 0.25 MB a minute). False keeps the WAV.
    private static async Task<bool> Squeeze(string wavPath, string m4aPath)
    {
        try
        {
            var src = await global::Windows.Storage.StorageFile.GetFileFromPathAsync(wavPath);
            var folder = await global::Windows.Storage.StorageFolder.GetFolderFromPathAsync(Folder);
            var dst = await folder.CreateFileAsync(Path.GetFileName(m4aPath), global::Windows.Storage.CreationCollisionOption.ReplaceExisting);
            var profile = global::Windows.Media.MediaProperties.MediaEncodingProfile.CreateM4a(global::Windows.Media.MediaProperties.AudioEncodingQuality.Low);
            profile.Audio = global::Windows.Media.MediaProperties.AudioEncodingProperties.CreateAac(16_000, 1, 32_000);
            var prepared = await new global::Windows.Media.Transcoding.MediaTranscoder().PrepareFileTranscodeAsync(src, dst, profile);
            if (!prepared.CanTranscode) { await dst.DeleteAsync(); return false; }
            await prepared.TranscodeAsync();
            return new FileInfo(m4aPath).Length > 0;
        }
        catch (Exception e)
        {
            App.Log(e);
            try { File.Delete(m4aPath); } catch { }
            return false;
        }
    }

    public static void Delete(Guid id)
    {
        foreach (var ext in new[] { ".m4a", ".wav" })
            try { File.Delete(Path.Combine(Folder, id.ToString("N") + ext)); } catch { }
    }

    public static void DeleteAll()
    {
        try { if (Directory.Exists(Folder)) foreach (var f in Directory.GetFiles(Folder)) try { File.Delete(f); } catch { } }
        catch (Exception e) { App.Log(e); }
    }

    /// Removes recordings past the keep time, and any whose dictation is no longer in History.
    public static void Prune()
    {
        try
        {
            if (!Directory.Exists(Folder)) return;
            int keep = Settings.Current.RecordingKeepDays;
            var dates = Store.History.GroupBy(e => e.Id.ToString("N")).ToDictionary(g => g.Key, g => g.First().Date);
            var cutoff = keep > 0 ? DateTime.Now.AddDays(-keep) : DateTime.MinValue;
            foreach (var f in Directory.GetFiles(Folder))
            {
                var id = Path.GetFileNameWithoutExtension(f);
                if (keep == 0 || !dates.TryGetValue(id, out var date) || date < cutoff)
                    try { File.Delete(f); } catch { }
            }
        }
        catch (Exception e) { App.Log(e); }
    }

    public static long BytesUsed
    {
        get
        {
            try { return Directory.Exists(Folder) ? Directory.GetFiles(Folder).Sum(f => new FileInfo(f).Length) : 0; }
            catch { return 0; }
        }
    }

    /// Copies a recording to Downloads as "Sayd 2026-12-03 at 20.41.05.m4a" and shows it in File Explorer.
    public static bool SaveToDownloads(string source, DateTime date)
    {
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            Directory.CreateDirectory(folder);
            var path = Path.Combine(folder, $"Sayd {date:yyyy-MM-dd} at {date:HH.mm.ss}{Path.GetExtension(source)}");
            File.Copy(source, path, true);
            Process.Start("explorer.exe", $"/select,\"{path}\"");
            return true;
        }
        catch (Exception e) { App.Log(e); return false; }
    }

    /// A failed dictation's WAV, for Play and Save in History.
    public static string? FailedPath(FailedDictation item) => FailedStore.PathOf(item);

    /// "34 MB" for the Settings line.
    public static string Size(long bytes) => bytes < 1_000_000 ? $"{(bytes + 999) / 1000} KB" : bytes < 1_000_000_000 ? $"{(bytes + 500_000) / 1_000_000} MB" : $"{bytes / 1e9:0.0} GB";

    /// "1:05" or "11:02".
    public static string Length(double secs)
    {
        int s = Math.Max(0, (int)secs);
        return s >= 3600 ? $"{s / 3600}:{s / 60 % 60:00}:{s % 60:00}" : $"{s / 60}:{s % 60:00}";
    }
}

/// Plays one recording at a time, for History's play buttons.
internal static class RecordingPlayer
{
    private static global::Windows.Media.Playback.MediaPlayer? player;
    public static string? Playing { get; private set; }
    public static event Action? Changed;

    public static void Toggle(string path)
    {
        try
        {
            if (Playing == path && player != null) { player.Pause(); Playing = null; Changed?.Invoke(); return; }
            player?.Dispose();
            player = new global::Windows.Media.Playback.MediaPlayer { Source = global::Windows.Media.Core.MediaSource.CreateFromUri(new Uri(path)) };
            player.MediaEnded += (_, _) => { Playing = null; App.Shared.RunOnUi(() => Changed?.Invoke()); };
            player.Play();
            Playing = path;
            Changed?.Invoke();
        }
        catch (Exception e) { App.Log(e); }
    }

    public static void Stop()
    {
        player?.Dispose();
        player = null;
        Playing = null;
    }
}
