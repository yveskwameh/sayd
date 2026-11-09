using System;
using System.Runtime.InteropServices;

namespace Sayd;

/// Win32 calls the Windows App SDK doesn't wrap: the low-level keyboard hook and synthesized key presses.
internal static partial class Native
{
    public const int WH_KEYBOARD_LL = 13;
    public const int WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105;
    public const uint LLKHF_INJECTED = 0x10, LLKHF_EXTENDED = 0x01;
    public const ushort VK_CONTROL = 0x11, VK_SHIFT = 0x10, VK_V = 0x56, VK_RMENU = 0xA5, VK_LMENU = 0xA4, VK_MENU = 0x12;
    public const uint INPUT_KEYBOARD = 1, KEYEVENTF_KEYUP = 0x0002;
    /// Marks Sayd's own key presses so the hook can skip them.
    public static readonly IntPtr SaydTag = new(0x53415944); // "SAYD"

    public delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct KBDLLHOOKSTRUCT { public uint vkCode, scanCode, flags, time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT { public uint type; public InputUnion u; }

    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SetWindowsHookExW(int idHook, HookProc lpfn, IntPtr hMod, uint dwThreadId);

    [DllImport("user32.dll")]
    public static extern bool UnhookWindowsHookEx(IntPtr hhk);

    [StructLayout(LayoutKind.Sequential)]
    public struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public int ptX, ptY; }

    public const uint WM_QUIT = 0x0012;

