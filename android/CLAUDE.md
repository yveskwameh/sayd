# Sayd for Android: brief for Claude Code

Read this whole file before doing anything. It is the handoff from the claude.ai session that built the Android app so far (11 and 12 Nov 2026). You are picking up where it stopped. Your main new ability: you run on Yves's Mac, so you can build, install and test on his phone over USB with `adb`. The cloud session could not.

## 1. What Sayd is

Sayd is Yves Kwameh's AI dictation app (getsayd.xyz): hold a key or tap a mic, talk, and Sayd types clean text into any app. It ships on Mac (Swift, `Sayd/`) and Windows (C#/WinUI, `windows/`), with a Cloudflare Worker backend (`backend/`) and an Astro website (`web/`). This folder, `android/`, is the Android app: first a **keyboard strip** (an accessibility "bubble" that sits on top of whatever keyboard you use), then the app's own screens (setup, Home, History, Settings, a full-screen talk view). A Sayd Keyboard (IME) and an iPhone app come later.

## 2. Where everything is

All paths are on Yves's Mac. Note the folder name is spelled **Porjects**.

| What | Where |
|---|---|
| Repo root (website, Mac, Windows, backend; stays on `landing-page`) | `~/Documents/Porjects/sayd` |
| Android working folder: a git worktree of the same repo, on the `android` branch | `~/Documents/Porjects/sayd-android` |
| Android project (start Claude Code here and open this in Android Studio) | `~/Documents/Porjects/sayd-android/android` |
| Publish an update (direct build) | `android/scripts/publish-android-update.sh`, to Cloudflare R2 (download.getsayd.xyz/android) |
| App code | `android/app/src/main/java/com/yveskwameh/sayd/` |
| App screens (Jetpack Compose) | `android/app/src/main/java/com/yveskwameh/sayd/ui/` |
| Icons (Hugeicons as vector drawables, `hi_*.xml`) and the wordmark (`sayd_wordmark.xml`) | `android/app/src/main/res/drawable/` |
| Fonts (Geist, Geist Serif, from the Mac app) | `android/app/src/main/res/font/` |
| Accessibility service config | `android/app/src/main/res/xml/sayd_bubble.xml` |
| Debug-only manifest (WRITE_SECURE_SETTINGS) | `android/app/src/debug/AndroidManifest.xml` |
| Build log: every decision, bug and fix so far, newest first. **Read it.** | `android/docs/sayd-android-build-log.md` |
| Approved design D, playable prototype source (HTML/CSS/JS; read it for exact colours, sizes, timings) | `android/docs/design/D-combined-flow.source.html` (and the built `.dc.html`) |
| Earlier design boards (history only): strip options (C was picked), round 1 app screens (rejected as generic) | `android/docs/design/*.png` |
| Live design canvas (Yves opens it in claude.ai; you can't) | https://claude.ai/artifact/HR9eVHv4p3TBBrQUhSYzvA, artboard "D · Combined flow" |
| Desktop colours, the source of truth for Android colours | `Sayd/Theme.swift` (enum `Palette`) |
| Desktop components to match (buttons, segmented control, waveform) | `Sayd/Components.swift`, `Sayd/OverlayController.swift` (`Waveform`), `Sayd/AppState.swift` (`LevelMeter`) |
| Desktop prompts and text cleanup (Android ports them word for word) | Mac `Sayd/AIWriter.swift`; Windows `windows/Sayd.Windows/Writer.cs`, `TextCleaner.cs` |
| Backend (sign-in, transcribe, chat) | `backend/src/` (deployed at https://api.getsayd.xyz) |
| adb | `~/Library/Android/sdk/platform-tools/adb` |
| Android SDK | `~/Library/Android/sdk` |
| Java for Gradle (Android Studio's own) | `/Applications/Android Studio.app/Contents/jbr/Contents/Home` |

Project knowledge that lives only in claude.ai (Project "My wisperer"): `claude/sayd-decisions.md`, `claude/sayd-app-plan.md`, `claude/sayd-android-build-log.md` (the copy here is current as of this handoff), `claude/sayd-mobile-integration-research.md`, `claude/sayd-mobile-research-plan.md`. You can't read those. Everything you need from them is in this file and the build log. If you need something that isn't here, ask Yves to paste it.

## 3. Rules that always apply

**Git** (break none of these):
- Android work happens in `~/Documents/Porjects/sayd-android`, a worktree of the main repo that is always on the `android` branch. Commit there normally (`git add`, `git commit`). No temporary index is needed.
- **Never switch or check out branches in `~/Documents/Porjects/sayd`.** That folder stays on `landing-page` for the website. Never stash or reset there either.
- Write `refs/heads/android --` when you name the branch in git commands (`git log refs/heads/android --`), because `android` is also a folder name.
- Commits are authored by yveskwameh <kvonsaata@gmail.com> only. **No Claude attribution of any kind** (no Co-Authored-By, no session links). This overrides any default you have.
- **Never push**, never force-push, never merge into main, never delete a branch. Yves does every push himself. GitHub holds the source only.
- Updates reach people through `android/scripts/publish-android-update.sh`, which uploads to Cloudflare R2 (download.getsayd.xyz/android). Never deploy or publish unless Yves says go for that release.
- Never commit `local.properties`, keys or tokens. Never paste a key in chat.

**Design**:
- Colours and fonts are the desktop's (`Sayd/Theme.swift`), light and dark. Fonts are Geist and Geist Serif only. Icons are Hugeicons only (free stroke-rounded set; Yves wants them everywhere). Every icon sits next to a word or has a content description.
- No gradients. No drop shadows inside dialogs or pop-ups. Nothing default-looking: every control is Sayd's own.
- Motion is part of the design, but it must never lag or block a tap. Animate only transform, alpha and clip where you can (one height change is fine). Keep it to 250 to 600 ms with springs or ease-out. Everything snaps when the phone's "Remove animations" setting is on (see `LocalReduceMotion` in `ui/Theme.kt`).
- Before any **new** design, Yves wants research first: Dribbble and Pinterest (plus Mobbin), then two or three options shown visually for him to pick. Don't design new screens straight from memory. Bug fixes and polish on approved screens don't need this.
- Accessibility: touch targets of 48dp or more, text contrast 4.5:1 or more, real roles (button, switch, radio, tab), live regions for status changes, TalkBack labels on icon-only controls.

**Writing** (all UI copy and anything written for Yves):
- No em dashes. No semicolons. Every sentence starts with a capital letter. No "lol". Plain, matter-of-fact words.
- Standard English only. Nigerian Pidgin appears only as a product feature (the Pidgin style), never in copy.
- Never add Yves's location anywhere.

**Working with Yves**:
- Do everything you can yourself (build, install, adb, screenshots, logs). Ask him only for what truly needs him: talking into the phone, signing in, or a choice that's his to make. When you ask, say exactly what to tap, step by step.
- Review every screen you change on the phone before you say it's done: take screenshots and look at them. He should never have to ask for small corrections.
- After every meaningful change or finding, add a dated entry at the top of `android/docs/sayd-android-build-log.md` (newest first, same style as the entries there), then commit. Yves copies it back to the claude.ai project.

## 4. Build, install, run

The Gradle wrapper (`gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar`) is committed. Build from the Android project folder:
```
cd ~/Documents/Porjects/sayd-android/android
export JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home   # Android Studio's own JBR is Java 25 now, too new for Gradle 8.14.3
export ADB=~/Library/Android/sdk/platform-tools/adb
./gradlew :app:installDirectDebug                # build and install on the connected phone (the direct build; :app:installPlayDebug for the Play build)
# ./gradlew :app:assembleDebug                    # build both debug APKs without installing
$ADB shell am start -n com.yveskwameh.sayd/.MainActivity
```
Versions: AGP 8.13.0, Kotlin 2.2.20 (with the Compose compiler plugin), Gradle 8.14.3 on JVM 21 (Gradle 8.14.3 can't run on JVM 25), compileSdk and targetSdk 36, minSdk 29, Compose BOM 2026.04.01 (Compose 1.11; 1.12 needs compileSdk 37 and AGP 9.1). If Gradle fails on Android Studio's JVM, check `java -version` and point JAVA_HOME at a JDK 21.

Yves can also press Run in Android Studio. Both install the same debug build.

## 5. Testing on the phone

**Devices**: Yves's Samsung Galaxy S10e (SM-G970U, Android 12, API 31), plugged in over USB with USB debugging on. There's also an emulator, a Pixel 9 image on Android 37. Its microphone works only after the extended controls switch "Virtual microphone uses host audio input" is turned on, and that switch resets every launch. `$ADB devices` lists what's connected. Add `-s <serial>` when more than one shows.

**One-time grant** (keeps the strip switched on after each install from Android Studio, which force-stops the app):
```
$ADB shell pm grant com.yveskwameh.sayd android.permission.WRITE_SECURE_SETTINGS
```
This has to be redone after an uninstall. You can also switch the strip on directly in debug builds:
```
$ADB shell settings put secure enabled_accessibility_services com.yveskwameh.sayd/com.yveskwameh.sayd.BubbleService
$ADB shell settings put secure accessibility_enabled 1
```

**Your tools**:
- Screenshot: `$ADB exec-out screencap -p > /tmp/s.png`, then read the PNG to look at it.
- Find what to tap: `$ADB shell uiautomator dump /sdcard/ui.xml && $ADB pull /sdcard/ui.xml /tmp/ui.xml` gives bounds for every element. Compose content descriptions and text appear there.
- Tap and swipe: `$ADB shell input tap X Y`, `$ADB shell input swipe X1 Y1 X2 Y2 300`. Back is `$ADB shell input keyevent 4`.
- Type text: `$ADB shell input text "hello%sthere"` (`%s` is a space).
- Logs: `$ADB logcat -s Sayd:I` (the app logs every step under the tag Sayd). Settings › Test log shows the same log in debug builds.
- Animations: you can't watch video directly. Record with `$ADB shell screenrecord --time-limit 6 /sdcard/r.mp4 && $ADB pull /sdcard/r.mp4 /tmp/r.mp4`, then pull frames to look at with `ffmpeg -i /tmp/r.mp4 -vf fps=15 /tmp/f_%03d.png` (install with `brew install ffmpeg` if it's missing). Check every frame of a transition for flashes, jumps or blank frames.
- Light and dark: `$ADB shell cmd uimode night yes|no`, or the in-app Appearance setting.
- Font scale: `$ADB shell settings put system font_scale 1.3` (set it back to 1.0 afterwards).
- Reduced motion: `$ADB shell settings put global animator_duration_scale 0` (set it back to 1).

**What needs Yves**: talking. Dictation needs a real voice, and you can't play audio into the phone's mic. When a test needs speech, tell him exactly what to tap and say, then read the logs and screenshots yourself. Signing in needs his email code too.

## 6. How the app works (code map)

Engine (shared by the strip and the app screens):
- `Api.kt`: backend calls to https://api.getsayd.xyz.
  - Sign-in: `/v1/auth/email/start` and `/v1/auth/email/verify` (returns a token).
  - Account: `/v1/me` gives the plan and usage, including words and the Pro taste (words, limit, left).
  - Speech: `/v1/transcribe` takes a multipart `file` field holding a 16 kHz WAV.
  - Writing styles: `/v1/chat` takes `{instructions, prompt, maxTokens, kind: "rewrite"}`.
  - Headers: Authorization Bearer, X-Sayd-Version (`android-0.0.4`), X-Sayd-Device, X-Sayd-Dictation.
  - Errors: `weekly_limit` (402), `taste_used` (403), `signed_out` (401).
- `Account.kt`: the plan, the 4,000 free cloud words a week, and the weekly 1,000-word taste of Pro styles.
- `Store.kt`: everything kept on the phone (SharedPreferences "sayd"):
  - sign-in token and email
  - default style and each app's own style
  - Dictionary, History (200 entries)
  - tucked apps
  - setup done (`setupDone2`), Lower other sounds (`duck`), Appearance
- `Recordings.kt` (3 Dec 2026): every recording is written to a file on the phone while the person talks (filesDir/recordings: <id>.wav, <id>.m4a once squeezed, <id>.json). Long ones go to the server in pieces of about 3 minutes cut at pauses, so there's no length limit (the server takes 12 MB a request). Every failure keeps its recording until it's tried again or deleted; one cut off by a crash or Android closing Sayd is kept as failed on the next start (tidy). Ones that went through are squeezed to AAC and kept 30 days by default (Settings › AI and privacy › Recordings: 7 days, 30 days, Always, Failed only), with play and Download (Downloads/Sayd) in History.
- `Recorder.kt`: 16 kHz mono recording, straight into a Recordings.Sink. It also measures:
  - `level`, the loudest sample, used by the strip
  - `voice`, RMS in dB scaled like the Mac (-50 dB is 0, -10 dB is 1), 25 readings a second
  - `waveLevels(n)`, the last readings, used by the voice wave
- `TextCleaner.kt` (Instant) and `Writer.kt` (Polish, Structure, Pidgin): ported word for word from Windows. Keep them identical to desktop.
- `Dictation.kt`: `run` does transcribe, then Instant cleanup, then the chosen style, falling back to Instant if the style fails. `restyle` rewrites the same words in another style.
- `Inserter.kt`: puts text into another app's field, trying in order:
  1. Type at the cursor (Android 13 and up).
  2. Merge into the field's text, but only when the cursor position is known.
  3. Paste, then put the clipboard back.
  4. Leave it on the clipboard and show a toast.
- `BubbleService.kt`: the keyboard strip.
  - It is an accessibility service, positioned over the keyboard's top row (found through `getWindows()`).
  - States: idle, recording, working, done with Undo.
  - Hide tucks it into a small mic tab, remembered per app.
  - With no on-screen keyboard it shows a draggable dot instead.
- `MicService.kt` (a foreground microphone service for the strip), `DevAccess.kt` (debug-only re-enable after a Run), `Log.kt` (`SaydLog`).

App screens (design D, approved by Yves on 12 Nov 2026), in `ui/`:
- `Theme.kt`: `SaydColors` light and dark (the desktop palette), fonts, `springy()` and `smooth()` motion specs, `tap()` press modifier, `Txt`, `Label`, `Hi` (icon).
- `Components.kt`: `PrimaryButton` (desktop-style rounded rectangle in accent), `Segmented` and `StylePill` (desktop segmented control), `Dock`, `MicButton`, `WordRow`, `surfaceCard`.
- `State.kt`: `SaydState` (screen, tab, permissions, history, talk state), `Talk` states, `blocksFor()`.
- `SetupScreens.kt`: sign-in (email code), then setup.
  - The sentence "Let Sayd hear you, type for you and stay ready" shows progress only. It is not buttons. Yves found phrases styled like buttons confusing.
  - A deck of three cards (microphone, Accessibility with Google Play's required disclosure, battery). Each card flies out when its permission is really on.
  - Cards whose permission is already on say "Already on for this phone" with Next.
  - Then "You're set" with a pulsing mic.
- `Talk.kt`: `Flood`, the full-screen talk view.
  - It opens as a circle from the mic and closes back into the Home mic.
  - Listening shows `VoiceWave`, the style pill and Cancel or Done.
  - Then Writing, then the result: words appear one by one, with Try another style, Copy and close, and Again.
  - `Problem` covers errors.
- `Home.kt`:
  - This week's words.
  - The tape window: Evergreen word blocks. Tapping it grows it into History.
  - The style pill.
  - The Recent stack, stacked by default with "Spread out".
  - A dictation that just landed drops onto the stack.
- `History.kt`: `HistoryLayer` grows from the tape window's bounds to full screen with an animated clip. Rows open to "You said" and "Sayd wrote", with Copy. Days are grouped. A failed recording shows on top with Try again.
- `Settings.kt`: tiles for:
  - the default style
  - Strip on keyboard (opens Android's Accessibility settings) and Lower other sounds
  - Dictionary, Each app's style, Hidden in, Setup check
  - Appearance (Match my phone, Light, Dark)
  - the plan card (Go Pro opens getsayd.xyz/pricing) and Sign out
  - Test log (debug builds only)

  `DetailScreen` holds the pages behind the tiles.
- `App.kt`: `SaydApp` (screen switching, recording and dictation logic, the back button, toasts), `MainScreens` (Home, History, Settings, dock and mic).
- `MainActivity.kt`: a `ComponentActivity` with edge-to-edge bars. It implements `Host` (mic prompt, settings pages, browser, bar colours). On resume it re-reads the phone.

The first dictation after setup: the flood grows from the big mic, the result appears, then Copy and close lands on Home with the dictation on top of Recent and a new tape row. That's when setup is marked done. Every sign-in resets setup.

## 7. Where we are (12 Nov 2026, about 02:15 Lagos time)

Latest commit on `android`: `9451f32` (voice wave). The commits before it, newest first:
- `85c3df7`: Yves's first-test fixes:
  - setup on every sign-in
  - no white flash from Home to History
  - Recent stacked by default
  - History opens at the top
- `67fb6a8`: renamed `setMode` to `pickMode` after a JVM name clash.
- `0924289`: desktop colours and fonts.
- `d6f6dac`: design D in Compose.

The code since `67fb6a8` has **not been compiled yet**. Yves built `0924289` and got only the `setMode` clash, which is fixed.

## 8. Your first job: build and test everything

1. Make the Gradle wrapper (section 4) and build. Fix any compile errors (Compose API names, imports, generics). Commit.
2. Install on the S10e and run through this list. Screenshot every step and look at it. Record and frame-check every transition. Fix what's wrong. Log and commit as you go.
   - **Setup**:
     - Sign in shows when signed out.
     - After an update, a signed-in phone still sees setup once.
     - Each card's permission really works (mic prompt, Accessibility settings and coming back, battery).
     - Cards already on say "Already on for this phone".
     - Each phrase fills and ticks.
     - "You're set" with the pulsing mic. Skip for now works.
   - **First dictation** (needs Yves to talk):
     - The flood grows from the big mic.
     - The voice wave moves with his voice.
     - Done, Writing, then the result.
     - Try another style works.
     - Copy and close shrinks into the Home mic, the new card drops onto Recent and a tape row grows. The text is on the clipboard.
   - **Home**:
     - Numbers are right.
     - The tape window shows real dictations.
     - The style pill slides and saves.
     - Recent starts stacked and spreads out. Tapping a card opens that row in History.
   - **Home to History**:
     - The tape card grows to full screen with no white or blank frame. Yves saw a white flash before the last fix, so check this frame by frame.
     - History opens at the top. Back and the dock shrink it into the tape.
   - **History**: rows open and close, Copy works, a failed recording can be retried and deleted.
   - **Settings**: every tile, both switch tiles, detail pages, Appearance (light and dark, check contrast), Sign out returns to sign-in.
   - **Back button**: closes the talk screen, then detail pages, then goes back to Home.
   - **Strip in other apps** still works: WhatsApp, Chrome, Gmail. Use the S10e logs: `insert:` lines show which way text went in. Lower other sounds on and off.
   - **Display settings**: font scale 1.3, reduced motion, dark mode. Nothing clipped or overlapping, nothing laggy (watch for skipped frames: `$ADB logcat | grep Choreographer`).
3. Report to Yves in plain words: what works, what you fixed, what still needs him.

## 9. What comes after (ask Yves before starting any of these)

- The voice wave in the keyboard strip too (offered, not decided).
- Phone-brand battery setup (Samsung, Tecno, Infinix, Xiaomi, Pixel; see dontkillmyapp.com) and a health card that shows what's off and fixes it in one tap.
- Google sign-in on Android. This needs an Android OAuth client with the app's SHA-1 in Google Cloud, which Yves creates.
- The Play Store path: the Accessibility declaration, the prominent disclosure video, the listing.
- The Sayd Keyboard (IME) and Sayd as the voice key in other keyboards (SwiftKey, Grammarly, not Gboard).
- iOS: a Sayd Keyboard plus "Sayd sessions" started in the app, Live Activity, Action Button.

## 10. Open items (don't drop these; tick them off in the build log when done)

Google Play (set up 18 Nov 2026): developer account "Yves Kwameh" (kvonsaata@gmail.com, personal account, ID 7492370898720952253), app ID 4972757675227220182, package com.yveskwameh.sayd. Internal testing track 4700583435898386230, join link https://play.google.com/apps/internaltest/4700583435898386230, tester list "Sayd testers" (kvonsaata@gmail.com). Play App Signing on: app signing key SHA-1 0A:52:EF:C3:25:2C:4E:84:5D:2C:99:A0:F8:F8:24:1A:8E:C3:A1:F9, upload key SHA-1 B5:7A:17:E3:9B:2D:A0:7D:E5:71:B9:E0:15:F5:A8:C2:10:F1:E6:4C, debug key SHA-1 B0:D2:56:4E:5C:58:0B:E9:63:84:10:63:77:9E:05:FA:1A:1B:F0:A5. Every Play release: a new bundle with a higher build number (`./gradlew :app:bundlePlayRelease -PsaydVersionCode=N -PsaydVersionName=X.Y.Z`), Yves uploads it (the file is too big for Claude's browser upload), Yves approves before Save and publish. Latest on internal testing: 0.1.9 (build 19), published 18 Nov 2026. The next build is 20.

- [ ] Play warning 1 (0.1.7): "There is no deobfuscation file associated with this App Bundle." Fix when R8 shrinking is turned on (isMinifyEnabled = true in the release build type, with keep rules, tested on the phone): AGP then puts mapping.txt in the bundle and Play reads it. Until then there is nothing to deobfuscate.
- [ ] Play warning 2 (0.1.7): "This App Bundle contains native code, and you've not uploaded debug symbols." Fix: in app/build.gradle.kts defaultConfig, `ndk { debugSymbolLevel = "SYMBOL_TABLE" }` (or "FULL"), rebuild the bundle and check the warning is gone. The native code comes from libraries (Sentry and Play services).
- [ ] Google sign-in on the Play build: Yves creates the Android OAuth client "Sayd Android Play" in Google Cloud (project 6285970191), package com.yveskwameh.sayd, SHA-1 0A:52:EF:C3:25:2C:4E:84:5D:2C:99:A0:F8:F8:24:1A:8E:C3:A1:F9.
- [ ] Play app content before closed testing or production (answers in docs/play-console-draft.md): privacy policy with the Android lines (docs/privacy-android-draft.md) live on getsayd.xyz/privacy, ads, app access (a review account the backend lets sign in without an emailed code), content rating, target audience 18+, Data safety, the delete-account page link, Accessibility API declaration with the disclosure video (needs Yves's voice), microphone foreground service declaration, store listing (name, descriptions, icon, screenshots). Until setup is complete, testers see the temporary name "com.yveskwameh.sayd (unreviewed)".
- [ ] Personal Play account: production needs a closed test with at least 12 testers for 14 days in a row first. Run the tester round as a closed test.
- [ ] Buying Pro in the Play build (Google Play Billing, or Google's alternative billing where allowed) before a public release. The Play build has no Go Pro button today.
- Android ships only through Google Play (Yves, 18 Nov 2026). The direct (website) build isn't published any more; its flavor and updater stay in the code, unused, until someone decides to remove them.
- [x] (18 Nov 2026, done by Yves) Google Cloud clients for Android: keep only Sayd Android (Web) (6285970191-2l6j96cms0gehn6dm64quurdipu26vo5, in BuildConfig.GOOGLE_WEB_CLIENT_ID and the backend's GOOGLE_CLIENT_IDS) and Sayd Android Play (app signing SHA-1 above). Delete Sayd Android direct and Sayd Android debug. Debug builds then sign in with the email code only; to test Google sign-in on a debug build again, make a new Android client with the debug SHA-1.
