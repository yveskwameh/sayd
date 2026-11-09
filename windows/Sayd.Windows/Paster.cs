using System;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Windows.ApplicationModel.DataTransfer;

namespace Sayd;

/// Puts text into the app in front: clipboard, then Ctrl+V, then the old clipboard back (like Paster.swift).
internal static class Paster
{
    public static async Task Paste(string text)
    {
        string? previous = null;
        try
        {
            var current = Clipboard.GetContent();
            if (current.Contains(StandardDataFormats.Text)) previous = await current.GetTextAsync();
        }
        catch { }

        var package = new DataPackage();
        package.SetText(text);
        // Stays out of Windows' clipboard history and cloud sync.
        Clipboard.SetContentWithOptions(package, new ClipboardContentOptions { IsAllowedInHistory = false, IsRoamable = false });

        await Task.Delay(40);
        bool terminal = IsTerminal(Native.GetForegroundWindow());
        var keys = terminal
            ? new[] { Native.Key(Native.VK_CONTROL, false), Native.Key(Native.VK_SHIFT, false), Native.Key(Native.VK_V, false),
                      Native.Key(Native.VK_V, true), Native.Key(Native.VK_SHIFT, true), Native.Key(Native.VK_CONTROL, true) }
            : new[] { Native.Key(Native.VK_CONTROL, false), Native.Key(Native.VK_V, false),
                      Native.Key(Native.VK_V, true), Native.Key(Native.VK_CONTROL, true) };
        Native.SendInput((uint)keys.Length, keys, Marshal.SizeOf<Native.INPUT>());

        // Give the app time to read the clipboard, then put back what was there.
        await Task.Delay(600);
        if (previous != null)
        {
            var back = new DataPackage();
            back.SetText(previous);
            Clipboard.SetContentWithOptions(back, new ClipboardContentOptions { IsAllowedInHistory = false, IsRoamable = false });
        }
    }

    /// Waits until Ctrl, Alt, Shift and the Windows key are all let go, for up to two seconds (8747fb5 on the Mac).
    /// Ctrl + Alt + V pastes again; sent while Alt is still held, apps read the paste as Ctrl + Alt + V and do nothing.
    public static async Task WaitForModifiersUp()
    {
        int[] keys = { 0x10, 0x11, 0x12, 0x5B, 0x5C }; // Shift, Ctrl, Alt, left and right Windows
        for (int i = 0; i < 100; i++)
        {
            bool held = false;
            foreach (var k in keys) if ((Native.GetAsyncKeyState(k) & 0x8000) != 0) { held = true; break; }
            if (!held) break;
            await Task.Delay(20);
        }
        await Task.Delay(30);
    }

    /// Ctrl+Z in the app in front: the pill's Undo.
    public static void Undo()
    {
        var keys = new[] { Native.Key(Native.VK_CONTROL, false), Native.Key(0x5A, false), Native.Key(0x5A, true), Native.Key(Native.VK_CONTROL, true) };
        Native.SendInput((uint)keys.Length, keys, Marshal.SizeOf<Native.INPUT>());
    }

    /// Puts text on the clipboard and leaves it there (Copy buttons).
    public static void Copy(string text)
    {
        var package = new DataPackage();
        package.SetText(text);
        Clipboard.SetContent(package);
    }

    private static bool IsTerminal(IntPtr hwnd)
    {
        var buf = new char[256];
        int n = Native.GetClassNameW(hwnd, buf, buf.Length);
        var name = new string(buf, 0, Math.Max(n, 0));
        return name is "ConsoleWindowClass" or "CASCADIA_HOSTING_WINDOW_CLASS" or "mintty";
    }
}
