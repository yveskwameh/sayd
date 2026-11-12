# Privacy Policy: Android additions (draft for Yves, 12 Nov 2026)

These lines slot into web/src/pages/privacy.astro, next to the Mac and Windows lines in each section. Nothing here is live. Read it, change what you want, then it goes on the website with the Android release (not before). Everything below matches what the Android app does today (android branch, 12 Nov 2026).

## What Sayd's server stores

Change the sessions line to include phones:

> your sign-in sessions, stored only in a scrambled form, which end after 180 days without use, and for each one the version of Sayd and the computer or phone model and Mac, Windows or Android version it uses;

## What happens to what you say

Add:

> **On Android:** Sayd records only while you're talking to it (from the mic on your keyboard or in the Sayd app), sends the recording to Sayd's server to turn it into words, and writes it in your style there, the same way as Sayd cloud on a computer. A recording with no sound is never sent. Your History (your last 200 dictations) stays on your phone and isn't included in your phone's backups. If a recording can't be sent, it stays on your phone for 24 hours so you can try again, then it's deleted.

> **Typing for you on Android (Accessibility):** To put your words where your cursor is, Sayd uses Android's Accessibility service. It sees which text box you're in, which app it belongs to (so your History can say "WhatsApp" and each app can have its own style), and that box's text only at the moment Sayd types into it. To keep its small mic off an app's own buttons, it also sees where the buttons around your text box are on the screen. It doesn't read the rest of your screen, doesn't keep what you type, and sends none of this to us. The app names stay in your History on your phone.

> **Updates on Android:** If you downloaded Sayd from getsayd.xyz, it checks download.getsayd.xyz for a new version a few times a day and downloads it from there. Those requests carry no account details. A copy from Google Play is updated by Google Play.

## Anonymous usage data

Add to the crash reports line (or a new line):

> If Sayd for Android crashes, a crash report goes to our crash reporting provider (European Union): where in Sayd's code the crash happened, your Sayd and Android versions, and your phone model. No account, IP address, phone name or anything you said or typed is sent with it. They're kept for 30 days. Turn them off in Settings, AI and privacy, "Share crash reports".

Note for Yves: Sentry keeps an IP address unless the project says not to. Turn on "Prevent Storing of IP Addresses" for sayd-android (and check sayd-mac and sayd-windows): Sentry, Settings, Projects, sayd-android, Security & Privacy. Until then, the "No IP address" line isn't fully true on Sentry's side.

## Who we share data with

If the list names the crash reporting provider by platform, add Android to it.

## Terms

The Terms don't need an Android section, but "one computer per account" (if it says that) should say how a phone counts. That's your call: does a phone count as the computer, or is it extra?
