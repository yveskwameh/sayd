using System;
using System.Collections.Generic;
using System.Linq;

namespace Sayd;

/// Key names and the drawn PC keyboard (KeyboardPicker.swift KeyNames, for a Windows laptop keyboard).
internal static class KeyNames
{
    public const ushort LShift = 0xA0, RShift = 0xA1, LCtrl = 0xA2, RCtrl = 0xA3, LAlt = 0xA4, RAlt = 0xA5, LWin = 0x5B, RWin = 0x5C;
    public const ushort Esc = 0x1B, Caps = 0x14, Space = 0x20, Enter = 0x0D, Tab = 0x09, Back = 0x08, Delete = 0x2E;
    public const ushort Left = 0x25, Up = 0x26, Right = 0x27, Down = 0x28;
    /// Marks the arrows cell on the drawing.
    public const int ArrowsCode = -1;

    public static readonly HashSet<ushort> Modifiers = new() { LShift, RShift, LCtrl, RCtrl, LAlt, RAlt, LWin, RWin };
    public static readonly ushort[] ModifierOrder = { LCtrl, RCtrl, LWin, RWin, LAlt, RAlt, LShift, RShift };

    /// Some keyboards report Alt, Ctrl or Shift without a side. The extended flag tells right from left.
    public static ushort Sided(ushort vk, bool extended) => vk switch
    {
        0x10 => LShift,
        0x11 => extended ? RCtrl : LCtrl,
        0x12 => extended ? RAlt : LAlt,
        _ => vk,
    };

    public sealed record Cell(int? Code, string Glyph, string Word, double Units, bool Right = false, bool Logo = false);

    private static Cell K(int? code, string glyph, string word = "", double u = 1, bool right = false, bool logo = false) => new(code, glyph, word, u, right, logo);

    /// A Windows laptop keyboard. Every row is 15 units wide. fn is drawn but can't be a talk key: the keyboard handles it itself.
    public static readonly Cell[][] Layout =
    {
        new[] { K(Esc, "", "esc", 1.25) }
            .Concat(Enumerable.Range(0, 12).Select(i => K(0x70 + i, "F" + (i + 1))))
            .Append(K(Delete, "", "delete", 1.75, right: true)).ToArray(),
        new[] { K(0xC0, "`") }
            .Concat(new (int, string)[] { (0x31, "1"), (0x32, "2"), (0x33, "3"), (0x34, "4"), (0x35, "5"), (0x36, "6"), (0x37, "7"), (0x38, "8"), (0x39, "9"), (0x30, "0"), (0xBD, "-"), (0xBB, "=") }.Select(k => K(k.Item1, k.Item2)))
            .Append(K(Back, "", "backspace", 2, right: true)).ToArray(),
        new[] { K(Tab, "", "tab", 1.5) }
            .Concat(new (int, string)[] { (0x51, "Q"), (0x57, "W"), (0x45, "E"), (0x52, "R"), (0x54, "T"), (0x59, "Y"), (0x55, "U"), (0x49, "I"), (0x4F, "O"), (0x50, "P"), (0xDB, "["), (0xDD, "]") }.Select(k => K(k.Item1, k.Item2)))
            .Append(K(0xDC, "\\", "", 1.5)).ToArray(),
        new[] { K(Caps, "", "caps lock", 1.75) }
            .Concat(new (int, string)[] { (0x41, "A"), (0x53, "S"), (0x44, "D"), (0x46, "F"), (0x47, "G"), (0x48, "H"), (0x4A, "J"), (0x4B, "K"), (0x4C, "L"), (0xBA, ";"), (0xDE, "'") }.Select(k => K(k.Item1, k.Item2)))
            .Append(K(Enter, "", "enter", 2.25, right: true)).ToArray(),
        new[] { K(LShift, "", "shift", 2.25) }
            .Concat(new (int, string)[] { (0x5A, "Z"), (0x58, "X"), (0x43, "C"), (0x56, "V"), (0x42, "B"), (0x4E, "N"), (0x4D, "M"), (0xBC, ","), (0xBE, "."), (0xBF, "/") }.Select(k => K(k.Item1, k.Item2)))
            .Append(K(RShift, "", "shift", 2.75, right: true)).ToArray(),
        new[]
        {
            K(LCtrl, "", "ctrl", 1.25), K(null, "", "fn"), K(LWin, "", "", 1.25, logo: true), K(LAlt, "", "alt", 1.25), K(Space, "", "", 5),
            K(RAlt, "", "alt", 1.25, right: true), K(RCtrl, "", "ctrl", 1.25, right: true), K(ArrowsCode, "", "", 2.75),
        },
    };

