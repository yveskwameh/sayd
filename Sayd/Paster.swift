import AppKit
import ApplicationServices
import CoreGraphics

/// Types text into whatever app has the cursor, by pasting it,
/// then puts back whatever was on the clipboard before.
enum Paster {
    static func paste(_ text: String) {
        let pasteboard = NSPasteboard.general

        // Remember the current clipboard so we can restore it.
        let saved: [NSPasteboardItem] = (pasteboard.pasteboardItems ?? []).map { item in
            let copy = NSPasteboardItem()
            for type in item.types {
                if let data = item.data(forType: type) {
                    copy.setData(data, forType: type)
                }
            }
            return copy
        }

        pasteboard.clearContents()
        pasteboard.setString(text, forType: .string)
        let ourChangeCount = pasteboard.changeCount

        sendCommandV()

        // Give the target app time to read the clipboard, then restore it,
        // unless the user copied something new in the meantime.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            guard pasteboard.changeCount == ourChangeCount else { return }
            pasteboard.clearContents()
            if !saved.isEmpty {
                pasteboard.writeObjects(saved)
            }
        }
    }

    /// Adds a space in front when the cursor sits right after a word or full stop,
    /// so a second dictation doesn't run into the first ("this.I went").
    /// Reads the character before the cursor through Accessibility. If the app doesn't
    /// share that, falls back to: same app as the last dictation, within the last 2 minutes.
    static func withLeadingSpace(_ text: String, sameAppRecently: Bool) -> String {
        guard let first = text.first, !first.isWhitespace, !",.!?;:)".contains(first) else { return text }
        if let before = characterBeforeCursor() {
            return before.isWhitespace || "([{\"'“‘/".contains(before) ? text : " " + text
        }
        return sameAppRecently ? " " + text : text
    }

    private static func characterBeforeCursor() -> Character? {
        let system = AXUIElementCreateSystemWide()
        var focused: CFTypeRef?
        guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &focused) == .success,
              let focused, CFGetTypeID(focused) == AXUIElementGetTypeID() else { return nil }
        let element = focused as! AXUIElement

        var rangeValue: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, &rangeValue) == .success,
              let rangeValue, CFGetTypeID(rangeValue) == AXValueGetTypeID() else { return nil }
        var range = CFRange()
        guard AXValueGetValue(rangeValue as! AXValue, .cfRange, &range) else { return nil }
        // At the very start of the field there's nothing before the cursor: no space needed.
        guard range.location > 0 else { return " " }

        var previous = CFRange(location: range.location - 1, length: 1)
        guard let previousValue = AXValueCreate(.cfRange, &previous) else { return nil }
        var result: CFTypeRef?
        guard AXUIElementCopyParameterizedAttributeValue(
            element,
            kAXStringForRangeParameterizedAttribute as CFString,
            previousValue,
            &result
        ) == .success, let string = result as? String else { return nil }
        return string.last
    }

    private static func sendCommandV() {
        sendKey(9, flags: .maskCommand)
    }

    /// Presses ⌘Z in the app you're in, to undo the last paste.
    static func undo() {
        sendKey(6, flags: .maskCommand)
    }

    static func sendKey(_ key: CGKeyCode, flags: CGEventFlags) {
        let source = CGEventSource(stateID: .combinedSessionState)
        let keyDown = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: true)
        keyDown?.flags = flags
        let keyUp = CGEvent(keyboardEventSource: source, virtualKey: key, keyDown: false)
        keyUp?.flags = flags
        keyDown?.post(tap: .cghidEventTap)
        keyUp?.post(tap: .cghidEventTap)
    }
}
