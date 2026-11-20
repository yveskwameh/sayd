# Sayd for Android: build log

Decisions behind this: claude/sayd-mobile-integration-research.md (bubble first, keyboard second, Android 10 and up).

## 20 Nov 2026: Play's DEX optimisation and edge-to-edge notices (for build 20)
- Play's "For your next release" on 0.1.9: "DEX code optimization is below our threshold, Obfuscation (0%)", fix by Feb 2027 (under 25% can affect visibility and publishing). Cause: no R8 on 0.1.9, and the first R8 setup (63adc8d) still had -dontobfuscate. Fix: proguard-rules.pro now obfuscates libraries and keeps only Sayd's own class names (-keepnames com.yveskwameh.sayd.**), so Sentry stays readable in Sayd's code and Play's vitals use mapping.txt.
- "Edge-to-edge may not display for all users": MainActivity (the only activity) already calls enableEdgeToEdge() and the screens pad for the system bars; targetSdk 36 forces edge-to-edge on Android 15 and later anyway. Play shows this note to every app targeting SDK 35 or later, no change needed. To check on build 20: Home, Settings and the talk screen on an Android 15+ emulator, nothing under the status or gesture bar.

## 20 Nov 2026: Pro through Google Play billing (for build 20)
- Yves picked in-app Pro through Google Play: the Play build can't send people to the website to pay, and Google's billing choice programme covers only the US, UK and EEA.
- Billing.kt (Play Billing Library 8.3.0, Play build only through BuildConfig.PLAY_BILLING): reads the prices in the person's currency, opens Google Play's sheet with the Sayd user id as obfuscatedAccountId, sends every purchase to POST /v1/billing/play (the server checks it with Google, gives the plan and acknowledges it), and sends purchases again on every open so renewals and cancellations arrive soon.
- Plan and account (Play build, Free): plans Yearly, Monthly and Founding member with Google Play's prices, What Pro adds, Get Pro, and "Billed by Google Play. Renews until you cancel". Pro with a Play subscription: Manage on Google Play.
- Play Console: subscription `sayd_pro` (base plans `monthly`, `yearly`) and one-time `sayd_founder`. Play only allows creating them after a bundle with the billing library is uploaded, so build 20 goes to internal testing first.
- Backend side is on `app` (src/play.ts). Not yet built or run on the phone.

