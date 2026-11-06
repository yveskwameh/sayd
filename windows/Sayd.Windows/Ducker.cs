using System;
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;

namespace Sayd;

/// Keeps music and videos out of the microphone while Sayd listens (AudioDucker.swift).
/// - Lower: turns the PC's sound down to a safe level (still audible, too quiet for the mic), then puts it back.
/// - Mute: silences the output, then puts it back.
/// - Pause: presses the play/pause media key, and presses it again afterwards.
/// It only acts when another app is actually playing sound, and by default only on speakers, since music in
/// headphones barely reaches the mic. What it changed is saved first, so it can be put back after a crash.
internal static class Ducker
{
    /// About 3 to 4 of the Mac's 16 volume bars: a fixed level, because how much reaches the mic depends on how loud it is.
    public const float SafeLevel = 0.22f;
    private static bool muted, paused;

    public static void Begin()
    {
        var mode = Settings.Current.WhileTalking;
        if (mode == "nothing") return;
        try
        {
            using var devices = new MMDeviceEnumerator();
            using var device = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            if (!OthersPlaying(device)) return;
            if (Settings.Current.SpeakersOnly && IsHeadphones(device)) return;
            var volume = device.AudioEndpointVolume;
            switch (mode)
            {
                case "mute":
                    if (volume.Mute) return;
                    volume.Mute = true; muted = true;
                    break;
                case "pause":
                    MediaPlayPause(); paused = true;
                    break;
                default:
                    float now = volume.MasterVolumeLevelScalar;
                    if (volume.Mute || now <= SafeLevel + 0.01f) return;   // already quiet enough
                    var s = Settings.Current;
                    s.LoweredFrom = now; s.LoweredTo = SafeLevel; s.Save();
                    volume.MasterVolumeLevelScalar = SafeLevel;
                    break;
            }
        }
        catch (Exception e) { App.Log(e); }
    }

    /// Puts the sound back. Called when the dictation ends, and once at start in case Sayd quit while it was lowered.
    public static void End()
    {
        if (paused) { paused = false; MediaPlayPause(); }
        var s = Settings.Current;
        if (!muted && s.LoweredFrom is not float) return;
        try
        {
            using var devices = new MMDeviceEnumerator();
            using var device = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var volume = device.AudioEndpointVolume;
            if (muted) { volume.Mute = false; muted = false; }
            // Left alone if you changed the volume yourself while talking.
            if (s.LoweredFrom is float before && s.LoweredTo is float set && Math.Abs(volume.MasterVolumeLevelScalar - set) < 0.02f)
                volume.MasterVolumeLevelScalar = before;
        }
        catch (Exception e) { App.Log(e); }
        if (s.LoweredFrom != null) { s.LoweredFrom = null; s.LoweredTo = null; s.Save(); }
    }

    private static bool OthersPlaying(MMDevice device)
    {
        var sessions = device.AudioSessionManager.Sessions;
        uint me = (uint)Environment.ProcessId;
        for (int i = 0; i < sessions.Count; i++)
        {
            using var session = sessions[i];
            if (session.State == NAudio.CoreAudioApi.Interfaces.AudioSessionState.AudioSessionStateActive
                && session.GetProcessID != me && !session.IsSystemSoundsSession) return true;
        }
        return false;
    }

    /// Headphones or a headset, from the output's form factor (3 headphones, 5 headset, 7 handset, 4 bluetooth headset reported as headset).
    public static bool IsHeadphones(MMDevice device)
    {
        try
        {
            var value = device.Properties[PropertyKeys.PKEY_AudioEndpoint_FormFactor].Value;
            int form = Convert.ToInt32(value);
            return form is 3 or 5 or 7;
        }
        catch { return false; }
    }

    /// "Speakers" or "Headphones", for the Settings line.
    public static string OutputKind()
    {
        try
        {
            using var devices = new MMDeviceEnumerator();
            using var device = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            return $"{(IsHeadphones(device) ? "Headphones" : "Speakers")}: {device.FriendlyName}";
        }
        catch { return "No sound output found"; }
    }

    private static void MediaPlayPause()
    {
        var keys = new[] { Native.Key(0xB3, false), Native.Key(0xB3, true) };
        Native.SendInput((uint)keys.Length, keys, Marshal.SizeOf<Native.INPUT>());
    }
}
