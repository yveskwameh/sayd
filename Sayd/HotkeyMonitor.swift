import AppKit
import Carbon.HIToolbox
import CoreGraphics
import Foundation

/// The key, or keys, you hold to talk: any modifier keys (each side counts on its own)
/// plus at most one other key, such as Space or an F-key. Stored as macOS key codes.
struct TalkKey: Codable, Hashable {
    /// Modifier keys by key code, sorted: 54 Right ⌘, 55 Left ⌘, 56 Left ⇧, 60 Right ⇧,
    /// 58 Left ⌥, 61 Right ⌥, 59 Left ⌃, 62 Right ⌃, 63 fn.
    var modifiers: [Int]
    /// One other key (a letter, Space, an F-key...), or nil when it's modifiers only.
    var key: Int?

    init(modifiers: [Int], key: Int? = nil) {
        self.modifiers = Array(Set(modifiers)).sorted()
        self.key = key
    }

    static let rightOption = TalkKey(modifiers: [61])
    static let fn = TalkKey(modifiers: [63])

    var isEmpty: Bool { modifiers.isEmpty && key == nil }
    var count: Int { modifiers.count + (key == nil ? 0 : 1) }
    var usesFn: Bool { modifiers.contains(63) }
    var allCodes: [Int] { modifiers + (key.map { [$0] } ?? []) }

    // MARK: Saving

    static func load() -> TalkKey {
        let defaults = UserDefaults.standard
        if let data = defaults.data(forKey: "talkKey"),
           let saved = try? JSONDecoder().decode(TalkKey.self, from: data), !saved.isEmpty {
            return saved
        }
        // Before custom keys, the talk key was one modifier key saved as its key code.
        let old = defaults.integer(forKey: "pushKey")
        if KeyNames.modifierCodes.contains(old) { return TalkKey(modifiers: [old]) }
        return .rightOption
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) { UserDefaults.standard.set(data, forKey: "talkKey") }
    }

    // MARK: Names

    /// Modifiers in the order Mac menus print them: fn, Control, Option, Shift, Command.
    private var orderedModifiers: [Int] {
        let order = [63, 59, 62, 58, 61, 56, 60, 55, 54]
        return order.filter { modifiers.contains($0) }
    }

    /// Short label for key caps and titles: "Right ⌥", "⌃ Space", "⌃⌥".
    var short: String {
        if key == nil, modifiers.count == 1, let only = modifiers.first { return KeyNames.shortSided(only) }
        let mods = orderedModifiers.map { KeyNames.glyph($0) }.joined()
        guard let key else { return mods }
        return mods.isEmpty ? KeyNames.name(key) : "\(mods) \(KeyNames.name(key))"
    }

    /// In words: "Right Option", "Control + Space".
    var spoken: String {
        if key == nil, modifiers.count == 1, let only = modifiers.first { return KeyNames.sidedName(only) }
        // In a combination, only right-hand keys say their side.
        var parts = orderedModifiers.map { KeyNames.isRight($0) ? KeyNames.sidedName($0) : KeyNames.name($0) }
        if let key { parts.append(KeyNames.name(key)) }
        return parts.joined(separator: " + ")
    }

    /// Where to find it, for people who don't know the symbols.
    var whereIs: String {
        if key == nil, modifiers.count == 1, let only = modifiers.first {
            switch only {
            case 61: return "The second key to the right of the space bar. Hold it, talk, let go."
            case 54: return "The key right next to the space bar, on the right. Hold it, talk, let go."
            case 58: return "The second key to the left of the space bar. Hold it, talk, let go."
            case 59: return "The second key from the bottom left corner. Hold it, talk, let go."
            case 62: return "Only on external keyboards, to the right of the space bar. Hold it, talk, let go."
            case 63: return "The bottom left corner key. Hold it, talk, let go."
            default: break
            }
        }
        return "Hold \(count == 2 ? "both keys" : "all \(count) keys"), talk, let go."
    }
}

