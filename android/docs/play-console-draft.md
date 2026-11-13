# Google Play Console: answers for Sayd (draft for Yves, 13 Nov 2026)

What to type into Play Console, section by section, for the first internal test. Everything here matches what the Play build does today (android branch, 0.1.3 build 13). Change anything you want before you paste it.

The file to upload: `android/app/build/outputs/bundle/playRelease/app-play-release.aab` (signed with your upload key, SHA-256 `01:CD:92:4F…`). I rebuild it with a new build number each time.

## 1. Create the app

- App name: **Sayd**
- Default language: English (United Kingdom) or (United States), your choice. The app's copy is standard English either way.
- App or game: **App**
- Free or paid: **Free** (Pro is an account plan, not a Play purchase, for now)
- Accept the declarations (Developer Program Policies, US export laws).

## 2. App signing

Choose **Play App Signing** (Google's default). Google keeps the key that signs what people install, and you upload with your upload key. Keep your upload key and its backup either way: it's also the key for the website download.

## 3. App content (Policy › App content)

**Privacy policy**: `https://getsayd.xyz/privacy`. The Android lines (android/docs/privacy-android-draft.md) need to be on the page before the first review, because the page has to describe what the Android app does.

**Ads**: No, the app has no ads.

**App access**: All functionality needs a Sayd account. Play's reviewers must be able to sign in, and Sayd signs in with a code sent by email. Google's reviewers expect either a test account they can use or a fixed code. **This needs a backend change**: a review account (for example review@getsayd.xyz) whose code is always the same, or that skips the code. Until then, write in the instructions: "Sign in with any email address you can read. Sayd emails a 6-digit code." That may be accepted for internal testing (it gets little review), but expect it to be asked for before a public release.

**Content rating** (IARC questionnaire): Category **Utility, Productivity, Communication or Other**. Answer No to violence, sexual content, language, controlled substances, gambling. "Does the app let users interact or exchange content?": **No** (dictations go only into the person's own apps). "Shares the user's location": No. "Allows purchases": No (no Play purchases). Expected rating: Everyone / PEGI 3.

**Target audience**: **18 and over**. Choosing anything younger brings in Play's Families rules. Sayd isn't made for children.

**News app**: No. **Government app**: No. **Financial features**: none. **Health**: none.

**Data safety**: see section 4.

**Permissions declarations**: see section 5.

## 4. Data safety

Does your app collect or share any of the required user data types? **Yes**
Is all of the user data collected by your app encrypted in transit? **Yes** (everything goes over HTTPS)
Which account creation methods does your app support? **Username and other authentication** (email with a one-time code)
Delete account URL: needs a page that explains how to delete an account. Simplest: a short section on the privacy page with its own link, such as `https://getsayd.xyz/privacy#delete`, saying "In Sayd: Settings, Plan and account, Delete account. Or email hello@getsayd.xyz from your account's email address." I can draft it.
Can users request that some data is deleted without deleting the account? **Yes** (History, Dictionary and settings live on the phone and can be cleared in the app).

Data types, one by one. "Shared" means given to a third party for its own use. Providers that process data for Sayd (hosting, speech, email, crash reports) don't count as sharing in Play's rules, so everything below is **not shared**.

| Data type | Collected | Processed only in passing (ephemeral) | Required or optional | Why |
|---|---|---|---|---|
| Personal info › Email address | Yes | No | Required | Account management, App functionality |
| Audio › Voice or sound recordings | Yes | **Yes** (turned into text and not kept) | Required | App functionality |
| App activity › Other user-generated content (the text Sayd rewrites in your style) | Yes | **Yes** | Required | App functionality |
| App activity › App interactions (counts of cloud requests and words, for the weekly limit) | Yes | No | Required | App functionality |
| App info and performance › Crash logs | Yes | No | **Optional** (Settings, AI and privacy, Share crash reports) | Analytics |
| App info and performance › Diagnostics (Sayd and Android version, phone model with a crash) | Yes | No | Optional | Analytics |

Everything else: **not collected**. That covers name, phone number, location, contacts, photos, files, calendar, messages, web history, installed apps, device IDs and financial info. The app names in History (such as "WhatsApp") stay on the phone, so they're not "collected".

## 5. Permissions declarations

### Accessibility API

Play asks why an app that isn't an accessibility tool uses the Accessibility API. Sayd isn't one (it doesn't set isAccessibilityTool), so it needs this declaration, the in-app disclosure (setup's typing card, already there) and a video.

- Core functionality: **Voice typing in other apps**
- Description (what you type in):
  > Sayd is a voice dictation app. Its Accessibility service puts a small mic on top of the on-screen keyboard in any app. When the person taps it and talks, Sayd turns their speech into text and types it into the text box they are in. The service is used to (1) see which text box has focus and which app it belongs to, so the mic appears only when typing and each app can keep its own writing style, (2) see where the buttons around that text box are, so the mic never covers them, and (3) type the dictated text at the cursor. It does not read the rest of the screen, doesn't keep what the person types, and sends none of this off the phone. Before the service is turned on, Sayd shows a disclosure screen that explains this and asks the person to agree.
- Video: a short recording on the phone showing the disclosure card, the person tapping "Agree and turn on", Android's Accessibility setting, then the mic on the keyboard in a chat app typing a dictation. I record it from the S10e (it needs your voice for the dictation part). Upload it to YouTube as unlisted, or Google Drive with link sharing, and paste the link.

### Foreground service (microphone)

Apps that run a microphone foreground service must say why.

- Type: **Microphone**
- Task: "Recording the person's voice while they dictate from the mic on their keyboard, so recording continues while they talk in another app. It starts only when they tap the mic and stops when they finish."
- Impact if deferred or interrupted: "The dictation would be cut off mid-sentence."
- Video: the same recording as above works: tap the mic in a chat app, talk, Sayd's notification shows while recording, the text appears.

### Not needed in the Play build

The Play build has no "Install apps" permission (the website build's updater) and no battery "Allow" box (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`). Google Play limits that one to a few kinds of app, so the Play build sends people to App info, Battery, Unrestricted instead. Checked on the emulator 13 Nov 2026.

## 6. Payments

The Play build has no Go Pro button: Google Play doesn't allow sending people to a web checkout. Pro bought on getsayd.xyz still works when the person signs in, because Pro belongs to the account. Before a public release you'll want a way to buy Pro inside the Play build: Google Play Billing, or Google's alternative billing programme where it's available. Not needed for testers.

## 7. Internal testing

1. Testing › Internal testing › Create new release. Upload the .aab. Release name: 0.1.3. Release notes: "First internal test."
2. Testers tab: create an email list, add your testers' Google account emails (the account their Play Store uses), up to 100.
3. Save, review and roll out. Copy the **join link** and send it to testers. They open it on their phone, accept, then install Sayd from the Play Store.
4. Each new build I make: Create new release, upload, roll out. Testers get it as a normal Play update.

A tester who already has the website version must uninstall it first: the two are signed with different keys.

If your account is **personal**: production needs a closed test with at least 12 testers for 14 days in a row first (internal testing doesn't count). It's worth running the tester round as a closed test instead (Testing › Closed testing, the same steps) so it counts.
