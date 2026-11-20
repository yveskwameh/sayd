# Sayd for iPhone: build log

Newest first. Same style as the Android build log.

## 21 Nov 2026: motion like Android (1906779)
- History grows out of Home's history card (or the dock's History button) through a GrowShape mask and shrinks back into it, with Home kept underneath. Settings rises from below, Home settles back, detail pages slide in from the right, Talk floods out of the mic and shrinks back into it.
- Fixed: History didn't cover the strip under the dock, and Talk's Listening label sat under the status bar (the screen ignores the safe area, so it now reads the window's insets).
- project.yml takes Xcode's recommended settings (ENABLE_USER_SCRIPT_SANDBOXING, STRING_CATALOG_GENERATE_SYMBOLS). Needs `xcodegen generate` to apply. Xcode's build reports show no other issues.
- Checked in the Simulator (iPhone 17 Pro, light): mid-animation frames of the grow and shrink, Settings, Progress and Talk.

## 20 Nov 2026: Android screens ported to SwiftUI (a566fe6)
- Every Android screen ported (Theme, Components, shell, SignIn, Setup, Home, History, Talk, Settings and its pages), with the shared code (WritingMode and TextCleaner from the Mac, Api, Account, Store, Dictation, Writer, Stats, Recorder from Android), the drawables as SVGs in Assets.xcassets and Geist in Sayd/Fonts.
- iPhone-only parts in Android's style: keyboard and Full Access setup cards, Sessions page and tile. Sign in with Apple built, off until the server route exists.
- Not compiled yet. Next: Yves's Simulator build.

## 20 Nov 2026: copy Android's screens
- Yves: the iPhone app uses the Android app's UI, no redesign. Round 2 options dropped. Every screen Android has is ported from android/app/src/main/java/com/yveskwameh/sayd/ui to SwiftUI. Keyboard H, session start A and Live Activity B stay as the iPhone-only parts.

## 20 Nov 2026: round 2 options
- Research round 3 (ios/docs/design/sayd-ios-research-round-3.jpg). Options on the canvas: Setup A one step per screen, Setup B one checklist; Home and History A numbers and today, B your words first; Paywall A one offer, B plans and what happens, C Free against Pro. No money-back promise on the iPhone paywall, because Apple handles App Store refunds.

## 20 Nov 2026: round 1 done
- Yves picked session start screen A and Live Activity B (word blocks while talking). B gets a waiting state between dictations (session on, time left, End session) so a session is always visible. Next: round 2 (setup and permissions, Home and History, paywall).

## 20 Nov 2026: keyboard H approved
- Yves approved voice keyboard H (live words): slim talk pill showing the words as they're said, "Style · Polish" picker above, punctuation row, ABC, space, delete, return. Live words need on-device speech in the app during each dictation, streamed to the keyboard through the App Group; Whisper writes the final text. Still to pick: session start screen and Live Activity.

## 20 Nov 2026: more voice keyboards, D to H
- Yves likes C (too tall for its content) and A (the style doesn't look tappable) and asked for more options without changing A, B or C. Research round 2 from Dribbble (ios/docs/design/sayd-ios-keyboard-research-2.jpg, R1 to R9). Pinterest didn't load in Chrome this time. New boards under the session row: D C made slim (one-line talk bar, styles as a sliding switch with icons, R2 R8), E A with a clear style picker ("Style · Polish" with a down arrow and an open menu state, R8 R5), F the style ring (mic in the middle, a style on each side, R7 R6), G a talk key for each style (R5 R4), H live words in a slim pill (R3 R9 R1; live words need on-device speech while recording). Checked light, dark, SE and Pro Max.

## 20 Nov 2026: sessions, like Wispr
- Yves doesn't want a trip to Sayd and back for every dictation. He picked sessions: start once in Sayd, then dictate from the Sayd Keyboard in any app with no switching. Between dictations the mic stays open but the audio is thrown away on the phone. Privacy rule reworded: only what's said after tapping the mic is used, a session is always visible, one tap ends it. The in-keyboard web page recording is tested on the borrowed iPhone. Session designs come back into round 1.

## 20 Nov 2026: two rules from Yves
- Never cost people their autocorrect or predictive text. Third-party keyboards get none of Apple's autocorrect, spell check or predictions, so the Sayd Keyboard is a voice keyboard: people type on their own keyboard, switch to Sayd to talk, and Sayd hands them back after the words go in. A few keys only (space, delete, return, numbers, punctuation) for fixes and guideline 4.4.1. Keyboard A and C dropped.
- Listen only while dictating. No idle session keeping the mic open. iOS starts the mic only in the foreground, so each keyboard dictation opens Sayd, the mic runs for that dictation and stops on Done or Cancel. Session A, B and C dropped. The Live Activity shows only during a recording.

## 20 Nov 2026: design options, round 1 (keyboard, session moment, Live Activity)
- Design canvas "Sayd for iPhone: design options": https://claude.ai/artifact/XWjUU5jKPyNphGmUYy3mtu. Every artboard has Tweaks for dark and for iPhone SE or iPhone 17 Pro Max. Checked in light, dark and both sizes.
- Superseded by the two rules above. Kept for the record.
- Keyboard A, Sayd row (K1, K2): mic and the four style chips in a row above normal keys. Listening turns the row Evergreen with word blocks, the timer, cancel and done, keys dimmed. Added shows the style, word count and Undo.
- Keyboard B, the card takes the keys (K3, K4): a small style pill and a mic at the end of the top row. Listening swaps the keys for a card with word blocks, the style chips, cancel and done. Added offers Try another style, Undo and Back to keys.
- Keyboard C, mic key in the space row (K2): no tool row, a green mic key beside the space bar showing the style. Listening turns the space row into the bar, other keys stay live for fixes. Added shows Undo and the other styles in a slim row.
- Session A, one sentence (S1): "Sayd is listening. Swipe back and keep talking." with the length chips (5 min, 15 min, 1 hour, Until I stop) and a swipe hint on the bottom bar.
- Session B, the green moment (S2, S3): Evergreen screen, flat rings around the mic, time left large, Stop, length chips.
- Session C, two steps (P2, S4): two step cards (swipe right on the bar, tap the mic on the keyboard) and how long the mic stays ready.
- Live Activity A, pill and bar (L1, L3, L4) and B, word blocks (L2): Lock Screen card plus the Dynamic Island when waiting, listening, pressed and held, and next to another app.
- Setup, Home and History, and the paywall come in round 2, after these picks.

## 20 Nov 2026: research board
- docs/design/sayd-ios-research-board.png: 22 references from Dribbble and Pinterest in six groups, each with what it teaches Sayd: keyboard (K1 to K4), session and the swipe-back moment (S1 to S4), setup and permissions (P1 to P3), Live Activity and Dynamic Island (L1 to L4), Home and History (H1 to H4), paywall (W1 to W3). Mobbin couldn't be used: the Mobbin connector needs a paid plan and Chrome isn't signed in to mobbin.com.
- Next: design options for the key screens, each naming the references it comes from.

## 20 Nov 2026: first Simulator run
- Yves ran `xcodegen generate` and built the Sayd scheme in Xcode. It ran in the Simulator (17:18). Signing, the App Group and the extension App IDs went through without errors. The keyboard in Settings isn't checked yet.

## 20 Nov 2026: minimum iOS 17 and the project skeleton
- Yves picked iOS 17 as the minimum (iPhone XS, XR, 11 and later). iPhone X isn't supported.
- ios/project.yml for XcodeGen: app Sayd (com.yveskwameh.sayd, mic and speech descriptions, audio background mode, Live Activities, sayd:// links), SaydKeyboard (com.yveskwameh.sayd.keyboard, Full Access requested), SaydWidgets (com.yveskwameh.sayd.widgets, the session Live Activity). App Group group.com.yveskwameh.sayd on all three, team L3QP7R7FMZ.
- Stand-in code only: a centred placeholder screen, a keyboard with just the next keyboard key, a plain Live Activity, SessionActivityAttributes and the App Group name in Shared/. Real screens follow the design pick.
- Not built yet: needs `xcodegen generate` on the Mac, then a build in Xcode. The App Group and the keyboard and widgets App IDs may need registering in the developer portal (Xcode's automatic signing usually does it).

## 20 Nov 2026: the ios branch
- Yves picked repo layout B and made the worktree (`git worktree add ../sayd-ios -b ios main`). This commit adds ios/CLAUDE.md and this log.
- Decided: Pro sold through App Store subscriptions with Apple's purchase sheet at the same prices, a Polar link in the US App Store, Founding and passes on the website. Own keyboard, no KeyboardKit.
- Waiting: minimum iOS (17 or 16).
- Next: Xcode project skeleton, research board.