/// Watches the keyboard for the talk key and Sayd's shortcuts.
///
/// Rules, so a normal shortcut never starts dictation by accident:
/// - The talk key only counts when exactly its keys are held, nothing more.
/// - It only counts if held for at least `minimumHold` seconds.
/// - Pressing any other key while holding cancels it (so Option + C etc. still work).
/// - Two quick taps start hands-free mode.
/// - A talk key with a normal key in it (Control + Space) keeps that key from the app underneath.
/// Sayd's own shortcuts (⌃⌥V, ⌃⌥1 to 4) are kept from the app underneath. Everything else passes through.
///
/// The listener runs on its own thread and only decides "Sayd's key or not"; the work (opening the mic, the pill,
/// pasting) is handed to the main thread afterwards. So typing in any app never waits for Sayd, even while Sayd's
/// window is busy, and a quick tap can't make the keyboard stutter.
final class HotkeyMonitor {
    /// The value is when the key went down, in seconds, from the keyboard event itself.
    var onPress: (@MainActor (TimeInterval) -> Void)?
    /// `valid`: a real hold, so transcribe and paste. `isTap`: a clean quick tap, maybe the first half of a double tap.
    /// `time`: when the key came up, from the keyboard event itself.
    var onRelease: (@MainActor (_ valid: Bool, _ isTap: Bool, _ time: TimeInterval) -> Void)?
    /// ⌃⌥V
    var onPasteLast: (@MainActor () -> Void)?
    /// ⌃⌥1 to ⌃⌥4, as 0 to 3.
    var onSwitchStyle: (@MainActor (Int) -> Void)?
    /// Esc. Return true to keep the key from the app underneath.
    var onEscape: (@MainActor () -> Bool)?
    /// While set, Sayd is recording a new talk key: every key event goes here (kind, key code,
    /// modifier keys held) and nothing reaches other apps or starts dictation.
    var recorder: ((_ kind: KeyEventKind, _ code: Int, _ held: Set<Int>) -> Void)? {
        get { lock.withLock { _recorder } }
        set { lock.withLock { _recorder = newValue } }
    }

    var key: TalkKey {
        get { lock.withLock { _key } }
        set { lock.withLock { _key = newValue; isDown = false; swallowUp = nil } }
    }
    /// Sayd's ⌃⌥ shortcut keys that macOS already delivers as system hot keys (SaydShortcuts). The listener leaves
    /// them alone, so a shortcut never fires twice.
    var keysHandledElsewhere: Set<Int> {
        get { lock.withLock { _keysHandledElsewhere } }
        set { lock.withLock { _keysHandledElsewhere = newValue } }
    }
    /// True while Esc should go to Sayd (hands-free is listening), so Esc never reaches the app underneath then.
    var claimsEscape: Bool {
        get { lock.withLock { _claimsEscape } }
        set { lock.withLock { _claimsEscape = newValue } }
    }
    var minimumHold: TimeInterval = 0.25
    /// Presses shorter than this count as taps for double tap.
    var tapLength: TimeInterval = 0.35

    // Shared between the listener's thread and the main thread, always behind the lock.
    private let lock = NSLock()
    private var _key: TalkKey = .rightOption
    private var _recorder: ((_ kind: KeyEventKind, _ code: Int, _ held: Set<Int>) -> Void)?
    private var _claimsEscape = false
    private var _keysHandledElsewhere: Set<Int> = []

    private var tap: CFMachPort?
    private var runLoopSource: CFRunLoopSource?
    private var listenerLoop: CFRunLoop?
    private var isDown = false
    private var cancelled = false
    private var fnDown = false
    /// A key whose press Sayd kept from the app underneath, so its release is kept too.
    private var swallowUp: Int?
    /// Times come from the keyboard events, not from when Sayd got round to reading them,
    /// so a busy moment can never turn a quick tap into a hold.
    private var pressedAt: TimeInterval = 0

    /// Returns false if macOS refused the tap (usually Accessibility isn't granted yet).
    func start() -> Bool {
        guard tap == nil else { return true }

        let mask = (1 << CGEventType.flagsChanged.rawValue) | (1 << CGEventType.keyDown.rawValue) | (1 << CGEventType.keyUp.rawValue)
        let refcon = Unmanaged.passUnretained(self).toOpaque()

        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: CGEventMask(mask),
            callback: { _, type, event, refcon in
                if let refcon {
                    let monitor = Unmanaged<HotkeyMonitor>.fromOpaque(refcon).takeUnretainedValue()
                    if monitor.handle(type: type, event: event) { return nil }
                }
                return Unmanaged.passUnretained(event)
            },
            userInfo: refcon
        ) else {
            debugLog("Sayd: macOS refused the keyboard listener (Accessibility not granted, or the permission is stale)")
            return false
        }