    [DllImport("user32.dll")]
    public static extern int GetMessageW(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll")]
    public static extern bool PostThreadMessageW(uint idThread, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr GetModuleHandleW(string? lpModuleName);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    /// The program behind the window in front, like "slack.exe", for per-app writing styles.
    public static string? ForegroundProcess()
    {
        try
        {
            GetWindowThreadProcessId(GetForegroundWindow(), out uint pid);
            if (pid == 0) return null;
            using var p = System.Diagnostics.Process.GetProcessById((int)pid);
            return p.ProcessName.ToLowerInvariant() + ".exe";
        }
        catch { return null; }
    }

    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr hwnd);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hwnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassNameW(IntPtr hWnd, char[] lpClassName, int nMaxCount);

    public static INPUT Key(ushort vk, bool up) => new()
    {
        type = INPUT_KEYBOARD,
        u = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = up ? KEYEVENTF_KEYUP : 0, dwExtraInfo = SaydTag } }
    };

    /// A key that does nothing (0xE8, unassigned), pressed by Sayd so letting go of Alt or the Windows key alone
    /// doesn't open the app's menu bar or the Start menu.
    public static void SendMaskKey()
    {
        var keys = new[] { Key(0xE8, false), Key(0xE8, true) };
        SendInput((uint)keys.Length, keys, Marshal.SizeOf<INPUT>());
    }

    // MARK: Hotkeys (checking whether another app already uses a combination)

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll")]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    public const uint MOD_ALT = 1, MOD_CONTROL = 2, MOD_SHIFT = 4, MOD_WIN = 8, MOD_NOREPEAT = 0x4000;

    // MARK: Windows that float (the pill)

    public const int GWL_EXSTYLE = -20, GWL_STYLE = -16;
    public const long WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x80, WS_EX_TOPMOST = 0x8, WS_EX_APPWINDOW = 0x40000;
    public const int SW_HIDE = 0, SW_SHOWNOACTIVATE = 4;
    public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;
    public static readonly IntPtr HWND_TOPMOST = new(-1);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
    public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public const int DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWA_BORDER_COLOR = 34, DWMWCP_DONOTROUND = 1, DWMWA_COLOR_NONE = unchecked((int)0xFFFFFFFE);

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [DllImport("user32.dll")]
    public static extern bool GetCursorPos(out POINT p);

    // MARK: The system compositor's dispatcher queue, which a transparent window backdrop needs

    [StructLayout(LayoutKind.Sequential)]
    public struct DispatcherQueueOptions { public int dwSize, threadType, apartmentType; }

    [DllImport("CoreMessaging.dll")]
    public static extern int CreateDispatcherQueueController(DispatcherQueueOptions options, out IntPtr controller);

    private static IntPtr systemQueue;

    /// Windows.UI.Composition needs a Windows.System dispatcher queue on the thread. WinUI only makes its own kind.
    public static void EnsureSystemDispatcherQueue()
    {
        if (systemQueue != IntPtr.Zero || Windows.System.DispatcherQueue.GetForCurrentThread() != null) return;
        var options = new DispatcherQueueOptions { dwSize = Marshal.SizeOf<DispatcherQueueOptions>(), threadType = 2, apartmentType = 0 };
        CreateDispatcherQueueController(options, out systemQueue);
    }

    // MARK: See-through windows (the pill and the tray panel)

    [StructLayout(LayoutKind.Sequential)]
    private struct MARGINS { public int Left, Right, Top, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct DWM_BLURBEHIND
    {
        public uint dwFlags;
        [MarshalAs(UnmanagedType.Bool)] public bool fEnable;
        public IntPtr hRgnBlur;
        [MarshalAs(UnmanagedType.Bool)] public bool fTransitionOnMaximized;
    }

    [DllImport("dwmapi.dll")] private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref MARGINS margins);
    [DllImport("dwmapi.dll")] private static extern int DwmEnableBlurBehindWindow(IntPtr hwnd, ref DWM_BLURBEHIND blur);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateRectRgn(int x1, int y1, int x2, int y2);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr obj);

    private delegate IntPtr SubclassProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam, UIntPtr id, UIntPtr data);
    [DllImport("comctl32.dll")] private static extern bool SetWindowSubclass(IntPtr hwnd, SubclassProc proc, UIntPtr id, UIntPtr data);
    [DllImport("comctl32.dll")] private static extern IntPtr DefSubclassProc(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] private static extern int FillRect(IntPtr hdc, ref RECT rect, IntPtr brush);
    [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);
    [DllImport("user32.dll")] private static extern bool InvalidateRect(IntPtr hwnd, IntPtr rect, bool erase);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateSolidBrush(uint color);

    private const uint WM_ERASEBKGND = 0x0014, WM_DWMCOMPOSITIONCHANGED = 0x031E, WM_NCCALCSIZE = 0x0083;
    private static readonly IntPtr Black = CreateSolidBrush(0);
    private static readonly SubclassProc SeeThroughProc = (h, msg, w, l, id, data) =>
    {
        if (msg == WM_ERASEBKGND) { ClearTo(h, w); return new IntPtr(1); }
        // No frame at all: the whole window is content. Otherwise Windows draws a 1 px frame around the pill's window.
        if (msg == WM_NCCALCSIZE && w != IntPtr.Zero) return IntPtr.Zero;
        if (msg == WM_DWMCOMPOSITIONCHANGED) ConfigureDwm(h);
        return DefSubclassProc(h, msg, w, l);
    };

    /// With blur-behind on, black is fully see-through. Windows' own background is white, so it's painted black.
    private static void ClearTo(IntPtr hwnd, IntPtr hdc)
    {
        GetClientRect(hwnd, out var r);
        FillRect(hdc, ref r, Black);
    }

    private static void ConfigureDwm(IntPtr hwnd)
    {
        var none = new MARGINS();
        DwmExtendFrameIntoClientArea(hwnd, ref none);
        var region = CreateRectRgn(-2, -2, -1, -1);
        var blur = new DWM_BLURBEHIND { dwFlags = 0x1 | 0x2, fEnable = true, hRgnBlur = region };
        DwmEnableBlurBehindWindow(hwnd, ref blur);
        DeleteObject(region);
    }

    /// Lets the desktop show through wherever Sayd draws nothing (the same method as WinUIEx's TransparentTintBackdrop).
    /// Without it Windows fills the window with white: the white box around the pill.
    public static void MakeSeeThrough(IntPtr hwnd)
    {
        try
        {
            ConfigureDwm(hwnd);
            SetWindowSubclass(hwnd, SeeThroughProc, (UIntPtr)0x5341, UIntPtr.Zero);
            // Windows asks for the frame size again, now zero.
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | 0x0004 | 0x0020);
            var dc = GetDC(hwnd);
            ClearTo(hwnd, dc);
            ReleaseDC(hwnd, dc);
        }
        catch (Exception e) { App.Log(e); }
    }

    /// Paints the background clear again (after the window moves or changes size).
    public static void Repaint(IntPtr hwnd) => InvalidateRect(hwnd, IntPtr.Zero, true);
}
