using System;
using NAudio.CoreAudioApi;

namespace Sayd;

/// Keeps music and videos out of the microphone while Sayd listens (AudioDucker.swift, "Lower").
/// Only acts when another app is actually playing sound. Turns the PC's sound down to a safe level
/// (still audible, too quiet for the mic), then puts it back, unless you changed it yourself meanwhile.
/// The volume it changed is saved first, so it can be put back after a crash.
internal static class Ducker
{
    /// About 3 to 4 of the Mac's 16 volume bars: a fixed level, because how much reaches the mic depends on how loud it is.
    public const float SafeLevel = 0.22f;

    public static void Begin()
    {
        if (Settings.Current.WhileTalking != "lower") return;
        try
        {
            using var devices = new MMDeviceEnumerator();
            using var device = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            if (!OthersPlaying(device)) return;
            var volume = device.AudioEndpointVolume;
            float now = volume.MasterVolumeLevelScalar;
            if (volume.Mute || now <= SafeLevel + 0.01f) return;   // already quiet enough
            var s = Settings.Current;
            s.LoweredFrom = now; s.LoweredTo = SafeLevel; s.Save();
            volume.MasterVolumeLevelScalar = SafeLevel;
        }
        catch (Exception e) { App.Log(e); }
    }

    /// Puts the sound back. Called when the dictation ends, and once at start in case Sayd quit while it was lowered.
    public static void End()
    {
        var s = Settings.Current;
        if (s.LoweredFrom is not float before) return;
        try
        {
            using var devices = new MMDeviceEnumerator();
            using var device = devices.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            var volume = device.AudioEndpointVolume;
            // Left alone if you changed the volume yourself while talking.
            if (s.LoweredTo is float set && Math.Abs(volume.MasterVolumeLevelScalar - set) < 0.02f) volume.MasterVolumeLevelScalar = before;
        }
        catch (Exception e) { App.Log(e); }
        s.LoweredFrom = null; s.LoweredTo = null; s.Save();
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
}