        self.tap = tap
        guard let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0) else { return false }
        runLoopSource = source
        // The listener's own thread, at the highest priority, so key events are answered at once.
        let ready = DispatchSemaphore(value: 0)
        var loop: CFRunLoop?
        let thread = Thread {
            let current: CFRunLoop = CFRunLoopGetCurrent()
            loop = current
            CFRunLoopAddSource(current, source, .commonModes)
            ready.signal()
            CFRunLoopRun()
        }
        thread.name = "Sayd keyboard"
        thread.qualityOfService = .userInteractive
        thread.start()
        ready.wait()
        listenerLoop = loop
        CGEvent.tapEnable(tap: tap, enable: true)
        debugLog("Sayd: listening for \(key.spoken)")
        return true
    }

    /// True when the listener exists and macOS hasn't switched it off.
    var isHealthy: Bool {
        guard let tap else { return false }
        return CGEvent.tapIsEnabled(tap: tap)
    }

    /// Switches the listener back on if macOS turned it off.
    func reviveIfNeeded() {
        guard let tap, !CGEvent.tapIsEnabled(tap: tap) else { return }
        debugLog("Sayd: keyboard listener was off, switching it back on")
        CGEvent.tapEnable(tap: tap, enable: true)
    }

    /// Removes the listener so it can be created again from scratch.
    func stop() {
        if let tap { CGEvent.tapEnable(tap: tap, enable: false) }
        if let runLoopSource, let listenerLoop { CFRunLoopRemoveSource(listenerLoop, runLoopSource, .commonModes) }
        if let listenerLoop { CFRunLoopStop(listenerLoop) }
        if let tap { CFMachPortInvalidate(tap) }
        tap = nil
        runLoopSource = nil
        listenerLoop = nil
        lock.withLock { isDown = false }
    }

    /// Returns true when the event is Sayd's and should not reach the app underneath.
    private func handle(type: CGEventType, event: CGEvent) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        // macOS switches a tap off if it's ever slow; switch it straight back on.
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return false
        }

        let code = Int(event.getIntegerValueField(.keyboardEventKeycode))
        let flags = event.flags
        let time = TimeInterval(event.timestamp) / 1_000_000_000
        // fn's flag also comes on with arrow and F-keys, so fn is tracked from its own key events.
        if type == .flagsChanged && code == 63 { fnDown = flags.contains(.maskSecondaryFn) }
        let held = KeyNames.heldModifiers(rawFlags: UInt64(flags.rawValue), fnDown: fnDown)
        let repeating = event.getIntegerValueField(.keyboardEventAutorepeat) != 0

        if let recorder = _recorder {
            let kind: KeyEventKind = type == .keyDown ? (repeating ? .repeatDown : .down) : (type == .keyUp ? .up : .flags)
            onMain { recorder(kind, code, held) }
            return true
        }

        let key = _key
        let mods = Set(key.modifiers)

        if type == .keyUp {
            if swallowUp == code { swallowUp = nil; return true }
            if isDown, let main = key.key, code == main {
                release(at: time)
                return true
            }
            return false
        }

        if type == .keyDown {
            if let main = key.key, code == main {
                if isDown { return true } // key repeat while holding
                if held == mods && !repeating {
                    press(at: time)
                    swallowUp = nil
                    return true
                }
            }
            if isDown {
                cancelled = true
                return false
            }
            if code == 53 {
                guard _claimsEscape, let onEscape else { return false }
                onMain { _ = onEscape() }
                return true
            }
            let shortcut = flags.contains(.maskControl) && flags.contains(.maskAlternate)
                && !flags.contains(.maskCommand) && !flags.contains(.maskShift)
            guard shortcut, !repeating, !_keysHandledElsewhere.contains(code) else { return false }
            switch code {
            case 9:
                if let onPasteLast { onMain { onPasteLast() } }
                return true
            case 18, 19, 20, 21:
                let index = code - 18
                if let onSwitchStyle { onMain { onSwitchStyle(index) } }
                return true
            default:
                return false
            }
        }

        guard type == .flagsChanged else { return false }

        if let main = key.key {
            // A combination with a normal key: letting go of one of its modifiers ends it.
            if isDown && !held.isSuperset(of: mods) {
                swallowUp = main
                release(at: time)
            } else if isDown && held != mods {
                cancelled = true
            }
            return false
        }

        // Modifiers only.
        if !isDown && held == mods {
            press(at: time)
        } else if isDown {
            if held.isSuperset(of: mods) {
                // Another modifier joined during the hold: it's a shortcut, not dictation.
                if held != mods { cancelled = true }
            } else {
                release(at: time)
            }
        }
        return false
    }

    private func press(at time: TimeInterval) {
        isDown = true
        cancelled = false
        pressedAt = time
        if let onPress { onMain { onPress(time) } }
    }

    private func release(at time: TimeInterval) {
        isDown = false
        let held = time - pressedAt
        let isTap = held < tapLength && !cancelled
        let valid = held >= minimumHold && !cancelled
        if let onRelease { onMain { onRelease(valid, isTap, time) } }
    }

    /// Hands the work to the main thread without making the keyboard wait for it. Events keep their order.
    private func onMain(_ work: @escaping @MainActor () -> Void) {
        DispatchQueue.main.async { MainActor.assumeIsolated { work() } }
    }
}