    /// The normal (non-modifier) keys on the drawing, for the red dots.
    public static readonly ushort[] DrawnNormalKeys = Layout.SelectMany(r => r).Where(c => c.Code is int code && code >= 0)
        .Select(c => (ushort)c.Code!.Value).Where(c => !Modifiers.Contains(c) && c != Caps)
        .Concat(new[] { Left, Up, Right, Down }).ToArray();

    private static readonly Dictionary<ushort, string> Names = BuildNames();

    private static Dictionary<ushort, string> BuildNames()
    {
        var n = new Dictionary<ushort, string>
        {
            [Space] = "Space", [Enter] = "Enter", [Tab] = "Tab", [Back] = "Backspace", [Delete] = "Delete", [Esc] = "Esc", [Caps] = "Caps Lock",
            [Left] = "Left Arrow", [Right] = "Right Arrow", [Down] = "Down Arrow", [Up] = "Up Arrow",
            [0x24] = "Home", [0x23] = "End", [0x21] = "Page Up", [0x22] = "Page Down", [0x2D] = "Insert",
            [0xC0] = "`", [0xBD] = "-", [0xBB] = "=", [0xDB] = "[", [0xDD] = "]", [0xDC] = "\\", [0xBA] = ";", [0xDE] = "'",
            [0xBC] = ",", [0xBE] = ".", [0xBF] = "/", [0xE2] = "\\",
            [0x5D] = "Menu", [0x2C] = "Print Screen", [0x13] = "Pause", [0x91] = "Scroll Lock", [0x90] = "Num Lock",
            [LShift] = "Shift", [RShift] = "Shift", [LCtrl] = "Ctrl", [RCtrl] = "Ctrl", [LAlt] = "Alt", [RAlt] = "Alt", [LWin] = "Windows", [RWin] = "Windows",
            [0x6A] = "Num *", [0x6B] = "Num +", [0x6D] = "Num -", [0x6E] = "Num .", [0x6F] = "Num /",
        };
        for (ushort c = 0x41; c <= 0x5A; c++) n[c] = ((char)c).ToString();
        for (ushort c = 0x30; c <= 0x39; c++) n[c] = ((char)c).ToString();
        for (int i = 0; i < 24; i++) n[(ushort)(0x70 + i)] = "F" + (i + 1);
        for (int i = 0; i < 10; i++) n[(ushort)(0x60 + i)] = "Num " + i;
        return n;
    }

    public static string Name(ushort code) => Names.TryGetValue(code, out var s) ? s : $"Key {code}";
    public static bool IsRight(ushort code) => code is RShift or RCtrl or RAlt or RWin;
    public static string SidedName(ushort code) => Modifiers.Contains(code) ? (IsRight(code) ? "Right " : "Left ") + Name(code) : Name(code);

    public static bool IsFunctionKey(ushort code) => code >= 0x70 && code <= 0x87;
    public static bool IsEditing(ushort code) => code is Enter or Tab or Back or Delete or Esc or Left or Right or Up or Down or 0x24 or 0x23 or 0x21 or 0x22 or 0x2D;
    public static bool IsPrintable(ushort code)
    {
        if (code == Space) return true;
        if (!Names.TryGetValue(code, out var n)) return !IsFunctionKey(code) && !IsEditing(code) && !Modifiers.Contains(code);
        return n.Length == 1 || (code >= 0x60 && code <= 0x6F);
    }
}