## 20 Nov 2026: the two Play warnings (for build 20)
- Play warns on every bundle: "no deobfuscation file" and "native code without debug symbols". Neither blocks review.
- Fix in app/build.gradle.kts, release: R8 on (isMinifyEnabled, isShrinkResources, proguard-android-optimize.txt plus app/proguard-rules.pro). The rules keep names (-dontobfuscate) so Sentry crash reports stay readable; R8 still writes mapping.txt and AGP puts it in the bundle. `ndk { debugSymbolLevel = "SYMBOL_TABLE" }` puts the symbol table of the only native library (androidx.graphics.path, from Compose) in the bundle; this needs the NDK installed in Android Studio.
- To check on build 20: the bundle contains BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map and BUNDLE-METADATA/com.android.tools.build.debugsymbols/; the app works the same on the phone (R8 can remove code only reached by reflection; none found in the app's own code); Play shows no warnings.

## 18 Nov 2026: 0.1.9 (build 19) published to internal testing
- Yves built it (BUILD SUCCESSFUL on the first try) and uploaded it. Claude checked it in Play Console: 19 (0.1.9) replaces 18, no errors, the same two warnings, no devices lost (8,720 phones). Notes: "History shows the words of each dictation. A Dictionary list you can add to and remove from. Easier to read in dark mode and with TalkBack. Pick each app's style from a list." Yves approved Save and publish.
- Testers: a second tester was added to "Sayd testers" and installed from the join link (after a first failed try, most likely the invite not having reached Play yet). Play Console's "0 testers opted in" counts the closed test only, so internal testers never show there. Next: closed test setup (app content, store listing, closed track, 12 testers for 14 days).
- Next build is 20. Still to do: check the review fixes on the phone (Claude Code capture, then review).

## 18 Nov 2026: fixes from the 0.1.8 review (for 0.1.9, build 19)
- Review: Claude Code captured 50 screens over adb (build/review-screens, not committed), Claude reviewed them. Yves said go ahead with every fix, History rows showing words.
- History: each row shows the app, time and style, then the first two lines of what Sayd wrote (no more word blocks), so rows can be told apart and search results show the words. TalkBack reads the row as one item.
- Red buttons readable: light record CD2B31 with white (5.3:1, was E5484D at 3.9:1), dark FF6369 now with dark ink (6.5:1, was white at 2.9:1). New SaydColors.onRecord.
- TalkBack: the Settings switch tiles and switch rows are real switches (toggleableState); the goal stepper is − and + icons named "Lower the goal" and "Raise the goal"; the History search clear button is named; pages under a detail page, and everything under the talk screen or a dialog, are hidden from TalkBack; Delete account reasons have radio circles.
- One style order everywhere: Polish, Instant, Structure, Pidgin (Writer.modes, used by the edge tab panel and the strip).
- Dark mode: History and the other deep green panels use 12301F (was the bright 14532D); dialogs sit on a darker scrim with a raised card and a lighter Cancel.
- Talk screen: Cancel has a brighter ring.
- Dictionary: a list with an "Add a word" field and Add (the keyboard's Done adds too), each word with a remove button, and an example line.
- Each app's style: tapping an app opens its choices (Same as default and the four styles, with radio circles) instead of switching blind.
- Small: "Best 1 day"; badges say how to earn them; "Typing for you" uses the keyboard icon; Status "On" is a tick and text, not a pill; General's edge tab line no longer mentions press and hold (the tab has none).
- Built and published as 0.1.9 (build 19), see above.

## 18 Nov 2026: 0.1.8 (build 18) published to internal testing
- Yves built the bundle (`bundlePlayRelease -PsaydVersionCode=18 -PsaydVersionName=0.1.8`) and uploaded it. Claude checked it in Play Console: 18 (0.1.8) in, 17 (0.1.7) replaced, no errors, the same two warnings as 0.1.7 (no deobfuscation file, native code without debug symbols; both in the open items). Release notes: "Sign out, Delete account, Clear history and deletes now ask before they happen. Tidier Settings. Sayd no longer leaves what you said on the clipboard." Yves approved Save and publish.
- In it: Google sign-in, the confirm dialogs, the Settings cleanup and the clipboard put back after a paste. Next: Yves updates from Play on the S10e and tests those four, then a full screen-by-screen usability review from his screenshots. The next build is 19.

## 18 Nov 2026: ask before anything that can't be taken back (part of 0.1.8, build 18)
- Yves: Sign out signed out at once, and Delete account deleted with one tap, with no warning. Both are breaking actions and must ask first. He wants every change of the day in one build, 0.1.8 (build 18).
- New ui/Confirm.kt: Sayd's own dialog, the desktop's ConfirmDialog (Components.swift): a tinted icon circle, a serif question, what happens in plain words, Cancel (the desktop's SoftButton, sunken fill) and the action. Destructive actions use the desktop's record red (new SaydColors.record, E5484D light, FF6369 dark) with white text. Tap outside or Back cancels; nothing happens until the action button is tapped. Spring in, quick fade out, snaps with Remove animations. state.confirm, shown over everything in SaydApp.
- Now asks first: Sign out ("Sign out of Sayd?"), Delete account (the page's button opens "Delete your account?"; the button itself is now red), Clear history (was two taps), deleting a dictation in History (was two taps), deleting a recording that didn't go through (was one tap).
- Built and published as 0.1.8 (build 18), see above.

## 18 Nov 2026: Play build works on Yves's phone; Settings cleanup and the clipboard after a paste
- Yves installed 0.1.7 from Play internal testing, signed in and dictated: works.
- Settings cleanup for release (Yves: Run setup is redundant, remove it and anything else redundant):
  - Run setup again: debug builds only. Each Status row turns its own permission on, and Home's card shows anything that's off.
  - The Microphone pane is gone: its access row was already in General › Status, and "How Sayd listens" moved to AI and privacy.
  - General no longer repeats "Sayd in other apps" and "Lower other sounds" (the two switch tiles at the top of Settings, and Typing for you in Status). "Hidden in" shows only for the strip, or when an app is hidden.
  - Shortcuts shows only the mic style in use, plus the mic dot and the in-app mic.
- Clipboard (Yves: after the edge tab types, the text is in the keyboard's clipboard). On Android 12 most chat boxes don't report the cursor, so Sayd pastes (step 3). It already put back what the person had copied; when nothing was copied before, the dictation stayed on the clipboard. Now it empties the clipboard in that case, and the moment-long copy is marked sensitive (android.content.extra.IS_SENSITIVE), which keyboards that honour it (Android 13 and up, Gboard) hide or leave out of their history. Samsung's clipboard history saves every copy whatever the keyboard, and no app can clear it. Avoiding the clipboard altogether: typing at the cursor (Android 13 and up, already step 1) or a Sayd Keyboard (IME).
- Built and published as 0.1.8 (build 18), see above.

## 18 Nov 2026: Sayd on Google Play internal testing (0.1.7, build 17)
- Claude set up Play Console in Yves's Chrome, Yves approved each step: created the app Sayd (com.yveskwameh.sayd, App, Free) in the "Yves Kwameh" developer account (kvonsaata@gmail.com, personal, ID 7492370898720952253; app ID 4972757675227220182), ticked the declarations himself, tester list "Sayd testers" (kvonsaata@gmail.com) on internal testing, release 0.1.7 with notes "First Play Store test. Continue with Google to sign in, and clearer messages when there's no connection." Yves uploaded app-play-release.aab (0.1.7, build 17, Google sign-in on) and approved Save and publish. Status: Available to internal testers, not reviewed. Join link: https://play.google.com/apps/internaltest/4700583435898386230.
- Play App Signing: app signing key SHA-1 0A:52:EF:C3:25:2C:4E:84:5D:2C:99:A0:F8:F8:24:1A:8E:C3:A1:F9 (upload key B5:7A:…, matches).
- Play's two warnings, left for later and listed in CLAUDE.md section 10: no deobfuscation file (nothing to deobfuscate until R8 is on), and native code without debug symbols (fix with ndk.debugSymbolLevel).
- Next: the "Sayd Android Play" Google client with the app signing SHA-1, then Yves uninstalls the website build and installs from the join link.

## 18 Nov 2026: Google sign-in switched on
- Yves created the Google Cloud clients (project 6285970191, next to Sayd Windows and iOS client 1): Sayd Android (Web), Web application, 6285970191-2l6j96cms0gehn6dm64quurdipu26vo5.apps.googleusercontent.com; Sayd Android debug, Android, SHA-1 B0:D2:56:4E:5C:58:0B:E9:63:84:10:63:77:9E:05:FA:1A:1B:F0:A5 (~/.android/debug.keystore); Sayd Android direct, Android, SHA-1 B5:7A:17:E3:9B:2D:A0:7D:E5:71:B9:E0:15:F5:A8:C2:10:F1:E6:4C (upload key). Still to add: Sayd Android Play, with Play's app signing SHA-1 once the first bundle is uploaded.
- GOOGLE_WEB_CLIENT_ID set in app/build.gradle.kts, so the Google button shows. The backend's GOOGLE_CLIENT_IDS gets the same ID on the app branch; Google sign-in on Android works once Yves pushes app and the backend deploys.

## 17 Nov 2026: Google sign-in on Android, code ready (switched off until the client ID exists)
- Yves's Play Console account is verified. Yves now works with Claude in the claude.ai project instead of Claude Code: Claude writes the code into sayd-android, Yves builds in Android Studio and tests on the phone.
- Google sign-in: GoogleSignIn.kt uses Android's Credential Manager ("Sign in with Google", androidx.credentials 1.5.0 and googleid 1.1.1). Android shows Google's account picker and returns an ID token for Sayd's Web OAuth client, which goes to the same /v1/auth/google route as the Mac (Api.signInWithGoogle). The backend needs no code change, only the Web client ID added to GOOGLE_CLIENT_IDS in backend/wrangler.toml on the app branch.
- Sign-in sheet: "Continue with Google" on top (white button with Google's real "G" from the Mac's logo-google.svg, as res/drawable/logo_google.xml), then "or use your email" and the email field. Backing out of Google's picker shows nothing. No Google account on the phone: "There's no Google account on this phone. Add one in Android's Settings, or use your email."
- Off until set: BuildConfig.GOOGLE_WEB_CLIENT_ID in app/build.gradle.kts is empty, which hides the button. Google also needs an Android OAuth client for com.yveskwameh.sayd per signing key: debug, upload (direct build) and Play's app signing key.
- Not built yet: Claude can't run Gradle from its side. Yves builds it next.

## 15 Nov 2026: one Android folder, on GitHub
- The Android working folder is now `~/Documents/Porjects/sayd-android` (Android Studio and Claude Code open `sayd-android/android`). It is a git worktree of the main repo on the `android` branch, moved there with `git worktree move` from the hidden `sayd/.claude/worktrees/android`. The main folder `~/Documents/Porjects/sayd` stays on `landing-page` for the website.
- Commits are now normal `git commit` inside sayd-android. The temporary-index method in CLAUDE.md is gone. CLAUDE.md also says updates go out with publish-android-update.sh to Cloudflare R2 (download.getsayd.xyz/android) and GitHub holds the source only.
- The old untracked `sayd/android` folder from before the worktree: every file in it that differed was an older version already committed on `android`. Only Android Studio's `.idea` and a `.DS_Store` were extra. Deleted at Yves's go-ahead.
- Signing keys: `*.jks` and `*.keystore` added to the root .gitignore. The upload key stays at ~/Keys/sayd-upload.jks, outside the repo, now readable by Yves's account only (chmod 600). No key file has ever been in git.
- `./gradlew :app:assembleDebug` builds from the new path (direct and play debug APKs). Nothing installed or published.
- Yves pushed `android` to GitHub for the first time on 15 Nov (`git push -u origin android` from sayd-android). Before that, every Android commit existed only on his Mac. From now on he pushes with `git push` from sayd-android.

## 15 Nov 2026: network change on the phone, an update that didn't install, Delete account confirmed
- Delete account: Yves tried it with a spare account on the phone and it worked (Settings, Plan and account, Delete account). Google sign-in (OAuth) isn't built for Android yet: email code only.
- 0.1.6 didn't actually install on Yves's phone. He tapped Update and it looked done, but just before my next install the phone still reported 0.1.5 (build 15). The log was gone by then (my install replaced it), so the exact cause is unknown; most likely Android's first-time "Install unknown apps" switch or its "Install?" confirm was cancelled or refused. What made it look done: when Android refused or cancelled an install, Sayd only wrote it to the log, and the Home card stayed on "Updating. Sayd opens again in a moment." Now Updates.installFailed puts the card back to "ready" with Update (the download is kept) and says "Sayd couldn't install the update. Tap Update to try again." or "The update was cancelled. Tap Update when you're ready." The same for a session error before the install starts.
- The 14 Nov evening network change (Api.kt, a535d6e) built and installed on the S10e as build 16 (so 0.1.7 will still reach it from the card). The strip's offline message now says "Couldn't reach Sayd. Your recording is kept in Sayd to try again." when the cause is no connection (Offline), instead of the general one.
- Offline test on the S10e (Wi-Fi and mobile data off, Yves dictating in Chrome): two tries a second apart (UnknownHostException), then "Couldn't reach Sayd", the recording kept. With the internet back, History showed "One didn't go through" with Try again; Try again went through (words in 1.1 s, Polish in 0.7 s). Wording fixed there: "Chrome, just now" instead of "Chrome at Now". Sign-in itself wasn't re-tried (it needs signing out); it uses the same connection code.

## 14 Nov 2026 (evening): sign-in on slow mobile networks
- A user on mobile data couldn't sign up: "Send me a code" showed the raw Java error "failed to connect to api.getsayd.xyz/188.114.97.0 (port 443) ... after 10000ms". The backend was up (/health and /v1/prices answered, no Cloudflare incident for Lagos); the phone's network never reached Cloudflare's address within the 10 s connect timeout.
- Api.kt: connect timeout 20 s (was 10 s). If connecting fails, Sayd waits 1 s and tries once more. Nothing is sent before the connection opens, so the second try can't send two email codes or count words twice. Used by sign-in, account, delete, sign out and speech to text. The writing step (/v1/chat) keeps one try with 10 s, because a failed polish falls back to Instant and shouldn't make people wait.
- Plain messages instead of the raw error: "Couldn't reach Sayd. Check your connection or try Wi-Fi, then try again." when it can't connect, "The connection to Sayd dropped. Check your connection, then try again." when it drops mid-request. New Offline error, still an IOException, so a dictation that hits it is kept for Try again as before. Server refusals (ApiError) keep the server's own message. The log notes each failed try.
- Checked: compiled with Kotlin 2.2.20 against stand-ins, and run against a local server: refused connection tries twice then shows the message (about 1 s), chat fails at once, 400 keeps the server's message, a dropped reply shows the second message, transcribe sends its headers. Not yet built in Android Studio or tried on the phone. Old file: Backups/pre-offline-retry/Api.kt.

## 14 Nov 2026 (afternoon): the tab shows once, in its place
- Published 0.1.6 (build 16) at Yves's go-ahead: update.json live with code 16, signed with the upload key. Yves to update his phone (0.1.5) from the Home update card.
- Yves: the tab first showed over the keyboard, then jumped up. And X's should sit just above the reply box (it was far above), Instagram's just above the emoji row.
- The jump: Sayd placed the tab as soon as the box had focus, while the keyboard and the app's layout were still sliding into place, then moved it once they settled. Now it waits until the keyboard and the text box read the same twice in a row, 80 ms apart (and, right after a tap, for the keyboard to appear at all; a hardware keyboard gives up after about half a second). Works on any phone or keyboard, whatever their animation. Checked frame by frame (15 fps) in X and Instagram: keyboard slides up, settles, then the tab slides in once at its final spot and stays.
- Where: spots in order, each must be clear: just above the keyboard (Chrome), just above the text box (chats, X), beside the top of the text box, then the nearest clear space higher up (Instagram, above its emoji row). "Clear" is strict (barely anything of a button under the tab) everywhere except right above the text box, where the end of a long link may sit under it: a button counts as blocked only if the tab hides a quarter of it or sits mostly on it. So X's Reply button (just above the keyboard) stays clear, and the tab sits just above X's reply box, over the "›" of "View quotes" only. Instagram's emoji and WhatsApp's voice-note button stay clear.

## 14 Nov 2026 (later): never on the keyboard, checks before publishing
- Yves: the tab must not sit on the keyboard (on the corner it covered the keyboard's "more" button). Now: just above the keyboard on the right when that's clear, otherwise the nearest clear space above the text box. No keyboard-corner fallback. Checked on the S10e: Chrome just above the keyboard, X reply beside the post's date above the reply box (X's Reply button is just above the keyboard; out of date: X's tab now sits just above the reply box, see "the tab shows once, in its place"), Instagram comments just above the emoji row. Keyboard toolbar clear in all three.
- Checks before 0.1.6: dark mode (tab and talking panel, dark-theme green, readable), the tab on the left edge (mirrored, opens and cancels, dragged back), welcome card 2's new picture (emulator, debug preview). No crashes in the crash log.
- Updates: the phone (0.1.5, build 15, over adb) checks 15 s after Sayd opens and again on every open after 30 minutes (Updates.opened, since 0.1.2), and every 4 hours while open. The card shows on Home once the download is ready. Installed over adb, so Android has no installer on record and its "Install unknown apps" switch for Sayd reads as not set: the first Update may show that switch and one Android confirm. The next release must be build 16 or higher.

## 14 Nov 2026: the tab in X and Instagram comments, a drag crash, the Back gesture
- Yves: the tab shows in Instagram chat and TikTok, not in Instagram comments or anywhere in X. Checked on the S10e myself (animations off for the session so uiautomator could read X, put back after; X's composer and reply bar opened by address, tweet 20; nothing typed or posted).
- Cause: not detection. Android reports the box in X's composer, X's reply bar and Instagram's comments. The tab was showing, but pushed far up the edge, because just above those boxes the edge is full of the app's buttons (X's expand and Reply, Instagram's emoji row). People don't look there.
- Placement now: the tab looks only within 24 dp above the app's input area. If that's busy it sits on the keyboard's top-right corner (over the keyboard's last toolbar icon, never over the app's buttons). Collisions count the tab you see plus 4 dp, not its touch area. A spot the person dragged up the screen is kept; dragged back down near the box it goes home again. Result: X reply, keyboard corner. Instagram comments, just above the emoji row. Chrome, just above the keyboard. (Out of date: the keyboard-corner spot was removed later the same day, see "never on the keyboard" and "the tab shows once, in its place".)
- Also in: TypingField.kt. When Android doesn't report a focused box, Sayd searches the app's windows (bottom sheets too) for the focused or nearest editable box, and if none at all while the keyboard is up in an app, shows the tab anyway (words go on the clipboard on Android 12). Used by the tab and by typing in. The log says once per app how the box was found.
- Crash found and fixed: finishing a drag rebuilt the tab inside its own touch event (NullPointerException in FrameLayout.onMeasure, process killed and restarted). Now rebuilt on the next frame, and the up and the cancel that follows count as one drag.
- Back gesture: dragging the tab sideways from the edge was taken by Android's Back gesture (gesture navigation). The tab's own small area is now left out of the edge gesture (systemGestureExclusionRects). Side switching: across once the finger has travelled a third of the screen. Checked: "travelled 1005, moved to the right", no crash.

## 13 Nov 2026 (late night): smaller edge tab, opening animation, voice-only wave
- Yves: the tab is too big, keep it top right above the keyboard, make opening feel effortless, and the talking blocks should move like the canvas, but only while someone speaks.
- The tab: drawn 26 by 40 dp (was 44 by 56) against the edge, with a 48 by 52 dp touch area around it, so it looks small but a thumb finds it. Corners 14 dp. Its default height is now just above the message box and keyboard (bubbleY default 1, nearest free spot from there).
- Opening: the panel's first frame is the tab (same green, size and place), then it stretches into the full panel in 0.3 s (ease-out) while its buttons fade in from 0.12 s. A non-touchable copy of the tab stays 0.11 s in its own window, because Android resized the window a frame before drawing and left one empty frame. Checked frame by frame at 30 fps: tab, tab widening, panel growing, panel settled, no blank frame.
- Writing and Added pills ease in beside the tab (0.22 s).
- Word blocks: mint, pulsing one after another like the canvas (0.9 s, 0.12 s apart, opacity 0.35 to 1, height 0.7 to 1.15), driven by the voice level (Mac's RMS scale). Room noise below about -40 dB counts as silence: the blocks rest dim and flat. They rise fast when speech starts and settle over about half a second. Same blocks in the strip style.

## 13 Nov 2026 (late night): the edge tab is the default (option 3)
- Yves: hiding the strip should be the default, people shouldn't give up autocorrect. Showed three options on a canvas (android/docs/design/mic-options, artifact Fpg6FyCKnx97H6gNA96MSJ): corner mic, strip when empty, edge tab. He picked **option 3, the edge tab**: nothing on the keyboard.
- Store.micStyle: default "bubble" (shown as "Edge tab"), under a new key micStyle2 so every phone moves to it once. Free has the edge tab and the strip. Corner and Beside stay Pro. Settings picker: Edge tab, Strip, Corner, Beside.
- Talking with the edge tab: a floating panel across the screen just above the app's message box (cross, word blocks, timer, tick, then the four styles, picked while talking and kept for that app). Writing and "Added" with Undo: a pill beside the tab. Holding the tab no longer opens the strip.
- The tab's height: the free spot nearest where it was left, looking up and down, never in the app's top bar. Chrome's search list has a cross on every row, so there it waits just above the keyboard (before, it climbed onto Chrome's tab and menu buttons).
- Copy: "Sayd in other apps" (was "Strip on keyboard"), welcome card 2's picture is now a message box with the tab beside it, setup, Home and History lines say "Sayd's tab".
- Bug found: Samsung's Assistant Menu re-registering made Android re-bind every accessibility service mid-recording. Sayd lost the recording but kept its microphone service in the foreground (mic icon stuck in the status bar). Now onDestroy and onServiceConnected always stop MicService, and a recording cut short says "Sayd stopped listening. Tap the tab to try again."
- Checked on the S10e (0.1.4 build 14 over adb): the tab in WhatsApp beside the message box with Samsung's toolbar and suggestions free, the panel in Chrome, and Yves's own dictation in Chrome: 11.9 s, words in 1.4 s, Structure in 0.8 s, typed into the box, "Structure · 6 words · Undo".

## 13 Nov 2026 (late night): the strip no longer covers autocorrect
- Yves: the strip covers the keyboard's suggestions. Seen on the S10e: Samsung Keyboard's top row is its toolbar (emoji, clipboard, modes, voice, settings) with an empty box, and turns into suggestions (candidate_view) as soon as you type. The strip sat on that row the whole time.
- Fix (BubbleService.keyboardSuggesting): Sayd reads the keyboard's own window. When its top row shows suggestions, the strip waits as a small mic at the row's right end (Samsung's Tips button, Gboard's own mic), so the suggestions stay in view. Tap it to talk. When the row goes back to the toolbar, the full strip with the styles comes back. Recording and the result still use the full strip.
- How it tells them apart: suggestions are visible words in the top row. Samsung shows them as text, Gboard as descriptions inside softkey_holder_fixed_candidates (read from Gboard on the emulator). Samsung keeps its last suggestions in the tree, hidden, while the toolbar shows, so only visible items count. The keyboard's own content changes now wake the check (typeWindowContentChanged, keyboard packages only, everything else ignored straight away).
- Checked on the S10e in WhatsApp: empty box shows the full strip, typing shows He, Hey, Here with the small mic at the end, clearing the box brings the strip back. Gboard on the emulator: full strip on its toolbar. The live Gboard typing check didn't finish (the Android 17 emulator kept freezing and then crashed).
- Found along the way: WhatsApp was in "Hidden in" (the strip's Hide button, remembered per app), which shows the small tab all the time. Turned it back on for the test, then it was hidden again later (not by my test steps).
- Installed on the S10e over adb as 0.1.3 (build 13, upload key). The next website release has to be build 14 or higher.

## 13 Nov 2026 (night): ready for Google Play internal testing
- Yves made the Play Console account (verification pending). Play bundle built: app-play-release.aab, 0.1.3 build 13, signed with the upload key.
- Play build differences, as build switches: WEB_CHECKOUT (no Go Pro button, since Play doesn't allow a web checkout; Pro bought on the website still works) and BATTERY_PROMPT (no REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, which Play limits; the battery button opens App info with an Android notice "Tap the battery row, then choose Unrestricted"). Checked on a new emulator (sayd_test, Android 17): App info opens, the notice shows over it, and after Unrestricted, Stay ready reads On.
- Delete account (both builds): Settings › Plan and account › Delete account, a page with the Mac's text and optional reasons, calling DELETE /v1/me like the Mac. Play requires in-app deletion for apps with accounts. Signed out, it says there's no account to delete. Not yet run against a real account.
- Debug builds: `--ez previewMain true` shows Home, History and Settings without an account (for the emulator).
- android/docs/play-console-draft.md: every Play Console answer (content rating, target audience, Data safety table, Accessibility and microphone declarations, internal testing steps). Open points for Yves: a review sign-in for Google's reviewers (backend), a delete-account link on the website, the privacy page's Android lines, and the declaration video (needs his voice).

## 13 Nov 2026 (night): 0.1.2 installs silently with the real key
- Published 0.1.2 (build 12, with Updates.opened). Yves checked from Settings › Version and tapped Update: 19:38:08 ready, 19:38:12 installing, 19:38:42 "now 0.1.2" and reopened, strip back at 19:38:44. No "Android asked to confirm": once Sayd is the installer of record, updates go in without a prompt. Phone: versionCode 12.
- Still to see: opening Sayd bringing up an update by itself (needs the next release, from 0.1.2).

## 13 Nov 2026 (night): update not offered after reopening Sayd
- Published 0.1.1 (build 11). Yves swiped Sayd away, reopened it and waited: no update card. Cause: with the strip on, the accessibility service keeps Sayd's process alive, so swiping it away doesn't end it. The updater's single 15-second check had already run (before build 11 existed) and the next was four hours away.
- Then 0.1.0 to 0.1.1 worked, done by Yves on the phone: 19:06 up to date (0.1.0), 19:32:07 0.1.1 ready, 19:32:27 installing, 19:33:03 "now 0.1.1" (Sayd reopened), strip reconnected straight away. Phone: versionCode 11.
- Fix (in the next release, 0.1.2): Updates.opened, called whenever Sayd comes to the front, checks 15 seconds later if the last check is over 30 minutes old. For 0.1.1, Settings › Plan and account › Version ("Tap to check for updates") checks by hand.

## 13 Nov 2026 (evening): Play Protect blocks installing from the website
- Yves lifted the Cloudflare rule. The links load, Sayd.apk matches update.json's SHA-256, and the old debug build found build 10 and refused it as signed with another key (the check working).
- Installing Sayd.apk from Chrome on the S10e: Google Play Protect "App blocked to protect your device", with only OK. This is enhanced fraud protection: an app from a browser or file manager that asks for an Accessibility service is blocked outright in a list of countries (reported to include Nigeria). Not something an appeal fixes, since Sayd really needs Accessibility.
- Installed 0.1.0 on the S10e over adb instead (adb installs aren't checked). The update test continues from there.
- What it means: the website download can't be how people in those countries get Sayd. Testers need Google Play (internal or closed testing), which moves the Play Store work before the tester round.

## 13 Nov 2026 (evening): first release published, blocked by Cloudflare
- Upload key in place. Sayd 0.1.0 (build 10) signed with it (SHA-256 01cd924f…) and published with publish-android-update.sh: sayd-0.1.0.apk, Sayd.apk and update.json are in R2 (sayd-downloads/android).
- Not reachable yet: Cloudflare answers 403 "Sorry, you have been blocked" for everything under download.getsayd.xyz/android/, even files that don't exist, from the Mac and from the phone (update check failed, FileNotFoundException). /mac/ and /windows/ load fine, so it's a rule on the /android/ path. Ray ID a59f84391a4c3581.
- The S10e holds a debug build (debug key). Android and Updates.kt both refuse an update signed with a different key, so the phone has to move to the release build once (uninstall, install Sayd.apk, sign in again; History on the phone is lost). The update test then needs build 11.
- Sentry checked: the test report at 17:26 arrived with no IP address stored.

## 13 Nov 2026: final pass before testers
- Full stress test (stress2.sh, 12 rounds: tabs, History, every Settings page, style pill, talk screen, rotation, light and dark, kill and reopen, landscape rail): 0 crashes, 0 ANRs, 124 MB at the end.
- Welcome sideways was broken: the card covered the logo row, the card behind poked out above it and the text was cut off. Now sideways has its own layout: the deck on the left at full height (cards scroll when they need to), the logo, Sign in, dots and Next on the right. The sign-in sheet sideways keeps the email field above the keyboard, and the keyboard's Send key submits it.
- Text at 130%: Home, Settings and welcome all fit. The middle stat on Home cut off as "words a min…", now "words/min".
- Strip checked again in WhatsApp (your own chat, voice-note button clear), Chrome (Google's search box) and Gmail (new email, the app's own style shows). Note: a force-stop of a debug build can switch the strip off on the S10e. Turned back on with adb.
- Not checked on the phone yet: the code boxes offering the emailed code. That needs a real sign-in, so it goes into the tester round.

## 12 Nov 2026 (evening): setup shows only what's off, Home card when something turns off
- Yves: if a permission is already on, don't walk people through it again. This replaces the morning's "every card is shown" rule. Asking for what's already granted trains people to tap Next without reading, right before the Accessibility card.
- State.startSetup: setup starts at the first card that's off, and Next or Not now skip any that are on (moveOn), with the sentence's phrases already ticked for those. All on and History not empty (someone who has used Sayd on this phone): straight to Home with "Welcome back. Everything is already on". All on and new: "You're set" and the first dictation stay, since that part teaches. A returning person who fixes their last missing card goes back to Home ("All set"). Settings › General › Run setup again still shows every card.
- When the app comes back to the front, setup moves past a card that turned on meanwhile (recheckSetup). Found because a force-stop switches the strip off for a moment.
- Home health card: when the microphone, typing or battery permission is off, a card says which and Turn on opens setup with only those cards, so the Accessibility disclosure always comes before Android's settings.
- Checked on the S10e: setup marked not done with everything on went straight to Home with the welcome note; battery permission removed showed the Home card, Turn on showed only the battery card with the other two phrases ticked, Android's Allow returned to Home with the card gone. Code boxes changed to a one-time code (number keyboard, code autofill) instead of a password field. Notes now keep 24dp from the screen edges.

## 12 Nov 2026 (late afternoon): self-update proven on the phone, new welcome and sign-in (option B)
- Self-update, end to end on the S10e over a test feed on the Mac (served over USB with adb reverse): 0.0.4 found 0.0.5, downloaded and checked it, and installed after the one "Install unknown apps" approval. Then 0.0.5 to 0.0.6 installed with no prompt at all (about 20 s). Android closes the app when it replaces it, so it didn't come back: UpdatedReceiver (MY_PACKAGE_REPLACED, direct build only) now reopens Sayd when the update was started from the open app in the last 5 minutes. 0.0.7 to 0.0.8 checked: installed silently and reopened by itself.
- Yves picked sign-in option B with the Sign in button on a dark pill (it sat on the pattern), and pattern C, spoken rings. New ui/SignIn.kt: three welcome cards in the setup deck's style on spoken rings (1 "You said, Sayd wrote" picture with "You talk. Sayd writes.", 2 the mic on the keyboard, 3 the styles), swipe or Next, cards fly out left. Get started or the Sign in pill raise a sheet: email (the keyboard offers saved addresses), Send me a code, Terms and Privacy links, then six code boxes over one field (keyboard suggestion and paste fill all six, signs in at the sixth digit), Change email, Resend after 30 s. Back closes the sheet, then steps back through the cards. Cards size to their content. Google sign-in is left out until it exists. The old sign-in card is gone.
- Checked on the phone with a debug-only preview (--ez previewSignIn true) that shows these screens without signing Yves out. The code step wasn't sent a real code, so it hasn't been seen on the phone yet.
- Debug test installs now use build 9, since the phone holds build 8 from the update test.

## 12 Nov 2026 (afternoon): mics off app buttons, Pro mics, crash reports, self-updates, brand patterns, sign-in options
- Yves, testing the mic styles: in WhatsApp the corner mic covered the voice-note button. The strip now reads where the app's own buttons are around the text box (accessibility tree: tappable, visible, not text boxes, not whole rows) and keeps the small mics off them: Corner floats above the whole input bar, Beside sits inside the box only when no button is there (in WhatsApp it lands left of the paperclip), the bubble moves up off any button. Checked in Yves's own WhatsApp chat (his go-ahead) for all three: the voice-note button stays free.
- The bubble is now an edge tab, flat against the left or right edge, dragged up and down (across the middle to switch sides). It slides in when a text box gets focus and slides off the edge when there's none, and it no longer rebuilds (and replays its slide) when the keyboard opens or closes.
- Corner, Beside and Bubble are Pro, Strip stays free (Yves). The last plan the server confirmed is kept (Store.lastPro) so the strip knows offline. Debug builds have all four for testing. Free users who pick one are told it comes with Pro.
- Crash reports: Sentry project sayd-android (EU, team sayd), like sayd-mac and sayd-windows. CrashReports.kt mirrors the Mac's privacy: no PII, no breadcrumbs, screenshots or view trees, no sessions, user and device name cleared. Behind Settings, AI and privacy, Share crash reports (on by default, like the Mac). A test report (SAYD-ANDROID-1) and a real crash (SAYD-ANDROID-2) both arrived. Sentry still stores the sender's IP and derives a country unless "Prevent Storing of IP Addresses" is on for the project, which Yves needs to switch on.
- That real crash: the spoken rings pattern's path was 37,022 characters, past Android's 32,767 limit for a compiled resource string, so it reached Compose garbled ("Unknown command for: R") and the talk screen crashed on open. Paths are now split under 7,000 characters each.
- Updates: two builds. "direct" (getsayd.xyz) updates itself like the Mac (Sparkle) and Windows (Velopack): Updates.kt reads download.getsayd.xyz/android/update.json 15 s after opening and every 4 hours, downloads quietly, checks SHA-256 and that the APK is signed with the same key, then installs through PackageInstaller with no user action on Android 12 and up (UPDATE_PACKAGES_WITHOUT_USER_ACTION, after the first "Install unknown apps"). "important" highlights it, "minimum" pauses dictation until updated. "play" has none of it (Play forbids it). Home shows an update card, Settings › Plan and account shows the state. scripts/publish-android-update.sh builds, verifies the signature, uploads the APK, the stable Sayd.apk link and update.json to R2, purges Cloudflare and checks the live file. Release signing reads the upload key from ~/.gradle/gradle.properties (never the repo). The end-to-end test (0.0.4 finding 0.0.5 on a test feed over USB) was set up but the phone was unplugged before it ran.
- Brand patterns from Branding/patterns on the deep green screens, drawn faintly over the app's own green. Yves liked spoken rings on the listening screen and asked for it on setup and sign-in too. Bright marks softened to about a third so headlines stay readable.
- Sign-in and onboarding: Yves wants them redesigned. Research (Mobbin: Claude, Netflix, Anything) and three clickable options plus the three patterns side by side, published for him to pick: https://claude.ai/artifact/FQLgt4kVopJCdd8JXWi1Gs. Recommendation: B (welcome cards in the setup deck, then a sign-in sheet) with C's "You said, Sayd wrote" picture as the first card.
- Privacy Policy lines for Android drafted in docs/privacy-android-draft.md for Yves to review. They go live with the Android release, not before.
- Data note: between 11:04 and 11:15 the phone's Sayd data was cleared (signed out, History empty, the debug WRITE_SECURE_SETTINGS grant gone), while Yves was testing. Not a crash. Granted again with adb.

## 12 Nov 2026 (midday): real app icon, four mic options to test, strip in the desktop palette
- Logo: the app's launcher icon was still the first test build's placeholder (a flat dark green circle, "The real icon comes later"). It's now an adaptive icon built from Branding/sayd-app-icon-light-1024.svg: white tile, "say" in ink and the d with its dot in green, sized to fit Android's round and squircle masks, plus a one-colour layer for Android 13 themed icons. Checked in the S10e's app drawer. The listening notification now uses Sayd's mic instead of Android's.
- The mic over other apps (Yves: it should sit beside things, not cover the screen, and give options to test). Mobbin: dictation and AI apps put the mic either as a small button floating just above the keyboard (5 Minute Journal) or at the right end of the text box (ChatGPT). Neither covers the keyboard's own top row, which our strip does. Built four styles, picked in Settings › General › How the mic shows (Store.micStyle):
  - Strip: as before, over the keyboard's top row with the styles. Hide still tucks it into a tab.
  - Corner: a 52dp mic just above the keyboard, right side by default. Slide it along the keyboard's edge (remembered). The keyboard keeps its own toolbar.
  - Beside: a 44dp mic at the right end of the focused text box, falling back to the corner when the box is small or hidden.
  - Bubble: a mic you drag anywhere. It sticks to the nearest side edge, kept above the keyboard, and stays where it was left.
  - In all of them, tap talks and the full strip shows while listening, writing and done (big Cancel and Done). Press and hold the small mic for the four styles, the arrow folds them away. TalkBack: double tap talks, the long-press action opens the styles.
  - Checked in Chrome on the S10e: each style shows, holding opens the styles, the bubble sticks to the left edge after a drag, tapping it records in the strip and Cancel hands the keyboard row back. The phone is set back to Strip.
- The strip now uses the desktop Palette in light and dark (it was its own older greens and always white), and the desktop's Hugeicons (mic, check, close, down). The old ic_* icons are gone.
- Shortcuts page explains the compact mics.

## 12 Nov 2026 (late morning): Home tightened, landscape layouts, Test log question
- Yves approved the Home review. Home is now: the logo and plan, This week (the total, then time saved, dictations or words a minute, and apps, with Progress), the history card, the style pill, Recent, the streak card (days, today's goal, and now level and XP, which opens Progress), and Dictionary as one row. The This week card, the Progress card and the History tile are gone. The history card shows today's count and apps ("12 dictations today", "In WhatsApp, Sayd and 2 more. Last at 10:31") instead of repeating the latest text, which Recent already shows. Home went from about 2.5 screens to 1.5.
- Landscape (Yves: layouts broke, it doesn't need to match portrait, put the important buttons where people tap):
  - The dock becomes a rail on the left with Home, History, Settings and the mic under them, in reach of the left thumb, and the screen's full height goes to content. On the S10e the camera hole is on the left edge on its side, so the rail and every screen clear that safe area first (the rail was squeezed to "Ho..." before that).
  - Home: two columns (week and style on the left, Recent, streak and Dictionary on the right), so the style pill is on the first screen.
  - Talk result: the words on the left, the styles, Copy and close and Again on the right. Listening already kept Cancel and Done on screen.
  - History grows from the rail's History button. Settings and its pages clear the rail.
  - Setup: the sentence on the left, the cards and "You're set" on the right, cards a little tighter so one with a button and Not now fits.
  - Sign-in now scrolls (keyboard up or on its side, Send code stays reachable) and sits side by side on its side. Not checked on the phone, since that needs signing out.
- Whisper echoes the new spelling hint on silence: room noise came back as "Sayd.". A reply made only of hint words now counts as nothing heard. Also "1 words" is "1 word".
- Test log: debug builds only. Settings shows it when the app is debuggable, and release builds aren't (checked with aapt on a release APK). The log file itself is written in every build and stays on the phone.
- Stress test again with the new Home and landscape: everything from the morning run, plus Progress and Dictionary from Home 5 times each, 45 tab switches on the rail, and 12 rotations across all tabs. 0 crashes, 0 ANRs. Memory 112 to 115 MB and flat over repeated rotation rounds (Java heap 14 MB), so no leak. A recording during rotation stops cleanly on cancel.

## 12 Nov 2026 (morning): crash found and fixed, smooth History, real logo, stress test, desktop features
- Crash (Yves: "the app keeps crashing"). Cause, from the phone's crash log: Api.refreshAccount caught only server errors. A network failure (on MTN mobile data the TLS handshake was cut: SSLHandshakeException "connection closed", or a 10 s timeout) escaped from the bare background thread in MainActivity.onResume, and from the strip's start in BubbleService, and Android killed the whole process, strip included. Every crash with a stack trace (7 between 03:12 and 03:16, plus 09:24) was this one. The server answered the Mac in 0.7 s, so it was the network plus the missing catch. Fix: network failures keep the last known plan and log "account: couldn't refresh". Checked with data and Wi-Fi off: app and strip stay up, 0 crashes.
- Logo: the top left is now the real two-tone logo from Branding/sayd-logo-*.svg ("say" in ink, the d and its dot in green), drawn as two layers so it follows light, dark and the deep green setup screens. The one-colour sayd_wordmark.xml is gone.
- History opening (Yves: choppy, cut off at the start, from any tab). Measured with gfxinfo and atrace, not by eye (screen recordings drop frames on their own):
  - The first frame after the tap took 133 to 162 ms: 94 ms of it was building History's rows, every time, since History was thrown away on close. History is now built once, 0.7 s after the app opens, and kept off screen (no touches, hidden from TalkBack) while closed.
  - The animation clock now starts after that frame, so the opening never skips its start.
  - Every frame of a tab change spent 20 to 35 ms on accessibility checks, because the dock and style highlights moved with a layout offset. Sayd's own strip is an accessibility service, so every Sayd user pays for that. They now move with a draw-only translation.
  - From Settings, History opened under Settings (hidden) and grew out of the Home card that wasn't on screen. It now opens above Settings, growing out of the History button in the dock.
  - Result: worst frame in the opening 26 ms (was 150), median 13 to 14 ms.
- Stress test (script, nothing destructive): 60 fast tab switches, 20 History opens and closes 120 ms apart, every Settings page three times, 24 style taps, 10 Spread out, 8 talk open and cancel, rotation, light and dark switches, 5 kill and reopen. 0 crashes, 0 ANRs, memory 95 to 96 MB.
  - Found: rotating the phone (or a theme change) while talking rebuilt the activity and left the recording running in the background with nothing on screen. MainActivity now handles rotation and theme itself (configChanges), and the microphone stops if the screen is ever torn down while listening.
  - Found: on its side the talk screen pushed Cancel and Done off screen. The words at the top now scroll and the wave is shorter, so the controls always fit.
- Built (desktop features the phone was missing):
  - The Mac's spelling hint for Whisper, word for word: "Names and terms: Sayd, (Dictionary words)." Android sent none, so it wrote "Saeed" and the Dictionary never helped spelling.
  - Speaking time saved with each dictation, so This week shows real words a minute once there are new dictations (dictations count until then).
  - Daily word goal in General (steps of 250, from 250 to 10,000, default 1,500 like the Mac).
  - History search (what you said, what Sayd wrote, or the app) and Delete on a dictation (two taps).
  - Try again on a kept recording that turns out to have no words now removes it and says so, instead of "It still didn't go through" forever.
- Home layout review for Yves (not changed, his call): History shows four times (card, Recent, tile, dock) and This week twice. Suggested folding This week into the top number, level into the streak card, dropping the History tile, and having the card show counts instead of repeating the latest text.

## 12 Nov 2026: first Claude Code session on the Mac, testing on the S10e over adb
- Built for the first time since the voice wave. Gradle wrapper added (64f28a7). Android Studio's own Java is now 25, which Gradle 8.14.3 can't run on, so builds use the JetBrains JDK 21 in ~/Library/Java/JavaVirtualMachines/jbr-21.0.11. The code from 67fb6a8 on compiled with no errors or warnings.
- Work happens in a git worktree of the android branch at .claude/worktrees/android (ignored through .git/info/exclude), so the main folder stays on landing-page. Commits are normal commits on android, authored by yveskwameh.
- Yves asked for (no option round, he named what he wanted):
  - The tape card says what it is: "Your history" with the clock icon and See all, the latest dictation's first line with app, time and style, word-block rows for the last three, and "17 dictations · 276 words in all". History's title is "Your history" too.
  - Back to Home from Settings slides: Settings slides down and away while Home settles from 32dp above. History already shrinks back into the card.
  - Under Recent, the desktop's right column for a phone: the streak card (days in a row, Monday to Sunday with tick, flame for today, lock for days ahead, best streak, today's goal of 1,500 words like the Mac), This week (time saved, dictations, apps, with Progress), a Progress card (level, title, XP bar) and Dictionary and History tiles.
  - Settings follows the desktop's panes with the same Hugeicons: General (settings), Appearance (brush), Shortcuts (keyboard), Microphone (mic), Writing styles (styles), AI and privacy (shield), Plan and account (crown). The two switch tiles stay on top. Each pane is its own page; pages inside pages (General then Hidden in) slide and go back to the page they came from.
  - New Progress page (from Home): level card, words, days talked, streak, best streak, this week's bars and the desktop's six badges.
- Stats.kt ports the Mac's Stats.swift (streak, best streak, week, XP, levels, titles, badges). The phone doesn't record speaking time yet, so "words a minute" would always be the Mac's 150 estimate; This week shows dictations instead.
- Icons: the desktop's SVGs (Sayd/Assets.xcassets/Icons) converted to vector drawables with a small script, so they are the exact same files. Home, crown and logout were different drawings before and now match the desktop.
- Fixed while testing:
  - A trailing lambda on the new SettingRow landed in its "trailing" slot, so composing the Test log row opened Test log, forever: a frozen half-slid page and a window relayout every 60ms. onClick is now the last parameter, and the same page can't be opened twice in a row.
  - Home and Settings scrolled under the status bar. The status bar padding now sits outside the scroll.
  - Going back between pages, the incoming page faded in and Settings showed through it for a frame. Pages now slide solid, and the one leaving stays on top.
  - Home to History had one frame where the green card was empty (the card's words faded out before the list faded in). They now overlap. Checked frame by frame in dark mode: no white or blank frame either way.
  - History rows said "System UI" for strip dictations: System UI's own events (clock, notifications) replaced the app being typed in. The strip now takes the app from the focused field and ignores System UI's events. Yves's next dictation in Chrome showed as Chrome.
  - Setup sentence had spaces before its comma and full stop ("hear you ,"). The green fill is now drawn outside the words, punctuation sits right after them and steps aside as the fill grows.
  - A setup card lost its Next button one frame before flying out. It keeps it now, and a card on its way out takes no taps.
  - "1 apps set", and the Progress chart's pale bars were too faint on white (now full accent).
  - Opening a row inside History scrolled it up under the status bar (the scroll meant for a Recent card ran on every row). Now only a Recent card scrolls, once, to just below the status bar, and rows pass under a green strip behind the status bar.
- Checked on the phone: every Settings page, both switches, Clear history's second-tap confirm (not cleared), setup with all cards already on, Skip for now, the strip in Chrome, light and dark, font scale 1.3, Remove animations (everything snaps), skipped frames (two single slow frames on first open of History and Settings).

## 12 Nov 2026: voice wave in the talk screen (android 9451f32)
- Yves: no voice feedback while talking in the app; wants the desktop's wave. The old blocks used the loudest sample per 100 ms and barely moved.
- Recorder now measures loudness like the Mac's AudioRecorder.swift (RMS in dB, -50 dB = 0, -10 dB = 1), one reading every 40 ms (25 a second, like the Mac's pushLevel), and keeps the last 48 readings. The talk screen draws 36 rounded bars that scroll left with the newest on the right (the Mac's Waveform), on a Canvas so a frame is one draw call. The bubble strip's blocks still use the old peak level.
- Testing loop idea: Claude Code running on Yves's Mac can use adb over USB (install, screenshots, screen recordings, taps, logcat), which this cloud session can't reach.

## 12 Nov 2026: first test fixes (android 85c3df7)
- Yves: setup must show for everyone who signs in, new or returning. Every sign-in now resets setup, and existing installs see it once after this update (new key setupDone2). Every card is shown even when its permission is already on: it says "Already on for this phone" with Next, so returning people still see the whole flow. Coming back from Android's settings only moves on for the card the person was sent from.
- Home to History flashed white (the tape card vanished for a frame): Home and the History layer were dropped for one frame before the opening started. Both now stay in place from the same frame as the tab change.
- Recent is stacked by default; Spread out is the person's choice.
- History opened scrolled down: a leftover open row from a Recent card made it scroll (to the wrong row too). It now always opens at the top; only a Recent card scrolls, to the right row.

## 12 Nov 2026: same colours and fonts as the desktop app (android 0924289)
- Yves: keep the mobile app's colours and font style the same as desktop. The Android theme now uses the Mac's Palette (Theme.swift) value for value, light and dark: bg F7FAF7, surface white, sunken EDF3EE, line DFE8E1, ink 0F1A14, muted 4F5F56, accent 14804A (buttons and the mic), accentSoft DDF3E5, accentText 126B3E, hero 0F3D25 for the deep green panels (setup, talk screen, tape, History, plan card), 4ADE80 with 08130C text for buttons on hero panels (as on the Mac's weekly recap). Dark: 09100C, 101913, 16231A, 223127, EEF6F0, 9DB1A4, accent 4ADE80, hero 14532D.
- Fonts stay Geist and Geist Serif (the Mac's own TTFs). Buttons are rounded rectangles in accent (the desktop PrimaryButton), the style pill is the desktop segmented control (sunken tray, the pick raised in white), cards are surface with a hairline border.
- New Appearance setting (Match my phone, Light, Dark), like the desktop.
- Canvas artboard D updated to the same colours.

## 12 Nov 2026: design D built in the app (android d6f6dac, version 0.0.4)
- Yves picked Jetpack Compose for the app's own screens (BOM 2026.04.01, Compose 1.11; 1.12 needs compileSdk 37 and AGP 9.1). The bubble stays plain views. Not built in Claude's workspace (Google Maven is blocked there); Android Studio downloads Compose on the next sync.
- New ui/ package: Theme (palette, Geist and Geist Serif from res/font, springs and tweens that snap when Remove animations is on), Components (style pill with a sliding highlight, dock, mic, word blocks, buttons), SetupScreens, Talk, Home, History, Settings, State, App. MainActivity is now a ComponentActivity with edge-to-edge bars that switch light and dark per screen.
- Sign-in comes before setup (not in D): the same Evergreen screen and white card, email then 6-digit code.
- Setup: the sentence is progress only; cards fly out when the permission is really on (mic prompt, Accessibility settings, battery), checked again on return. Not now moves on without ticking the phrase. "You're set" has the pulsing mic and Skip for now.
- Talk screen: real recording in the app (no live words, since Whisper returns text at the end, so the blocks move with your voice), style pill, Done, Writing, then the result with Try another style (Dictation.restyle), Copy and close, Again. A failed upload is kept for Try again in History.
- Copy and close saves to History, drops the card onto Recent and grows a new tape row; after the first one, setup is marked done.
- History grows out of the tape window with an animated clip; rows open to You said and Sayd wrote with Copy; days grouped; failed card on top.
- Settings: style pill, switch tiles (Strip opens Android's Accessibility settings; Lower other sounds is a new Store.duck setting the bubble now respects), Dictionary, Each app's style, Hidden in, Setup check, plan card (Go Pro opens getsayd.xyz/pricing), Sign out, Test log in debug builds.
- Icons: 22 Hugeicons converted to vector drawables (hi_*.xml); the wordmark as sayd_wordmark.xml.

## 12 Nov 2026: D approved
- Yves approved D, the combined flow, as the design for the Android app's own screens (canvas HR9eVHv4p3TBBrQUhSYzvA, artboard Flow.dc.html). A, B and C stay on the canvas as reference only.
- Next: build D in the Android app, replacing the plain test screens, in this order: setup cards, the first dictation and talk screen, Home, History, Settings.

## 12 Nov 2026: combined flow D built (Yves's answers)
- Yves: after setup, open the talk screen once for a first dictation, then land on Home with it already in Recent; the style pill on Home and in the talk screen; the mic as its own circle to the right of the dock.
- Built as artboard D (Flow.dc.html) on the same canvas: B's cards with A's sentence above as progress only (current phrase white, waiting ones muted, done ones fill mint with a tick, so nothing looks tappable that isn't); B's "You're set" with C's pulsing mic; the flood opens from that mic into the first dictation; Done shows the result with Try another style; Copy and close shrinks the flood into the Home mic, the dictation drops onto the top of Recent ("Your first one is on top") and a new tape row grows; Home is A's tape window, the style pill and B's Recent (spread by default, Stack to fold); A's dock plus the mic circle (mint on the dark History screen); History and Settings are A's.
- Checked by playing it in Chrome. Fixed: the flood started below the mic, Structure's bullet line broke apart, an empty gap under Recent, and the Evergreen mic disappearing on History.

## 12 Nov 2026: Yves's picks from round 2 (combining into one flow)
- A The Tape is the base. Problem Yves found: the outlined phrases in A's setup sentence don't look tappable, so first-time users may miss them.
- Keep from A: the tape window on Home growing into History.
- Keep from B: setup cards that slide out with the next sliding in, then the "You're set" prompt that opens Sayd; Recent on Home that spreads out and stacks.
- Keep from C: the last setup step where tapping the mic goes to Home; the mic on Home flooding the screen into a full-screen talk view with live words, then Done to see the result, copy and close. C's setup statements are the weakest part.
- Next: Claude proposed one combined flow; waiting for Yves's answers before building it.

## 12 Nov 2026: app screens round 2, moving prototypes (waiting on Yves's pick)
- Yves on round 1: good but generic, some icons unclear. Rules from him for the mobile app: Hugeicons for the whole project, lean on Dribbble and Pinterest for something unique rather than a standard mobile app, review each design for usability, accessibility and genericness and change any element or layout that is standard, and real motion (elements grow into each other with visible transitions) that never slows taps or makes the app lag.
- Research: Dribbble (voice assistant shots are almost all glowing orbs, so that look is avoided; bento layouts from Nixtio, Musemind's Sanitas, Joyce), Pinterest (stacked wallet cards, card stacks with tabs, giant expressive type, mood apps), plus round 1's Mobbin references.
- Canvas "Sayd Android app screens" (Design artifact HR9eVHv4p3TBBrQUhSYzvA), three playable phones, each setup, Home, History and Settings, with a review note under each:
  - A The Tape: setup is one sentence ("Let Sayd hear you, type for you and stay ready") where each phrase is a button that grows a panel, fills and ticks. Home: this week's number, a tape window of word blocks that opens into History with a clip-path grow, sliding style pill with a live sample, Try it here that turns into the listening strip and types the result. History: rows of word blocks that unfold into You said and Sayd wrote. Settings: bento tiles where the switch tiles fill Evergreen. Bottom dock with a sliding pill.
  - B The Stack: setup is a fanned deck of three permission cards that fly off. The app is four coloured sheets (Home, History, Styles, Settings) docked as named tabs at the bottom; the tapped one rises. Recent fans out, History and Settings open like a wallet, styles snap side to side, each app's style rolls in place.
  - C Spoken: setup is one big statement per screen with a picture of each step. Home is one sentence with highlighted words you tap (number, app, style that rolls). The mic floods the screen in Evergreen from the button and heard words appear. Settings are sentences whose highlighted words roll to the next choice. Text tabs at the bottom.
- Motion rules used: only transform, opacity and clip-path move (one height change in History rows), 250 to 600 ms, taps are never blocked during motion, prefers-reduced-motion switches it all off. Hidden setup steps leave the tab order; real buttons, radios and switches; text 5:1 or more (muted text #5B6B62 on white, #A7BDB0 on Evergreen; #1F9D57 only for graphics).
- Checked by playing every screen in the canvas in Chrome. Fixed after review: B Settings was a plain list (now wallet groups), B setup heading and card fan, B empty space on Home and Styles, C highlighted words lost their underline, C empty setup screens (pictures added), unclear icons swapped (keyboard icon for text input, alert for failed).

## 12 Nov 2026: design round 1 for the app's own screens (Yves: good but generic)
- Board "sayd-android-app-options.png": three directions, each as Setup (the Accessibility disclosure step), Home, History and Settings. Material 3 pill bottom tabs (Home, History, Settings), Evergreen, Geist and Geist Serif, no gradients or shadows.
- A Checklist: setup is one page of four steps (sign in, mic, bubble with the disclosure, keep running) that ticks off and can be left and resumed. Home: this week's words with a meter, "Bubble is on" health line, default style chips, recent. History: search, failed recordings pinned on top, by day. Settings: three bordered groups (Writing, Bubble, Account) with Check setup.
- B Guided: one step per screen with progress segments and a small picture of the strip (Wispr Flow's onboarding). Home leads with a practice box with the strip under it. History: full cards with Copy, filtered by style. Settings: account card plus rounded groups on grey.
- C Evergreen band: dark brand screen with each permission as a bottom sheet (Apple Notes' dictation prompt). Home: Evergreen band with this week's words as word blocks, three health dots (Bubble, Mic, Background). History: timeline with "You said" next to what Sayd wrote. Settings: flat list with an Evergreen Go Pro card.
- References: Wispr Flow onboarding and home, Slack and How We Feel permission screens, Apple Notes dictation sheet, Jomo stats header, Venmo, X, Insight Timer and Copilot settings (Mobbin). Dribbble searches for dictation and permission onboarding were mostly illustration marketing shots, so Mobbin carried this round.

## 12 Nov 2026: bubble stays on after Android Studio Run (android 24adc02)
- Android Studio's Run force-stops the app, and Android then switches its accessibility service off, so the bubble needed turning on again after every build.
- DevAccess.kt: in debug builds only, when the app holds WRITE_SECURE_SETTINGS (declared in app/src/debug/AndroidManifest.xml, never in release), MainActivity's onResume adds the bubble back to ENABLED_ACCESSIBILITY_SERVICES and logs "dev: bubble turned back on after the build".
- One-time grant per device: `~/Library/Android/sdk/platform-tools/adb shell pm grant com.yveskwameh.sayd android.permission.WRITE_SECURE_SETTINGS` (add `-s <device>` with more than one connected). The grant survives reinstalls from Run but not an uninstall.

## 11 Nov 2026: Hide tucks the strip into a tab (android 0e339a0)
- Yves likes the strip, but once hidden there was no way to bring it back. Hide now tucks it into a small Evergreen mic tab at the right end of the keyboard's top row. Tap the tab: the strip comes back. Press and hold the tab: talking starts straight away (the full strip shows while listening and writing, then it tucks again). Tucked is remembered per app.

## 11 Nov 2026: the keyboard strip, direction C (android a3abe4d, version 0.0.3)
- Design round: board "sayd-android-bubble-options.png" with A The dot, B The edge tab, C The keyboard strip, each idle, listening, writing and done in a chat. References: Aziz Howlader's pill states (Dribbble), Wispr Flow iOS setup bar, docked chat heads, Gboard's suggestion strip, Apple Music and pillowtalk mini-player pills (Mobbin). Claude suggested A; Yves picked C.
- Placement: Android can't push another app's content, so a strip above the keyboard would cover the message box. The strip sits over the keyboard's own top row (Gboard's suggestion row), found through the accessibility window list (TYPE_INPUT_METHOD bounds).
- Idle: white strip, Evergreen mic, style chips (Polish, Instant, Structure, Pidgin; a tap sets this app's style), Hide. Listening: Evergreen strip, cancel, ten word blocks lit mint by the voice level, timer, mint done button. Writing: "Writing in Polish" with three dots. Done: "Polish · 14 words" with Undo for 4 seconds, then idle. No shadows or gradients.
- No on-screen keyboard (hardware keyboard): a draggable Evergreen mic dot does the same.
- Undo: deletes what was typed at the cursor (when it's still right before the cursor), or restores the field's text when it was known. Not offered after a paste into a field that hides its cursor (WhatsApp), so it can never wipe text.
- Icons are vector drawables drawn in the Hugeicons stroke style (mic, check, close, chevron down).

## 11 Nov 2026: writing engine in the bubble (android 2a84510, version 0.0.2)
- TextCleaner.kt (Instant) and Writer.kt (Polish, Structure, Pidgin, and Pidgin laid out like Structure) ported from Windows TextCleaner.cs and Writer.cs, prompts word for word, through /v1/chat (kind rewrite, X-Sayd-Dictation shared with /v1/transcribe so a dictation counts once). The pure-Kotlin parts were compiled and run in Claude's workspace with Gradle's bundled Kotlin compiler.
- Dictation.kt: transcribe, Instant cleanup, then the app's style; a failed style or taste_used falls back to Instant (Structure gets paragraphs) with a toast saying why.
- Account.kt: plan, cloud words and Free's taste of Pro from /v1/me and every reply's usage (the server counts both).
- Store.kt: default style (Polish), each app's own style by package name, Dictionary words (sent as the spelling hint), History (200), one failed recording kept 24 hours on the phone, tucked apps.
- Other sounds lowered while you talk (transient audio focus "may duck"); a network or server failure keeps the recording for Try again.
- MainActivity (plain test screens): Plan, Writing style, Each app's style, Dictionary, Didn't go through, History.
- Not done yet: Google sign-in on Android (needs an Android OAuth client with the app's SHA-1 in Google Cloud), the Dictionary's "heard as" replacements, own style settings, the real design of the app's own screens.

## 11 Nov 2026: Yves's S10e (Samsung, Android 12, API 31)
- Installed from Android Studio over USB (device shows as samsung SM-G970U). Works in WhatsApp and Chrome; text goes in through step 2 (merged into field), as expected on Android 12.
- Bug: the first dictation in an empty WhatsApp box came out as "Message ..." WhatsApp reports its placeholder as the field's text with no hint flag and no cursor position. Fix (5e9a466): merging only runs when the cursor position is known; otherwise Sayd pastes at the real cursor and puts the clipboard back. Yves confirmed it works.
- Claude can't drive the phone or Android Studio (accessibility errors on clicks and menus; Android Studio is click-only). Testing is Yves talking and sending log screenshots.

## 11 Nov 2026: emulator tests (Pixel 9, Android 37 image)
- Android Studio needed "Use JVM 21" (Gradle 8.14.3 can't run on the default JVM 25).
- The mic service started on every tap; every dictation went in through step 1, "typed at cursor". Yves: "transcribed really well".
- Silent recordings at first because the emulator's "Virtual microphone uses host audio input" switch was off (it resets every time the emulator starts). Fix (79ce82c): a silent recording is never sent.

## 11 Nov 2026: bubble test app (android aa8773a)
- Branch `android` (from main, only android/ added, made with a temporary index so the folder stays on landing-page). Author yveskwameh, no Claude attribution. Not pushed.
- android/: Kotlin, plain Android views, no libraries. applicationId and namespace com.yveskwameh.sayd, minSdk 29 (Android 10), target and compile 36, AGP 8.13.0, Kotlin 2.2.20, Gradle 8.14.3 (wrapper properties only; Android Studio downloads Gradle and builds).
- BubbleService (accessibility service, flagInputMethodEditor), MicService (foreground service, type microphone), Recorder (16 kHz WAV), Api (https://api.getsayd.xyz, email code sign-in), Inserter (1 commitText at the cursor on Android 13+, 2 merge when the cursor is known, 3 paste with the clipboard put back, 4 clipboard with a toast; password fields straight to the clipboard).
