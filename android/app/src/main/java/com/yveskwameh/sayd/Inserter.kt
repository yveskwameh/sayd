package com.yveskwameh.sayd

import android.accessibilityservice.AccessibilityService
import android.content.ClipData
import android.content.ClipboardManager
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Puts dictated text into the field you're typing in, trying four ways in order and logging which one worked:
 * 1 type at the cursor like a keyboard (Android 13+), 2 merge it into the field's text at the cursor,
 * 3 paste it, 4 leave it on the clipboard for you to paste. The caller has already saved it to History.
 */
class Inserter(private val service: AccessibilityService) {

    enum class How(val label: String) { TYPED("typed at cursor"), MERGED("merged into field"), PASTED("pasted"), CLIPBOARD("copied, paste it") }

    /** Takes the dictation back out of the field (the strip's Undo). Null when it can't be undone safely. */
    var undo: (() -> Boolean)? = null
        private set

    /** Puts the field's text back exactly as it was. */
    private fun restoreTo(original: String): () -> Boolean = {
        val f = focusedField()
        if (f == null || f.actionList.none { it.id == AccessibilityNodeInfo.ACTION_SET_TEXT }) false
        else f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,
            Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, original) })
    }

    fun insert(raw: String): How {
        val field = focusedField()
        field?.let { SaydLog.add("insert: field ${describe(it)}") }
        if (field != null && field.isPassword) {
            SaydLog.add("insert: password field, leaving on clipboard")
            copy(raw)
            return How.CLIPBOARD
        }

        if (Build.VERSION.SDK_INT >= 33 && typeAtCursor(raw, field)) return How.TYPED
        if (field != null && mergeIntoField(field, raw)) return How.MERGED
        if (field != null && paste(field, raw)) return How.PASTED

        copy(raw)
        SaydLog.add("insert: every way failed, text left on the clipboard")
        return How.CLIPBOARD
    }

    private fun focusedField(): AccessibilityNodeInfo? = typingField(service)

    // 1. Type at the cursor (Android 13+, needs flagInputMethodEditor in sayd_bubble.xml).
    private fun typeAtCursor(raw: String, field: AccessibilityNodeInfo?): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        val conn = service.inputMethod?.currentInputConnection
        if (conn == null) {
            SaydLog.add("insert 1: no input connection (the field isn't connected to Sayd)")
            return false
        }
        val before = try {
            conn.getSurroundingText(2, 0, 0)?.text?.toString() ?: ""
        } catch (_: Exception) {
            ""
        }
        val text = Instant.fit(raw, before)
        val lengthBefore = field?.let { visibleText(it).length } ?: -1
        conn.commitText(text, 1, null)
        Thread.sleep(150)
        val check = focusedField()
        val ok = check == null || lengthBefore < 0 || visibleText(check).length >= lengthBefore + text.length
        SaydLog.add("insert 1: typed at cursor, check ${if (ok) "passed" else "failed"}")
        if (ok) undo = {
            val c = service.inputMethod?.currentInputConnection
            val right = try { c?.getSurroundingText(text.length, 0, 0)?.text?.toString() } catch (_: Exception) { null }
            if (c != null && right == text) { c.deleteSurroundingText(text.length, 0); true } else false
        }
        return ok
    }

    // 2. Merge into the field's text at the selection, then put the cursor after it.
    private fun mergeIntoField(field: AccessibilityNodeInfo, raw: String): Boolean {
        if (field.actionList.none { it.id == AccessibilityNodeInfo.ACTION_SET_TEXT }) {
            SaydLog.add("insert 2: field doesn't accept set text")
            return false
        }
        // No cursor reported (-1): the app may be showing its placeholder as text (WhatsApp shows "Message"), and
        // setting the text could also wipe what's really there. Paste instead, which goes in at the real cursor.
        if (field.textSelectionStart < 0 || field.textSelectionEnd < 0) {
            SaydLog.add("insert 2: no cursor position reported, skipping to paste")
            return false
        }
        val current = visibleText(field)
        var start = field.textSelectionStart
        var end = field.textSelectionEnd
        if (start < 0 || start > current.length) start = current.length
        if (end < start || end > current.length) end = start
        val text = Instant.fit(raw, current.substring(0, start))
        val merged = current.substring(0, start) + text + current.substring(end)

        val args = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, merged) }
        if (!field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) {
            SaydLog.add("insert 2: set text refused")
            return false
        }
        val cursor = start + text.length
        val sel = Bundle().apply {
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, cursor)
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, cursor)
        }
        field.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, sel)
        Thread.sleep(120)
        field.refresh()
        val ok = visibleText(field).contains(text.trim())
        SaydLog.add("insert 2: merged into field, check ${if (ok) "passed" else "failed"}")
        if (ok) undo = restoreTo(current)
        return ok
    }

    // 3. Paste.
    private fun paste(field: AccessibilityNodeInfo, raw: String): Boolean {
        val before = field.text?.toString() ?: ""
        // Without a known cursor, the text before it can't be trusted (it may be the placeholder), so treat it as a fresh start.
        val cursorKnown = field.textSelectionStart >= 0
        val text = Instant.fit(raw, if (cursorKnown) visibleText(field).take(field.textSelectionStart) else "")
        val clip = service.getSystemService(ClipboardManager::class.java)
        val previous = try {
            clip.primaryClip
        } catch (_: Exception) {
            null
        }
        copy(text, passingThrough = true)
        val done = field.performAction(AccessibilityNodeInfo.ACTION_PASTE)
        Thread.sleep(150)
        field.refresh()
        val after = field.text?.toString() ?: ""
        val ok = done && after != before && after.contains(text.trim())
        SaydLog.add("insert 3: paste ${if (ok) "worked" else "failed"}")
        // Undo only when the field's real text was known, so it can never wipe anything (WhatsApp hides its cursor).
        if (ok && cursorKnown) undo = restoreTo(before)
        // Put back whatever the person had copied, so Sayd doesn't eat their clipboard. When nothing was copied before,
        // empty it, so the dictation isn't left there to paste again (18 Nov 2026, Yves). The keyboard's own clipboard
        // history (Samsung Keyboard keeps every copy) can't be cleared by another app: only typing at the cursor
        // (Android 13 and up) or merging into the field avoids the clipboard altogether.
        if (ok) {
            try {
                if (previous != null) clip.setPrimaryClip(previous)
                else if (Build.VERSION.SDK_INT >= 28) clip.clearPrimaryClip()
            } catch (_: Exception) {
            }
            SaydLog.add("insert 3: clipboard ${if (previous != null) "put back" else "emptied"}")
        }
        return ok
    }

    /**
     * passingThrough: the text is only on the clipboard for the moment it takes to paste it, so it's marked sensitive.
     * Keyboards that honour the flag (Android 13 and up, Gboard) hide its preview and may leave it out of their history.
     * Text left on the clipboard for the person to paste stays plain, so they can see it.
     */
    private fun copy(text: String, passingThrough: Boolean = false) {
        val clip = service.getSystemService(ClipboardManager::class.java)
        val data = ClipData.newPlainText("Sayd", text)
        if (passingThrough) data.description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
        clip.setPrimaryClip(data)
    }

    /**
     * The field's own text, not its grey placeholder. Some apps (Samsung Messages, WhatsApp on some phones) report
     * the placeholder ("Message") as the field's text without saying it's a hint, so text that matches the hint
     * or the field's description counts as empty.
     */
    private fun visibleText(field: AccessibilityNodeInfo): String {
        if (field.isShowingHintText) return ""
        val text = field.text?.toString() ?: return ""
        val hint = field.hintText?.toString()
        val label = field.contentDescription?.toString()
        if ((hint != null && text == hint) || (label != null && text == label)) return ""
        return text
    }

    private fun describe(field: AccessibilityNodeInfo): String =
        "text ${field.text?.length ?: 0} chars, hint=${field.hintText != null}, showingHint=${field.isShowingHintText}, " +
            "matchesHint=${field.text != null && field.text?.toString() == field.hintText?.toString()}, " +
            "selection ${field.textSelectionStart}-${field.textSelectionEnd}, app ${field.packageName}"
}

/** Fits finished text next to what's already in the field: a space between them when needed. Lists and paragraphs stay. */
object Instant {
    fun fit(text: String, before: String): String {
        val t = text.trim()
        if (t.isEmpty()) return t
        val needsSpace = before.isNotEmpty() && !before.last().isWhitespace()
        return if (needsSpace) " $t" else t
    }
}