/// Is this key free? (KeyboardPicker.swift KeyVerdict.)
internal sealed record KeyVerdict(KeyVerdict.Kind Level, string TitleText, string DetailText)
{
    public enum Kind { Free, Warn, Taken }
    public static readonly KeyVerdict FreeVerdict = new(Kind.Free, "", "");
    public bool IsFree => Level == Kind.Free;
    public string Title(TalkCombo key) => IsFree ? $"{key.Spoken} is free." : TitleText;
    public string Detail(TalkCombo key) => IsFree ? (key.Count == 1 ? "Hold it, talk, let go." : "Hold the keys, talk, let go.") : DetailText;
    public static KeyVerdict Warn(string t, string d) => new(Kind.Warn, t, d);
    public static KeyVerdict Taken(string t, string d) => new(Kind.Taken, t, d);
}

/// The Mac's rules for choosing a talk key, with Windows' own shortcuts in place of macOS's.
internal static class KeyCheck
{
    [Flags]
    public enum Mods { None = 0, Ctrl = 1, Shift = 2, Alt = 4, Win = 8 }

    public static Mods Of(IEnumerable<ushort> codes)
    {
        var m = Mods.None;
        foreach (var c in codes)
        {
            switch (c)
            {
                case KeyNames.LCtrl: case KeyNames.RCtrl: m |= Mods.Ctrl; break;
                case KeyNames.LShift: case KeyNames.RShift: m |= Mods.Shift; break;
                case KeyNames.LAlt: case KeyNames.RAlt: m |= Mods.Alt; break;
                case KeyNames.LWin: case KeyNames.RWin: m |= Mods.Win; break;
            }
        }
        return m;
    }

