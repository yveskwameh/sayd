import CoreGraphics
import Foundation

/// The key you hold to talk. Raw values are macOS key codes.
enum PushKey: Int, CaseIterable, Identifiable {
    case rightOption = 61
    case leftOption = 58
    case rightCommand = 54
    case rightControl = 62
    case leftControl = 59
    case fn = 63

    var id: Int { rawValue }

    /// Short label for key caps and the Home title.
    var short: String {
        switch self {
        case .rightOption: return "Right ⌥"
        case .leftOption: return "Left ⌥"
        case .rightCommand: return "Right ⌘"
        case .rightControl: return "Right ⌃"
        case .leftControl: return "Left ⌃"
        case .fn: return "fn"
        }
    }

    var title: String {
        switch self {
        case .rightOption: return "Right Option ⌥"
        case .leftOption: return "Left Option ⌥"
        case .rightCommand: return "Right Command ⌘"
        case .rightControl: return "Right Control ⌃"
        case .leftControl: return "Left Control ⌃"
        case .fn: return "fn (Globe)"
        }
    }

    /// The modifier flag that is on while this key is held.
    var flag: CGEventFlags {
        switch self {
        case .rightOption, .leftOption: return .maskAlternate
        case .rightCommand: return .maskCommand
        case .rightControl, .leftControl: return .maskControl
        case .fn: return .maskSecondaryFn
        }
    }
}

/// Watches the keyboard for the talk key and Sayd's shortcuts.
///
/// Rules, so a normal shortcut never starts dictation by accident:
/// - Recording starts when the key goes down, unless ⌃, ⌘ or ⇧ is already held.
/// - It only counts if the key is held for at least `minimumHold` seconds.
/// - Pressing any other key while holding cancels it (so Option+C etc. still work).
/// - Two quick taps start hands-free mode.
/// Sayd's own shortcuts (⌃⌥V, ⌃⌥1 to 4) are kept from the app underneath. Everything else passes through.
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

    var key: PushKey = .rightOption {
        didSet { isDown = false }
    }
    private var keyCode: CGKeyCode { CGKeyCode(key.rawValue) }
    var minimumHold: TimeInterval = 0.25
    /// Presses shorter than this count as taps for double tap.
    var tapLength: TimeInterval = 0.35

    private var tap: CFMachPort?
    private var runLoopSource: CFRunLoopSource?
    private var isDown = false
    private var cancelled = false
    /// Times come from the keyboard events, not from when Sayd got round to reading them,
    /// so a busy moment can never turn a quick tap into a hold.
    private var pressedAt: TimeInterval = 0

    /// Returns false if macOS refused the tap (usually Accessibility isn't granted yet).
    func start() -> Bool {
        guard tap == nil else { return true }

        let mask = (1 << CGEventType.flagsChanged.rawValue) | (1 << CGEventType.keyDown.rawValue)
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
            print("Sayd: macOS refused the keyboard listener (Accessibility not granted, or the permission is stale)")
            return false
        }

        self.tap = tap
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        runLoopSource = source
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        print("Sayd: listening for \(key.title)")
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
        print("Sayd: keyboard listener was off, switching it back on")
        CGEvent.tapEnable(tap: tap, enable: true)
    }

    /// Removes the listener so it can be created again from scratch.
    func stop() {
        if let tap { CGEvent.tapEnable(tap: tap, enable: false) }
        if let runLoopSource { CFRunLoopRemoveSource(CFRunLoopGetMain(), runLoopSource, .commonModes) }
        tap = nil
        runLoopSource = nil
        isDown = false
    }

    /// Returns true when the event is one of Sayd's shortcuts and should not reach the app underneath.
    private func handle(type: CGEventType, event: CGEvent) -> Bool {
        // macOS switches a tap off if it's ever slow; switch it straight back on.
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return false
        }

        let code = CGKeyCode(event.getIntegerValueField(.keyboardEventKeycode))
        let flags = event.flags
        let time = TimeInterval(event.timestamp) / 1_000_000_000

        if type == .keyDown {
            if isDown {
                cancelled = true
                return false
            }
            if code == 53 {
                return MainActor.assumeIsolated { onEscape?() ?? false }
            }
            let shortcut = flags.contains(.maskControl) && flags.contains(.maskAlternate)
                && !flags.contains(.maskCommand) && !flags.contains(.maskShift)
            guard shortcut, event.getIntegerValueField(.keyboardEventAutorepeat) == 0 else { return false }
            switch code {
            case 9:
                MainActor.assumeIsolated { onPasteLast?() }
                return true
            case 18, 19, 20, 21:
                let index = Int(code) - 18
                MainActor.assumeIsolated { onSwitchStyle?(index) }
                return true
            default:
                return false
            }
        }

        guard type == .flagsChanged else { return false }

        guard code == keyCode else {
            // Another modifier (Cmd, Shift, Ctrl...) pressed during the hold: it's a shortcut.
            if isDown { cancelled = true }
            return false
        }

        let keyIsDown = flags.contains(key.flag)
        if keyIsDown && !isDown {
            // ⌃, ⌘ or ⇧ already held: this is a shortcut like ⌃⌥V, not dictation.
            var others: CGEventFlags = [.maskControl, .maskCommand, .maskShift, .maskAlternate]
            others.remove(key.flag)
            if !flags.intersection(others).isEmpty { return false }
            isDown = true
            cancelled = false
            pressedAt = time
            MainActor.assumeIsolated { onPress?(time) }
        } else if !keyIsDown && isDown {
            isDown = false
            let held = time - pressedAt
            let isTap = held < tapLength && !cancelled
            let valid = held >= minimumHold && !cancelled
            MainActor.assumeIsolated { onRelease?(valid, isTap, time) }
        }
        return false
    }
}
