# Sayd

AI dictation for Mac and Windows. Hold your talk key, talk, let go, and clean writing lands wherever your cursor is.
Free on your computer with no word limit, with Pro for unlimited cloud words, more writing styles and AI summaries.

- Website: https://getsayd.xyz
- Admin dashboard: https://admin.getsayd.xyz
- Server: https://api.getsayd.xyz
- Contact: hello@getsayd.xyz

## What's in this repo

| Folder | What it is | Branch |
| --- | --- | --- |
| `Sayd/` | The Mac app, native Swift (macOS 26 or later) | `app` |
| `project.yml` | XcodeGen file that makes `Sayd.xcodeproj` | `app` |
| `Vendor/SentryMac/` | Sentry's crash reporting library, kept in the repo so Xcode never has to download it | `app` |
| `backend/` | The server: Cloudflare Workers (Hono) with a D1 database. Sign-in, plans, word counts, speech and writing through the AI providers, payments, emails | `app` |
| `admin/` | The admin dashboard: React and Vite on its own Worker, signs in through the backend | `app` |
| `scripts/make-dmg.sh` | Makes the Mac installer (.dmg) and sends crash symbols to Sentry | `app` |
| `web/` | The website, built with Astro | `landing-page` |
| `windows/` | The Windows app, C# with WinUI 3 | `windows` |
| `Branding/` | Logo and app icon files | every branch |
| `SECURITY.md` | Where every key and secret lives | `app` |

The project folder stays checked out on `landing-page`. App, backend and admin work is committed to `app`, and Windows work to `windows`, without switching branches. `main` is merged later.

## Mac app

1. Install XcodeGen once: `brew install xcodegen`
2. Make the Xcode project: `cd ~/Documents/Porjects/sayd && xcodegen generate`
3. Open `Sayd.xcodeproj`, pick your team under Signing & Capabilities (always the same one, so macOS remembers Sayd's permissions), then press Run.
4. Allow Microphone and Accessibility when Sayd asks.

Run `xcodegen generate` again whenever a Swift file is added. Developer options (test plans, own API keys, test emails, test crash report) open by tapping Version 7 times in Settings, Plan and account, for admin accounts only.

If a change doesn't show after Run, quit Sayd from the menu bar and open it again: the old copy can stay open.

### Release

1. In Xcode: Product, Archive, then Distribute App, Copy App, and save Sayd.app to the Desktop.
2. In Terminal, in this folder: `./scripts/make-dmg.sh` (or `./scripts/make-dmg.sh path/to/Sayd.app`). It makes `dist/Sayd-<version>.dmg` and sends the archive's symbols to Sentry, so crash reports show function names.

The first time only:
- `brew install create-dmg getsentry/tools/sentry-cli`
- Copy the Sentry organization token, then save it from the clipboard (a hidden prompt cuts it at 128 characters):
  `security add-generic-password -U -a "$USER" -s sayd-sentry-token -w "$(pbpaste)"; pbcopy < /dev/null`

Public downloads need Developer ID signing and notarising, which come with the Apple Developer membership. The steps are at the top of the script.

## Backend

```
cd backend
npm install
npm run dev:test   # local server with test settings
npm test           # the tests, against a fresh local server
npm run check      # type check
```

- It deploys by itself when backend changes are pushed to `app` (GitHub Actions, "Deploy backend"), which also applies new database migrations.
- Setup, Polar products, secrets and what each setting means: `backend/SETUP.md`.
- Local tests need the sandbox Polar product ids and the Google test settings passed as `--var`. See SETUP.md.
- Restart the local server before running the tests again, or the Google tests fail on cached keys.

## Admin dashboard

```
cd admin
npm install
npm run setup:local   # local database with sample people
npm run dev
npm run deploy        # build and publish to admin.getsayd.xyz
```

Owners are listed in `ADMIN_EMAILS` and sign in with an email code. Team members are invited from Team. Prices, founding places, discount codes, account actions, alerts and the daily digest are all run from here. Setup notes: `admin/SETUP.md`.

## Website

On the `landing-page` branch:

```
cd web
npm install
npm run dev     # http://localhost:4321
npm run build
```

Cloudflare rebuilds getsayd.xyz on every push to `landing-page`. Prices and founding places come from the server when the site builds, so changing them in the admin dashboard rebuilds the site by itself. Design rules: `web/DESIGN-RULES.md`.

## Windows app

On the `windows` branch. Build in Visual Studio 2026 (Windows 11 on Arm in a virtual machine works). Pushing to `windows` builds x64 and Arm installers on GitHub Actions ("Windows app"). Running that workflow by hand (Actions, Windows app, Run workflow) with "Publish this build to everyone as an update" ticked sends the update to everyone through download.getsayd.xyz, and it can also make the Microsoft Store package.

## Privacy, in short

Sayd never keeps audio or the text it writes. Usage data and crash reports are anonymous and can be switched off in Settings, AI and privacy. Deleted accounts are kept 30 days so they can be restored, then erased. The full policy is at https://getsayd.xyz/privacy.

## Secrets

Never commit a key. Where each one lives: `SECURITY.md`.
