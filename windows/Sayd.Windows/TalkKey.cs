using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json.Serialization;
using Microsoft.UI.Dispatching;

namespace Sayd;

/// The talk key: one or more modifier keys (each side on its own), plus at most one other key (HotkeyMonitor.swift TalkKey).
/// Codes are Windows virtual-key codes. Right Alt is the default on Windows (decided by Yves, 6 Nov 2026).
internal sealed class TalkCombo : IEquatable<TalkCombo>
{
    public List<ushort> Mods { get; set; } = new();
    public ushort? Key { get; set; }

    public TalkCombo() { }
    public TalkCombo(IEnumerable<ushort> mods, ushort? key = null)
    {
        Mods = mods.Distinct().OrderBy(m => m).ToList();
        Key = key;
    }

    public static TalkCombo RightAlt => new(new ushort[] { KeyNames.RAlt });

    [JsonIgnore] public bool IsEmpty => Mods.Count == 0 && Key == null;
    [JsonIgnore] public int Count => Mods.Count + (Key == null ? 0 : 1);
    [JsonIgnore] public IEnumerable<ushort> AllCodes => Key is ushort k ? Mods.Append(k) : Mods;

    /// Modifiers in the order Windows prints them: Ctrl, Windows, Alt, Shift.
    private IEnumerable<ushort> Ordered => KeyNames.ModifierOrder.Where(Mods.Contains);

    /// In words: "Right Alt", "Ctrl + Space". In a combination only right-hand keys say their side.
    [JsonIgnore]
    public string Spoken
    {
        get
        {
            if (Key == null && Mods.Count == 1) return KeyNames.SidedName(Mods[0]);
            var parts = Ordered.Select(m => KeyNames.IsRight(m) ? KeyNames.SidedName(m) : KeyNames.Name(m)).ToList();
            if (Key is ushort k) parts.Add(KeyNames.Name(k));
            return string.Join(" + ", parts);
        }
    }

    /// Short label for titles ("Hold Right Alt and talk"). Windows keys have no symbols, so it is the spoken name.
    [JsonIgnore] public string Short => Spoken;

    /// Where to find it, for people who don't know the keyboard well (on a laptop: Ctrl, fn, Windows, Alt, space, Alt, Ctrl).
    [JsonIgnore]
    public string WhereIs
    {
        get
        {
            if (Key == null && Mods.Count == 1)
            {
                switch (Mods[0])
                {
                    case KeyNames.RAlt: return "The key just right of the space bar. Hold it, talk, let go.";
                    case KeyNames.RCtrl: return "The second key to the right of the space bar. Hold it, talk, let go.";
                    case KeyNames.LAlt: return "The key just left of the space bar. Hold it, talk, let go.";
                    case KeyNames.LWin: return "The Windows key, the second key to the left of the space bar. Hold it, talk, let go.";
                    case KeyNames.LCtrl: return "The bottom left corner key. Hold it, talk, let go.";
                    case KeyNames.RWin: return "Only on some keyboards, to the right of the space bar. Hold it, talk, let go.";
                    case KeyNames.RShift: return "The Shift key on the right. Hold it, talk, let go.";
                }
            }
            return $"Hold {(Count == 2 ? "both keys" : $"all {Count} keys")}, talk, let go.";
        }
    }

    public bool Equals(TalkCombo? other) => other != null && Key == other.Key && Mods.OrderBy(m => m).SequenceEqual(other.Mods.OrderBy(m => m));
    public override bool Equals(object? obj) => Equals(obj as TalkCombo);
    public override int GetHashCode() => HashCode.Combine(Key, string.Join(",", Mods.OrderBy(m => m)));
    public TalkCombo Copy() => new(Mods, Key);
}

internal enum KeyKind { Down, Repeat, Up }

/// Watches the keyboard everywhere in Windows for the talk key (HotkeyMonitor.swift), with the Mac's rules:
/// - The talk key only counts when exactly its keys are held, nothing more.
/// - Pressing any other key while holding cancels it (so Alt + Tab etc. still work).
/// - A talk key with a normal key in it (Ctrl + Space) keeps that key from the app underneath.
/// - Modifier keys are never kept from Windows; when the talk key has Alt or Windows in it, a harmless key is sent
///   at the press, so letting go doesn't open the app's menu bar or the Start menu.
/// While recording a new talk key, every key comes to Sayd and nothing reaches other apps.
internal sealed class TalkKey : IDisposable
{
    private readonly DispatcherQueue queue;
    private readonly Native.HookProc proc;   // kept in a field so the garbage collector never frees it
    private IntPtr hook;