    public static KeyVerdict Verdict(TalkCombo k)
    {
        string name = k.Spoken;
        var mods = k.Mods;
        if (k.Count > 3)
            return KeyVerdict.Taken($"That's {k.Count} keys.", "Use up to three, like Ctrl + Alt + Space.");
        if (mods.Contains(KeyNames.Caps) || k.Key == KeyNames.Caps)
            return KeyVerdict.Taken("Caps Lock can't be a talk key.", "It switches capital letters on and off, so it would change your typing.");
        foreach (var pair in new[] { (KeyNames.LCtrl, KeyNames.RCtrl), (KeyNames.LShift, KeyNames.RShift), (KeyNames.LAlt, KeyNames.RAlt), (KeyNames.LWin, KeyNames.RWin) })
            if (mods.Contains(pair.Item1) && mods.Contains(pair.Item2))
                return KeyVerdict.Taken("Pick one side.", $"Use the left or the right {KeyNames.Name(pair.Item1)} key, not both.");
        var m = Of(mods);

        if (k.Key is not ushort main)
        {
            // Modifier keys only.
            if (mods.Count == 1)
            {
                switch (mods[0])
                {
                    case KeyNames.LShift: case KeyNames.RShift:
                        return KeyVerdict.Taken("Shift is used all the time.", "It's held for every capital letter, so the mic would start while you type.");
                    case KeyNames.LCtrl:
                        return KeyVerdict.Taken("Left Ctrl is used all the time.", "It starts almost every shortcut, like Ctrl + C, so the mic would keep starting. Right Ctrl works.");
                    case KeyNames.LWin:
                        return KeyVerdict.Taken("The Windows key opens Start.", "It also starts Windows' own shortcuts, like Windows + E. Right Alt or Right Ctrl work.");
                    case KeyNames.LAlt:
                        return KeyVerdict.Warn("Left Alt is used a lot.", "Alt + Tab switches apps, and many apps use Alt for their menus. Right Alt works.");
                }
            }
            if (m == (Mods.Ctrl | Mods.Alt))
                return KeyVerdict.Warn("Ctrl + Alt types characters on many keyboards.", "On keyboards with AltGr, Ctrl + Alt is the same as AltGr, which types letters like é and €.");
            return KeyVerdict.FreeVerdict;
        }

        bool printable = KeyNames.IsPrintable(main), editing = KeyNames.IsEditing(main), fKey = KeyNames.IsFunctionKey(main);

        if (m == Mods.None)
        {
            if (main == KeyNames.Esc) return KeyVerdict.Taken("Esc cancels things in every app.", "Add Ctrl or Alt, like Ctrl + Esc.");
            if (printable) return KeyVerdict.Taken($"{name} would type.", $"On its own it types a character. Add Ctrl or Alt, like Ctrl + {name}.");
            if (editing) return KeyVerdict.Taken($"{name} is used for editing.", $"Add Ctrl or Alt, like Ctrl + {name}.");
        }
        if (!fKey && (m & ~Mods.Shift) == Mods.None)
        {
            if (printable) return KeyVerdict.Taken($"{name} types a character.", "Shift changes what a key types. Add Ctrl or Alt instead.");
            if (editing) return KeyVerdict.Taken($"{name} moves or selects text.", "Every app uses it while you type. Add Ctrl or Alt instead.");
        }
        if ((m & Mods.Ctrl) != 0 && (m & Mods.Alt) != 0 && (m & Mods.Win) == 0 && printable && main != KeyNames.Space)
            return KeyVerdict.Taken($"{name} types a character on many keyboards.", "Ctrl + Alt works like AltGr on European keyboards, which types letters like é and €. Pick another.");
        if (Reserved.TryGetValue((m, main), out var what))
            return KeyVerdict.Taken($"{name} is a shortcut every PC uses.", $"It {what}. Pick another.");
        if ((m & Mods.Win) != 0)
            return KeyVerdict.Taken($"Windows uses {name}.", "Most Windows key shortcuts belong to Windows itself. Pick a combination with Ctrl or Alt instead.");
        if (m == Mods.None && fKey && FKeys.TryGetValue(main, out var fUse))
            return KeyVerdict.Warn($"{name} {fUse}.", "It works, but that app would react too. Many laptops also use F-keys for brightness and sound unless fn is held.");
        if (OtherAppUses(m, main))
            return KeyVerdict.Warn($"Another app already uses {name}.", "If you use both, they'd fight over it. Pick another key, or use it anyway if you've turned it off in that app.");
        return KeyVerdict.FreeVerdict;
    }

    /// The keys on the drawing that are taken with these modifiers held: the red dots.
    public static HashSet<ushort> TakenKeys(IEnumerable<ushort> modifiers)
    {
        var mods = modifiers.ToList();
        var output = new HashSet<ushort>();
        foreach (var code in KeyNames.DrawnNormalKeys)
            if (!Verdict(new TalkCombo(mods, code)).IsFree) output.Add(code);
        return output;
    }

    private static readonly Dictionary<ushort, string> FKeys = new()
    {
        [0x70] = "opens help in many apps", [0x71] = "renames files", [0x72] = "searches in many apps", [0x74] = "reloads pages",
        [0x75] = "moves to the address bar", [0x79] = "opens the app's menus", [0x7A] = "goes full screen", [0x7B] = "opens developer tools in browsers",
    };

    private static readonly Dictionary<(Mods, ushort), string> Reserved = BuildReserved();

