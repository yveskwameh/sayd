using System;
using System.Runtime.InteropServices;
using Microsoft.UI.Dispatching;

namespace Sayd;

/// Watches the talk key everywhere in Windows (like HotkeyMonitor.swift on the Mac).
/// First version: Right Alt, the key in the same place as the Mac's Right Option. It is swallowed so apps never see it.
internal sealed class TalkKey : IDisposable
{
    private readonly DispatcherQueue queue;
    private readonly Native.HookProc proc;   // kept in a field so the garbage collector never frees it
    private IntPtr hook;
    private bool down;

    public event Action? Pressed;
    public event Action? Released;
    /// Every key Windows reports (code and whether it was injected), for the test screen's key readout.
    public event Action<uint, bool>? Seen;
    public ushort Key { get; set; } = Native.VK_RMENU;

    public TalkKey(DispatcherQueue queue)
    {
        this.queue = queue;
        proc = OnKey;
        hook = Native.SetWindowsHookExW(Native.WH_KEYBOARD_LL, proc, Native.GetModuleHandleW(null), 0);
        if (hook == IntPtr.Zero) throw new InvalidOperationException("Couldn't watch the keyboard (error " + Marshal.GetLastWin32Error() + ").");
    }

    private IntPtr OnKey(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            var info = Marshal.PtrToStructure<Native.KBDLLHOOKSTRUCT>(lParam);
            bool ours = (info.flags & Native.LLKHF_INJECTED) != 0 || info.dwExtraInfo == Native.SaydTag;
            int m = wParam.ToInt32();
            if (m == Native.WM_KEYDOWN || m == Native.WM_SYSKEYDOWN)
            {
                uint vk = info.vkCode; bool inj = (info.flags & Native.LLKHF_INJECTED) != 0;
                queue.TryEnqueue(() => Seen?.Invoke(vk, inj));
            }
            if (!ours && info.vkCode == Key)
            {
                int msg = wParam.ToInt32();
                bool isDown = msg == Native.WM_KEYDOWN || msg == Native.WM_SYSKEYDOWN;
                bool isUp = msg == Native.WM_KEYUP || msg == Native.WM_SYSKEYUP;
                if (isDown && !down) { down = true; queue.TryEnqueue(() => Pressed?.Invoke()); }
                else if (isUp && down) { down = false; queue.TryEnqueue(() => Released?.Invoke()); }
                return new IntPtr(1); // swallow it, so holding Right Alt never opens a menu
            }
        }
        return Native.CallNextHookEx(hook, nCode, wParam, lParam);
    }

    public void Dispose()
    {
        if (hook != IntPtr.Zero) { Native.UnhookWindowsHookEx(hook); hook = IntPtr.Zero; }
    }
}