    /// The time of the press, in milliseconds from the keyboard event itself.
    public event Action? Pressed;
    /// valid: a real hold. isTap: a clean quick tap. heldSeconds: how long it was held.
    public event Action<bool, bool, double>? Released;
    /// Esc pressed. Return true to keep it from the app underneath (it cancels hands-free).
    public Func<bool>? OnEscape;
    /// Ctrl + Alt + V or Ctrl + Alt + 1 to 4 (the key code), called inside the hook: keep it quick.
    public Action<ushort>? Shortcut;
    /// Every key Windows reports (code, down or up, injected), for the setup keyboard lighting keys up and the test screen.
    public event Action<ushort, bool, bool>? Seen;

    /// While set, every key event goes here (kind, code, modifiers held) and nothing reaches other apps.
    private volatile Action<KeyKind, ushort, HashSet<ushort>>? recorder;

    private volatile TalkCombo combo = TalkCombo.RightAlt;
    public TalkCombo Combo { get => combo; set { combo = value.Copy(); isDown = false; swallowUp = null; } }

    public const double MinimumHold = 0.25, TapLength = 0.3;

    private readonly HashSet<ushort> heldMods = new();
    private readonly HashSet<ushort> downKeys = new();
    private bool isDown, cancelled;
    private ushort? swallowUp;
    private uint pressedAt;

    public bool IsDown => isDown;

    private uint hookThread;

    /// The hook runs on its own thread with its own message loop (cdb74e3 on the Mac). Windows waits for a low-level
    /// hook before every key reaches any app, so on the UI thread a busy redraw made typing everywhere stall.
    /// Everything that touches the UI is passed to `queue`.
    public TalkKey(DispatcherQueue queue)
    {
        this.queue = queue;
        proc = OnKey;
        int error = 0;
        using var ready = new System.Threading.ManualResetEventSlim();
        var thread = new System.Threading.Thread(() =>
        {
            hookThread = Native.GetCurrentThreadId();
            hook = Native.SetWindowsHookExW(Native.WH_KEYBOARD_LL, proc, Native.GetModuleHandleW(null), 0);
            if (hook == IntPtr.Zero) error = Marshal.GetLastWin32Error();
            ready.Set();
            if (hook == IntPtr.Zero) return;
            while (Native.GetMessageW(out var msg, IntPtr.Zero, 0, 0) > 0) { }
            Native.UnhookWindowsHookEx(hook);
            hook = IntPtr.Zero;
        }) { IsBackground = true, Name = "Sayd talk key", Priority = System.Threading.ThreadPriority.Highest };
        thread.Start();
        ready.Wait();
        if (hook == IntPtr.Zero) throw new InvalidOperationException("Couldn't watch the keyboard (error " + error + ").");
    }

    /// Starts or stops recording a new talk key. Returns true while recording.
    public bool Record(Action<KeyKind, ushort, HashSet<ushort>>? handler)
    {
        recorder = handler;
        isDown = false;
        return handler != null;
    }

