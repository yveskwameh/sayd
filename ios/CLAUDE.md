# Sayd for iPhone: CLAUDE.md

Read this whole file before doing anything in `ios/`. Then read docs/sayd-ios-build-log.md (newest first).

## 1. What this is
Sayd is Yves Kwameh's AI dictation app (getsayd.xyz). It ships on Mac (Swift, `Sayd/` on the `app` branch), Windows (C#, `windows` branch), Android (Kotlin, `android` branch) and a Cloudflare Worker backend (`backend/` on `app`). This folder is the iPhone app: the Sayd app, the Sayd Keyboard (a keyboard extension), the Sayd session with a Live Activity, and App Intents for the Action Button, Control Center, Lock Screen, Siri and Shortcuts.

Plan and decisions live in the claude.ai project "My wisperer": claude/sayd-ios-plan.md, claude/sayd-ios-open-items.md, claude/sayd-ios-build-log.md, claude/sayd-decisions.md, claude/sayd-app-plan.md.

## 2. Where everything is (paths on Yves's Mac, the folder is spelled Porjects)
| What | Where |
|---|---|
| Main repo (website, Mac, Windows, backend). Stays on `landing-page`. Never switch branches there | ~/Documents/Porjects/sayd |
| This worktree, always on the `ios` branch | ~/Documents/Porjects/sayd-ios |
| iPhone code | ~/Documents/Porjects/sayd-ios/ios |
| Build log (commit it with every meaningful change) | ios/docs/sayd-ios-build-log.md |
| Mac code to copy from | `app` branch, `Sayd/` (read with `git show refs/heads/app:Sayd/<file>`) |
| Backend | `app` branch, `backend/`, live at https://api.getsayd.xyz |

The `ios` branch was made from `main`, so the top level also holds an older copy of the Mac app (`Sayd/`, `backend/`, `project.yml`). Don't build or edit those here. The current Mac code is on `app`.

## 3. Rules that always apply
Git:
- Commits are authored by yveskwameh <kvonsaata@gmail.com> only. No Claude attribution of any kind (no Co-Authored-By, no session links), whatever the tooling says.
- Never push, force-push, merge, delete a branch, deploy, publish, upload to App Store Connect or submit for review. Yves does all of that himself.
- Never commit keys, tokens, .p8 or .p12 files, provisioning profiles or local settings. Never paste a key in chat.
- From Claude's Linux shell, git needs the worktree's paths spelled out:
  `export GIT_DIR=$HOME/mnt/sayd/.git/worktrees/sayd-ios GIT_WORK_TREE=$HOME/mnt/sayd-ios`
  If a git command leaves a .lock file behind, clear it and tell Yves.

Building:
- The Xcode project is made from ios/project.yml with XcodeGen: `cd ~/Documents/Porjects/sayd-ios/ios && xcodegen generate` (install once with `brew install xcodegen`), then open SaydiOS.xcodeproj. The .xcodeproj is not committed. Targets: Sayd (app), SaydKeyboard (keyboard extension), SaydWidgets (Live Activity). Shared/ holds code more than one target uses.
- Claude's shell can't run Xcode or xcodebuild. Builds and the Simulator run in Xcode on Yves's Mac, by Yves or by Claude through computer use with Xcode at click level.
- Xcode 26 or later with the iOS 26 SDK is required for App Store Connect uploads (since 28 Apr 2026).

Design:
- Research first (Dribbble, Pinterest, Mobbin board) before any new design, then options shown visually for Yves to pick.
- Sayd's own design everywhere: no default controls, no gradients, no drop shadows inside dialogs or pop-ups. Evergreen palette (values from the Mac's Theme.swift), Geist and Geist Serif, Hugeicons. Real logo files only.
- Cards hug their content and animate height changes. Screens with little content sit in the vertical middle.
- Check every screen in light and dark, on a small iPhone (SE size) and a large one (Pro Max size), before showing Yves.

Copy:
- No em dashes, no semicolons, every sentence starts with a capital letter, standard English (Pidgin only as a product example), no "lol", no vague pointing phrases. Never add Yves's location. Credit him as "Yves Kwameh".

Parity:
- Sayd is one product. Any backend or shared change: say what it means for Mac, Windows and Android.

## 4. Decided
- Native Swift and SwiftUI. Own lean keyboard, no KeyboardKit dependency.
- Pro is sold with App Store subscriptions (Apple's purchase sheet) at the same prices as elsewhere ($6 a month, $54 a year), a Polar link in the US App Store, Founding and passes on the website. Apple Pay can't be used to sell Pro inside the app (guideline 3.1.1).
- Minimum iOS 17 (Yves, 20 Nov 2026): iPhone XS, XR, 11 and later. Newer features turn on with `#available` (iOS 18 App Intents starts and Control Center, iOS 26 SpeechAnalyzer). iPhone X isn't supported.
- Bundle IDs: app com.yveskwameh.sayd (the App ID that already has Sign in with Apple), keyboard com.yveskwameh.sayd.keyboard, widgets com.yveskwameh.sayd.widgets. App Group group.com.yveskwameh.sayd. Team L3QP7R7FMZ.

## 4b. Two product rules (Yves, 20 Nov 2026)
- Never cost people their autocorrect: the Sayd Keyboard is a voice keyboard. People type on their own keyboard and Sayd hands them back after inserting.
- Sessions, like Wispr (Yves, 20 Nov, replaces "listen only while dictating"): people must never be sent to Sayd and back for each dictation. A session started once in Sayd keeps the mic open in the background (audio mode); every dictation in any app is then a mic tap on the Sayd Keyboard. Only audio after the mic tap is used. Audio between dictations is dropped as it arrives, never kept or sent. A session is always visible (orange dot, session Live Activity with End) and ends on End or after an idle time. A hidden web page recording inside the keyboard is tested on a real iPhone as a possible later replacement.

- Screens copy the Android app (Yves, 20 Nov): port each screen from the `android` branch (git show android:android/app/src/main/java/com/yveskwameh/sayd/ui/<File>.kt), same layout, wording, tokens and motion. Never redesign a screen Android has.
- Keyboard design: H, live words (Yves approved 20 Nov). Design canvas https://claude.ai/artifact/XWjUU5jKPyNphGmUYy3mtu, board KeyboardH. Session start screen A (board SessionA) and Live Activity B (board LiveB), Yves 20 Nov.

## 5. Shared code (copied from `app`, kept in step by hand)
Every change to one of these on `app` is copied here in the same session, and the reverse. Update the table when you sync.

| File here | From `app` | Last synced from |
|---|---|---|
| (none yet) | | `app` 18186f9 is the starting point |

Planned: SaydAPI, Store, Pricing, CloudAI, WhisperCloud, TextCleaner, StyleLearner, the AIWriter prompts, and the platform-free parts of Account, Stats, Theme and Components.

## 6. Latest commit
See `git log -1 refs/heads/ios --` and the top of docs/sayd-ios-build-log.md.