    private static Dictionary<(Mods, ushort), string> BuildReserved()
    {
        var r = new Dictionary<(Mods, ushort), string>();
        void ctrl(char c, string w) => r[(Mods.Ctrl, (ushort)c)] = w;
        ctrl('C', "copies"); ctrl('V', "pastes"); ctrl('X', "cuts"); ctrl('Z', "undoes"); ctrl('Y', "redoes"); ctrl('A', "selects everything");
        ctrl('S', "saves"); ctrl('P', "prints"); ctrl('F', "finds"); ctrl('N', "opens a new window"); ctrl('T', "opens a new tab"); ctrl('W', "closes the tab");
        ctrl('O', "opens a file"); ctrl('R', "reloads"); ctrl('B', "makes text bold"); ctrl('I', "makes text italic"); ctrl('U', "underlines text");
        ctrl('K', "adds a link"); ctrl('L', "moves to the address bar"); ctrl('H', "opens history in browsers"); ctrl('D', "adds a bookmark");
        ctrl('E', "searches in many apps"); ctrl('G', "finds the next match"); ctrl('J', "opens downloads in browsers");
        r[(Mods.Ctrl, KeyNames.Tab)] = "switches tabs";
        r[(Mods.Ctrl, KeyNames.Esc)] = "opens Start";
        r[(Mods.Ctrl, KeyNames.Back)] = "deletes the word before the cursor";
        r[(Mods.Ctrl, KeyNames.Delete)] = "deletes the word after the cursor";
        r[(Mods.Ctrl, KeyNames.Left)] = "jumps a word left";
        r[(Mods.Ctrl, KeyNames.Right)] = "jumps a word right";
        r[(Mods.Ctrl, KeyNames.Up)] = "jumps a paragraph up";
        r[(Mods.Ctrl, KeyNames.Down)] = "jumps a paragraph down";
        r[(Mods.Ctrl, KeyNames.Enter)] = "sends messages in many apps";
        r[(Mods.Ctrl, 0xBB)] = "zooms in";
        r[(Mods.Ctrl, 0xBD)] = "zooms out";
        r[(Mods.Ctrl, 0x30)] = "resets the zoom";
        r[(Mods.Ctrl | Mods.Shift, KeyNames.Esc)] = "opens Task Manager";
        r[(Mods.Ctrl | Mods.Shift, (ushort)'T')] = "reopens a closed tab";
        r[(Mods.Ctrl | Mods.Shift, (ushort)'N')] = "opens a private window or a new folder";
        r[(Mods.Ctrl | Mods.Shift, (ushort)'Z')] = "redoes";
        r[(Mods.Ctrl | Mods.Shift, (ushort)'V')] = "pastes without formatting";
        r[(Mods.Ctrl | Mods.Shift, KeyNames.Tab)] = "switches tabs backwards";
        r[(Mods.Alt, KeyNames.Tab)] = "switches apps";
        r[(Mods.Alt, 0x73)] = "closes the app";
        r[(Mods.Alt, KeyNames.Esc)] = "switches windows";
        r[(Mods.Alt, KeyNames.Space)] = "opens the window menu";
        r[(Mods.Alt, KeyNames.Left)] = "goes back";
        r[(Mods.Alt, KeyNames.Right)] = "goes forward";
        r[(Mods.Alt, KeyNames.Enter)] = "opens properties";
        r[(Mods.Ctrl | Mods.Alt, KeyNames.Delete)] = "opens the security screen";
        r[(Mods.Ctrl | Mods.Alt, KeyNames.Tab)] = "switches apps";
        return r;
    }

    /// Tries to claim the combination for a moment. If Windows refuses, another app (or Windows itself) already holds it.
    /// Apps that read the keyboard in other ways can't be seen.
    private static bool OtherAppUses(Mods m, ushort code)
    {
        uint flags = Native.MOD_NOREPEAT;
        if ((m & Mods.Alt) != 0) flags |= Native.MOD_ALT;
        if ((m & Mods.Ctrl) != 0) flags |= Native.MOD_CONTROL;
        if ((m & Mods.Shift) != 0) flags |= Native.MOD_SHIFT;
        if ((m & Mods.Win) != 0) flags |= Native.MOD_WIN;
        const int id = 0x5341;
        if (Native.RegisterHotKey(IntPtr.Zero, id, flags, code)) { Native.UnregisterHotKey(IntPtr.Zero, id); return false; }
        return System.Runtime.InteropServices.Marshal.GetLastWin32Error() == 1409; // ERROR_HOTKEY_ALREADY_REGISTERED
    }
}