    private IntPtr OnKey(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            try { if (Handle(wParam.ToInt32(), Marshal.PtrToStructure<Native.KBDLLHOOKSTRUCT>(lParam))) return new IntPtr(1); }
            catch (Exception e) { App.Log(e); }
        }
        return Native.CallNextHookEx(hook, nCode, wParam, lParam);
    }

    /// Returns true when the key is Sayd's and should not reach the app underneath. Runs on the hook's own thread.
    private bool Handle(int msg, Native.KBDLLHOOKSTRUCT info)
    {
        bool down = msg == Native.WM_KEYDOWN || msg == Native.WM_SYSKEYDOWN;
        bool up = msg == Native.WM_KEYUP || msg == Native.WM_SYSKEYUP;
        if (!down && !up) return false;
        bool injected = (info.flags & Native.LLKHF_INJECTED) != 0;
        ushort vk = (ushort)info.vkCode;
        if (info.dwExtraInfo == Native.SaydTag) return false;          // Sayd's own paste and mask keys
        // AltGr on European layouts sends a fake Left Ctrl before Right Alt (scan code 0x21D). It is not a key you pressed.
        if (vk == KeyNames.LCtrl && (info.scanCode & 0x200) != 0) return false;
        // Windows sometimes reports Alt, Ctrl or Shift without a side; low-level hooks normally get the sided code.
        vk = KeyNames.Sided(vk, (info.flags & Native.LLKHF_EXTENDED) != 0);

        if (Seen is { } seen) { bool d = down, inj = injected; ushort code = vk; queue.TryEnqueue(() => seen(code, d, inj)); }
        if (injected) return false;

        KeyKind kind;
        if (down) { kind = downKeys.Contains(vk) ? KeyKind.Repeat : KeyKind.Down; downKeys.Add(vk); }
        else { kind = KeyKind.Up; downKeys.Remove(vk); }
        bool isMod = KeyNames.Modifiers.Contains(vk);
        if (isMod) { if (down) heldMods.Add(vk); else heldMods.Remove(vk); }

        if (recorder != null)
        {
            recorder(kind, vk, new HashSet<ushort>(heldMods));
            return true;
        }

        var mods = combo.Mods;
        bool exactly = heldMods.SetEquals(mods);
        double time = info.time / 1000.0;

        if (!isMod)
        {
            if (up)
            {
                if (swallowUp == vk) { swallowUp = null; return true; }
                if (isDown && combo.Key == vk) { Release(info.time); return true; }
                return false;
            }
            if (combo.Key == vk)
            {
                if (isDown) return true;                       // key repeat while holding
                if (exactly && kind == KeyKind.Down) { Press(info.time); swallowUp = null; return true; }
            }
            if (isDown) { cancelled = true; return false; }
            if (vk == KeyNames.Esc && kind == KeyKind.Down) return OnEscape?.Invoke() ?? false;
            // Sayd's own shortcuts: Ctrl + Alt + V and Ctrl + Alt + 1 to 4, kept from the app underneath.
            var held = KeyCheck.Of(heldMods);
            if (held == (KeyCheck.Mods.Ctrl | KeyCheck.Mods.Alt) && (vk == 0x56 || (vk >= 0x31 && vk <= 0x34)) && Shortcut != null)
            {
                if (kind == KeyKind.Down) Shortcut(vk);
                swallowUp = vk;
                return true;
            }
            return false;
        }

        // Modifier keys.
        if (combo.Key is ushort main)
        {
            // A combination with a normal key: letting go of one of its modifiers ends it.
            if (isDown && !heldMods.IsSupersetOf(mods)) { swallowUp = main; Release(info.time); }
            else if (isDown && !exactly) cancelled = true;
            return false;
        }

        if (!isDown && exactly && kind == KeyKind.Down) Press(info.time);
        else if (isDown && kind != KeyKind.Repeat)
        {
            if (heldMods.IsSupersetOf(mods)) { if (!exactly) cancelled = true; }  // another modifier joined: a shortcut, not dictation
            else Release(info.time);
        }
        return false;
    }

    private void Press(uint time)
    {
        isDown = true;
        cancelled = false;
        pressedAt = time;
        // Alt or Windows on their own open the menu bar or Start when let go. A harmless key in between stops that.
        if (combo.Mods.Any(m => m is KeyNames.LAlt or KeyNames.RAlt or KeyNames.LWin or KeyNames.RWin)) Native.SendMaskKey();
        queue.TryEnqueue(() => Pressed?.Invoke());
    }

    private void Release(uint time)
    {
        isDown = false;
        double held = unchecked(time - pressedAt) / 1000.0;
        bool isTap = held < TapLength && !cancelled;
        bool valid = held >= MinimumHold && !cancelled;
        queue.TryEnqueue(() => Released?.Invoke(valid, isTap, held));
    }

    public void Dispose()
    {
        if (hookThread != 0) { Native.PostThreadMessageW(hookThread, Native.WM_QUIT, IntPtr.Zero, IntPtr.Zero); hookThread = 0; }
    }
}
