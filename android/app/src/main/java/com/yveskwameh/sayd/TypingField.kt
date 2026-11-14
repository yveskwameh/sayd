package com.yveskwameh.sayd

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo

/**
 * The text box the person is typing in, for the strip and for typing the words in.
 *
 * Android's own answer comes first (the view with input focus). Some apps build their own text boxes and don't
 * report them that way: X's post and reply boxes, Instagram's comment box (Yves, 14 Nov 2026: the tab showed in
 * Instagram's chat and TikTok but not there). So next it looks through the app's windows, bottom sheets included,
 * for a box that is focused, then for an editable box on screen nearest the keyboard.
 */
fun typingField(service: AccessibilityService): AccessibilityNodeInfo? {
    val own = service.packageName
    try {
        service.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.let { if (it.isEditable && it.packageName?.toString() != own) return it }
    } catch (_: Exception) {
    }
    val windows = try { service.windows } catch (_: Exception) { emptyList<AccessibilityWindowInfo>() }
    val keyboardTop = windows.firstOrNull { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD }
        ?.let { w -> Rect().also { w.getBoundsInScreen(it) }.top } ?: Int.MAX_VALUE
    var nearest: AccessibilityNodeInfo? = null
    var nearestBottom = Int.MIN_VALUE
    for (w in windows) {
        if (w.type != AccessibilityWindowInfo.TYPE_APPLICATION) continue
        val root = try { w.root } catch (_: Exception) { null } ?: continue
        if (root.packageName?.toString() == own) continue
        val queue = ArrayDeque<AccessibilityNodeInfo>().apply { add(root) }
        var n = 0
        while (queue.isNotEmpty() && n < 800) {
            val node = queue.removeFirst()
            n++
            try {
                val looksEditable = node.isEditable || node.className?.toString()?.endsWith("EditText") == true
                if (looksEditable && node.isVisibleToUser) {
                    if (node.isFocused) return node
                    // A box just above the keyboard is where people type (a comment or reply bar).
                    val r = Rect().also { node.getBoundsInScreen(it) }
                    if (r.bottom <= keyboardTop + 8 && r.bottom > nearestBottom) { nearest = node; nearestBottom = r.bottom }
                }
                for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
            } catch (_: Exception) {
            }
        }
    }
    return nearest
}