enum KeyEventKind { case down, repeatDown, up, flags }


/// Sayd's own shortcuts, ⌃⌥V (paste the last dictation again) and ⌃⌥1 to 4 (writing style), registered with macOS
/// as system hot keys. These work even while a password field or an app's secure keyboard entry hides ordinary key
/// presses from Sayd's keyboard listener (only modifier keys get through then, which is why the talk key still worked).
/// A shortcut another app already owns stays with the keyboard listener instead.
@MainActor
final class SaydShortcuts {
    static let shared = SaydShortcuts()

    var onPasteLast: (() -> Void)?
    var onSwitchStyle: ((Int) -> Void)?
    /// Key codes macOS accepted, for HotkeyMonitor.keysHandledElsewhere.
    private(set) var keyCodes: Set<Int> = []

    private var handler: EventHandlerRef?
    private var refs: [EventHotKeyRef] = []
    /// id 1 is V, ids 2 to 5 are the number keys 1 to 4.
    private let keys: [(id: UInt32, code: Int)] = [(1, kVK_ANSI_V), (2, kVK_ANSI_1), (3, kVK_ANSI_2), (4, kVK_ANSI_3), (5, kVK_ANSI_4)]

    func start() {
        guard handler == nil else { return }
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let installed = InstallEventHandler(GetApplicationEventTarget(), { _, event, _ in
            var hotKey = EventHotKeyID()
            let status = GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                                           nil, MemoryLayout<EventHotKeyID>.size, nil, &hotKey)
            guard status == noErr, hotKey.signature == OSType(0x5341_5944) else { return OSStatus(eventNotHandledErr) }
            let id = hotKey.id
            DispatchQueue.main.async { MainActor.assumeIsolated { SaydShortcuts.shared.fire(id) } }
            return noErr
        }, 1, &spec, nil, &handler)
        guard installed == noErr else {
            debugLog("Sayd: couldn't listen for the ⌃⌥ shortcuts, status", installed)
            return
        }
        let mods = UInt32(controlKey | optionKey)
        for key in keys {
            var ref: EventHotKeyRef?
            let id = EventHotKeyID(signature: OSType(0x5341_5944), id: key.id) // "SAYD"
            let status = RegisterEventHotKey(UInt32(key.code), mods, id, GetApplicationEventTarget(), 0, &ref)
            if status == noErr, let ref {
                refs.append(ref)
                keyCodes.insert(key.code)
            } else {
                debugLog("Sayd: ⌃⌥ shortcut \(key.id) is taken by another app, status", status)
            }
        }
    }

    private func fire(_ id: UInt32) {
        if id == 1 { onPasteLast?() }
        else if (2...5).contains(id) { onSwitchStyle?(Int(id) - 2) }
    }
}
