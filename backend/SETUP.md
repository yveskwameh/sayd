# Setting up Sayd's backend

The backend is a Cloudflare Worker (`backend/`) with a D1 database. It signs people in, keeps their plan and weekly cloud words, and calls Whisper and the writing models with keys the app never sees. It never stores audio or dictated text.

You deploy it yourself. Nothing here is deployed for you.

## What it does

| Route | What it's for |
| --- | --- |
| `POST /v1/auth/email/start` | Sends a 6-digit code to an email address (through Resend) |
| `POST /v1/auth/email/verify` | Checks the code and returns a session token |
| `POST /v1/auth/google` | Takes the Google ID token the Mac app got, checks Google's signature, returns a session token |
| `POST /v1/auth/signout` | Ends the session |
| `GET /v1/me` | The account, plan and this week's cloud words |
| `POST /v1/chat` | Polishing (`kind: "rewrite"`, counts toward cloud words) and AI summaries (`kind: "summary"`, Pro only) |
| `POST /v1/transcribe` | Whisper on Groq, audio passed straight through |
| `GET /v1/founding` | How many founding member seats are taken, out of 500 |
| `POST /v1/billing/checkout` | Starts a purchase (`plan`: monthly, yearly or founder) and returns the checkout link the app opens in the browser |
| `POST /v1/billing/resume` | Keeps Pro after a cancellation that hasn't taken effect yet |
| `POST /v1/billing/portal` | A short-lived link to Polar's customer portal (change card, invoices, cancel) |
| `POST /v1/polar/webhook` | Polar tells the Worker about subscriptions, the founding purchase and refunds |

Free users get 4,000 cloud words a week (Monday to Sunday, UTC). After that the Worker answers `402 weekly_limit` and the app switches to private mode until Monday. Pro and founding members have no limit and use `PRO_MODEL`.

## One-time setup

You'll need Terminal, open in the project folder: `cd ~/Documents/Porjects/sayd/backend`, then `npm ci`.

### 1. Sign in to Cloudflare from Terminal

Run `npx wrangler login`. A browser tab opens. Click **Allow**.

### 2. Create the database

Run `npx wrangler d1 create sayd`. It prints a `database_id`. Open `backend/wrangler.toml` and paste it in place of `REPLACE_WITH_YOUR_D1_DATABASE_ID`. The id isn't secret, so it's fine in the file.

### 3. Make the AUTH_SECRET

Run `openssl rand -base64 48` and keep the result for step 7. This signs every session and sign-in code. Never share it or put it in a file.

### 4. Google sign-in

1. Go to console.cloud.google.com and create a project called **Sayd** (top bar > project picker > **New project**).
2. Left menu > **APIs & Services** > **OAuth consent screen**. Choose **External**, app name **Sayd**, your support email, and add the scopes `openid`, `email` and `profile`. Add yourself as a test user while it's in testing.
3. Left menu > **Credentials** > **Create credentials** > **OAuth client ID**. Application type: **iOS** (Google uses this type for Mac apps too). Bundle ID: `com.yveskwameh.sayd`. Click **Create**.
4. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). Paste it into `GOOGLE_CLIENT_IDS` in `backend/wrangler.toml`. It isn't secret. Also tell Claude, because the Mac app needs the same id.

### 5. Sign-in emails (Resend)

1. In Resend, go to **Domains** > **Add domain** and add `getsayd.xyz`.
2. Resend shows a few DNS records. Add them where getsayd.xyz's DNS is managed, then click **Verify** in Resend.
3. Go to **API Keys** > **Create API key**, with **Sending access** for `getsayd.xyz` only. Keep the key for step 7.

Emails come from `Sayd <signin@getsayd.xyz>` (change `EMAIL_FROM` in `wrangler.toml` if you want another address).

### 6. Groq

Use a Groq key on a paid plan for real users. The free tier allows about 8,000 tokens a minute, which a handful of people dictating at once will use up. Keep the key for step 7.

### 7. Add the GitHub secrets

GitHub > `yveskwameh/sayd` > **Settings** > **Secrets and variables** > **Actions** > **New repository secret**. Add:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare dashboard > My Profile > API Tokens > **Create Token** > template **Edit Cloudflare Workers**, then add the permission **Account > D1 > Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard > Workers & Pages, shown on the right |
| `AUTH_SECRET` | From step 3 |
| `GROQ_API_KEY` | From step 6 |
| `RESEND_API_KEY` | From step 5 |
| `POLAR_ACCESS_TOKEN` | Payments, see "Payments with Polar" below |
| `POLAR_WEBHOOK_SECRET` | Payments, see "Payments with Polar" below |

The other provider keys (`CEREBRAS_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `MOONSHOT_API_KEY`) are optional.

### 8. Deploy

Commit the `wrangler.toml` changes (database id and Google client id), then GitHub > **Actions** > **Deploy backend** > **Run workflow**. It checks the code, updates the database, deploys the Worker and copies the secrets in.

In **Run workflow**, pick the branch that has this backend: `app`, until it's merged into `main`. (The workflow already exists on `main` from the first build, so the button is there; the `main` copy is the old version.)

Then open `https://api.getsayd.xyz/health` (or the Worker's workers.dev address before the custom domain exists). It should say `{"ok":true}`.

Later you can give it a nicer address (for example `api.getsayd.xyz`): Cloudflare > Workers & Pages > sayd-backend > Settings > Domains & Routes > **Add** > Custom domain.

## Payments with Polar

Polar is Sayd's merchant of record: it sells Sayd to the buyer, charges the card, and collects and pays sales tax and VAT. Start in Polar's sandbox (test cards, no real money, no review), then switch to live once Polar approves Sayd.

1. **Sandbox account.** Sign up at sandbox.polar.sh (separate from the live account) and create the organization **Sayd**.
2. **Products.** Polar > **Products** > **New product**, all fixed prices in USD:
   - **Sayd Pro Monthly**: recurring every 1 month, $6. Visibility Public.
   - **Sayd Pro Yearly**: recurring every 1 year, $54. Visibility Public.
   - **Sayd Founding Member**: one-time purchase, $79. Visibility Private (only sold through Sayd, so the 500-place limit holds).
   Copy the three product ids into `POLAR_PRODUCT_MONTHLY`, `POLAR_PRODUCT_YEARLY` and `POLAR_PRODUCT_FOUNDER` in `wrangler.toml`.
3. **Access token.** Polar > **Settings** > **Developers** > **New token**, named Sayd backend, scopes: checkouts write, customers read and write, customer sessions write, subscriptions read and write, orders read, refunds read, metrics read, products read and write (write lets the admin dashboard change prices). Add it as the GitHub secret `POLAR_ACCESS_TOKEN`. Never put it in a file.
4. **Webhook.** Polar > **Settings** > **Webhooks** > **Add endpoint**. URL: `https://api.getsayd.xyz/v1/polar/webhook`, format Raw, API version 2027-01. Events: `order.paid`, `order.refunded`, `subscription.created`, `subscription.updated`, `subscription.active`, `subscription.canceled`, `subscription.uncanceled`, `subscription.revoked`, `subscription.past_due`. Copy its **secret** into the GitHub secret `POLAR_WEBHOOK_SECRET`.
5. **Push.** Commit `wrangler.toml` and push the `app` branch. The deploy runs by itself, updates the database and copies the secrets in.

How a purchase works: Sayd asks the Worker for a checkout. The Worker creates a Polar checkout session with `external_customer_id` set to the Sayd user id (so nobody can pay for someone else's account) and returns Polar's checkout address, which the app opens in the browser. After paying, Polar sends the buyer to `https://getsayd.xyz/checkout/success`, which opens Sayd again. The webhook sets Pro, founder or Free. Checkout links made in the Polar dashboard have no Sayd user id, so the webhook falls back to matching the buyer's email to an account.

Test it: in Sayd, Plan and account > **Upgrade to Pro**. Pay with the test card `4242 4242 4242 4242`, any future date, any CVC. Come back to Sayd: it shows Pro within a few seconds.

Going live later: in the live account (polar.sh) make the access token and webhook the same way, swap the three product ids for the live ones, update the two GitHub secrets, and set `POLAR_ENV = "live"`.

## Pro passes (Pro paid once, 7 Nov 2026)

A pass gives Pro for 3 or 12 months for one payment. Nothing renews. Buying another pass adds its months after the current end date, and starting Pro Monthly or Yearly during a pass gives a free trial until the pass ends, so the first charge waits. A pass that runs out ends within 15 minutes, with the "Pro ended" email; a reminder goes 7 days before. A full refund in Polar takes that pass's months back.

To switch them on:

1. Polar (live) > **Products** > **New product**, twice:
   - **Sayd Pro, 3 months**: one-time purchase, fixed price **$18**, description "Pro for 3 months, paid once. Nothing renews."
   - **Sayd Pro, 12 months**: one-time purchase, fixed price **$54**, description "Pro for 12 months, paid once. Nothing renews."
2. Copy each product's id (the product's page, the menu, Copy ID) into `POLAR_PRODUCT_PASS3` and `POLAR_PRODUCT_PASS12` in wrangler.toml.
3. Push `app`. Nothing else changes: the webhook already sends order events.

Until both ids are filled in, the app's pass buttons say "Pro passes open soon".

## Discount codes (admin dashboard, Finance > Codes)

The Codes screen makes student, creator and test codes on Polar and lists every code with how often it was used. It needs two more scopes on the backend's Polar token: **discounts read** and **discounts write**. In Polar (live): **Settings** > **Developers**, open the Sayd backend token and add both scopes if Polar allows editing; otherwise make a new token with the scopes from "Payments with Polar" plus these two, replace the GitHub secret `POLAR_ACCESS_TOKEN`, push `app`, then delete the old token.

## Prices (admin dashboard, Pricing screen)

Prices live in the `prices` table (migration 0008). The admin dashboard's Pricing screen changes one through the private `AdminRPC.setPrice`: the new price goes on the Polar product first (the old price is archived, so new checkouts charge the new amount), then into `prices`. The Mac app and the website read `GET /v1/prices` (amounts in US cents). The emails use it straight away.

People already paying keep their price until they're moved: a rise is emailed at once and applies from their first renewal 30 days later (the Terms promise 30 days' notice); a drop is emailed and applies from their next renewal. The daily cron moves them (Polar `PATCH /v1/subscriptions/{id}` to the same product's current price, `proration_behavior: next_period`). What each person pays is kept in `users.price_cents`, from Polar's events.

One-time setup:
1. **Polar token.** The token needs **products write**. If Polar lets you edit the existing token's scopes, add products write (and refunds read, metrics read) there: nothing else changes. Otherwise make a new token with the scopes in step 3 above, replace the GitHub secret `POLAR_ACCESS_TOKEN`, push `app` so the Worker gets it, then delete the old token.
2. **Website rebuild link.** The website builds its prices in, so it rebuilds after a change. Cloudflare dashboard (the account with sayd-web) > Workers & Pages > **sayd-web** > Settings > Builds > **Deploy Hooks** > name it `Sayd prices`, branch `landing-page` > **Create**, copy the link. Then admin.getsayd.xyz > Finance > **Pricing** > Website rebuild link > **Add link**, paste, Save. Works from a phone. (A GitHub secret `WEB_DEPLOY_HOOK` also works and wins over the dashboard one.)
3. Push `app`. The deploy copies the secrets into the Worker.

## Costs (admin dashboard, Finance > Costs and profit)

Migration 0009 adds token and billed-second counts to `ai_daily`, the same counts per person per day in `ai_user_daily` (deleted with the account, kept 400 days), `service_costs` (what Sayd pays for, edited in the dashboard) and `settings` (Groq plan, the website rebuild link). Only counts are kept, never audio or text. Costs are worked out in the dashboard from list prices in admin/shared/costs.ts.

Monthly AI budget: set in Finance > Costs and profit (settings `ai_budget_cents` and `ai_budget_basis`: paid-plan prices or what Sayd pays today). The second cron (`*/15 * * * *`, every 15 minutes) runs `src/budget.ts`, which emails `ALERTS_TO` (wrangler.toml, hello@getsayd.xyz) once at 80% and once at 100% each month. It imports the prices from admin/shared/costs.ts, so a price change there alone goes out with the next backend deploy.

## Testing on your Mac (optional)

1. `cp .dev.vars.example .dev.vars` and put any long string in `AUTH_SECRET`. Leave `RESEND_API_KEY` empty, so sign-in codes come back in the reply instead of by email. Add `POLAR_WEBHOOK_SECRET=whsec_c2F5ZC10ZXN0LXNlY3JldC0xMjM0NTY3ODk=`, then run `node test/apple-key.mjs` once (a throwaway Sign in with Apple key for the tests).
2. `npm run db:local`
3. `npm run dev:test -- --var GOOGLE_CLIENT_IDS:test-client --var GOOGLE_CERTS_URL:http://127.0.0.1:8799/certs --var APPLE_KEYS_URL:http://127.0.0.1:8798/auth/keys --var APPLE_AUTH_URL:http://127.0.0.1:8798 --var POLAR_PRODUCT_MONTHLY:8517eda0-3a99-43b2-b5d8-d3865fdd25db --var POLAR_PRODUCT_YEARLY:25011cae-2a5b-4b89-8140-46ba3fa23816 --var POLAR_PRODUCT_FOUNDER:d8991611-8edd-4b16-bc65-fa35137669ab --var POLAR_PRODUCT_PASS3:ee81675e-b1f6-46ec-acbe-1a7e51ae1f55 --var POLAR_PRODUCT_PASS12:6515bada-9a6b-47f7-b43c-321e34904785` (the tests use Polar's sandbox product ids; wrangler.toml has the live ones)
4. In a second Terminal tab: `npm test`. It runs 255 checks (11 Nov 2026) against the local Worker: email codes, Google and Apple tokens (real signatures from stand-in key servers), sessions, the weekly limit, Pro, Polar payments and sign out.

## Privacy

- Audio goes straight to Groq and back. It isn't saved anywhere.
- Dictated text is sent to the model and the answer goes back to the app. Neither is saved or logged.
- The logs only hold timings, status codes, the model name and the plan.
- The database holds email addresses, names, plans, hashed session tokens, hashed sign-in codes and word counts.
- For the admin dashboard (migration 0006): each sign-in's Sayd version and Mac model with its macOS version (never the Mac's own name), the rate limits Groq reports, AI calls per day (count, failures, speed, seconds of audio) and a daily count of users and plans. No audio, no text.

## Alerts, the daily digest and account actions (admin dashboard phase 2)

Nothing to set up by hand. Migration 0011 runs with the deploy.

- **Alerts** go to `ALERTS_TO` by email and, as web push, to every device where an owner turned on notifications in the dashboard (Alerts, Turn on for this device). On iPhone the dashboard must be added to the Home Screen first. The push keys (VAPID) are made by the dashboard the first time Alerts opens and kept in D1 settings (`vapid_public`, `vapid_private`); they only allow sending notifications to the saved devices.
- **Checks** run every 15 minutes (`*/15 * * * *`, `src/alerts.ts`): AI capacity (a Groq or Workers AI free daily limit past 80% and 100%), backend errors (more than 2% of cloud requests failing in 15 minutes, at least 3), sign-in emails bouncing (more than 5% in an hour, at least 2). A Polar webhook with a bad signature or an error, and every refund, alert straight away. The dashboard Worker checks `/health` every 5 minutes and alerts after 3 failures in a row, and again when the server is back.
- **Daily digest**: once a day after `digest_hour_utc` (default 8, 9am in Lagos), with yesterday's sign-ups, plan changes (`plan_events`), MRR, people active, cloud requests and the busiest free AI limit.
- Owners switch each alert on or off (settings `alerts_off`) and set the digest time in the dashboard. Every alert sent is in `alerts_log` (kept 90 days).
- **Account actions** (`src/useradmin.ts`, through AdminRPC.userAction): give Pro for free (`comped`, `comp_until`; ends by itself in the daily job), set this week's words, edit name or email (a new email signs the person out and emails both addresses), sign out everywhere, suspend (`suspended_at`: /v1/transcribe and /v1/chat answer 403 `suspended`, private dictation on the Mac keeps working), delete (the same path as the app's Delete account). The dashboard asks for a reason and writes each action to `admin_audit`; those records are deleted after 2 years.

## Anonymous app usage data

Nothing to set up. The Mac app (Sayd/Telemetry.swift) counts dictations, setup steps, features and fallbacks on the Mac and, while "Share anonymous usage data" is on (Settings, AI and privacy, on by default), sends each finished day's counts to `POST /v1/events` without a sign-in. `src/events.ts` checks them (fixed names and details only, at most 100 counts, the last 7 days) and adds them to `app_events_daily` (migration 0012): daily totals per app version, no user, device or IP, kept 400 days. The dashboard shows them under Usage, "In the app".

## Sign in with Apple (10 Nov 2026)

Apple doesn't allow its built-in Sign in with Apple in apps signed with Developer ID (outside the Mac App Store), so the Mac and Windows apps use Apple's web sign-in, the same way for both (src/apple.ts):

1. The app makes a secret verifier and sends its SHA-256 to `POST /v1/auth/apple/start`, then opens the address it gets in the default browser.
2. Apple posts the result to `POST /v1/auth/apple/callback` (form_post). The Worker checks Apple's signature (keys from appleid.apple.com/auth/keys), the Services ID, the expiry and the nonce, finds or makes the account (Apple id first, then the same verified email, so a Google or email-code account with that email is the same account; "Hide my email" relay addresses make a new account), and answers with a page that opens `sayd://apple?state=...&code=...`.
3. The app posts that code and its verifier to `POST /v1/auth/apple/finish` and gets its session. Codes work once, for 10 minutes.

Apple Developer setup (team L3QP7R7FMZ, done 10 Nov 2026): App ID `com.yveskwameh.sayd` with Sign in with Apple as a primary App ID and the notification endpoint `https://api.getsayd.xyz/v1/auth/apple/notifications`; Services ID `com.yveskwameh.sayd.signin` ("Sayd") with domain `api.getsayd.xyz` and return URL `https://api.getsayd.xyz/v1/auth/apple/callback`; email source `noreply.getsayd.xyz` for the Private Email Relay (needs the SPF TXT record `v=spf1 include:amazonses.com ~all` on `noreply`).

The key: Certificates, Identifiers & Profiles, Keys, +, Sign in with Apple, primary App ID com.yveskwameh.sayd. Download the .p8 once and keep it safe. Put its contents in the GitHub secret `APPLE_PRIVATE_KEY` (the deploy copies it into the Worker) and its Key ID in `APPLE_KEY_ID` in wrangler.toml. The key signs a short-lived client secret, used to swap Apple's code for a refresh token (stored encrypted with a key made from `AUTH_SECRET`) and to revoke it when the account is deleted, so Sayd disappears from the person's Apple Account. Without the key, sign-in still works; only that step is skipped.

Apple's notifications: `consent-revoked` (Sayd removed in the Apple Account) and `account-delete` sign the person out and remove the Apple link; the Sayd account stays. Migration 0017 adds `users.apple_sub`, `users.apple_refresh` and `apple_logins`.

## Google Play billing (Android, 20 Nov 2026)

Google Play's payments policy says the Play version can't send people to the website to pay, so the Android app sells Pro through Google Play (src/play.ts). The purchase belongs to the Sayd account, so Pro bought on Android works on Mac and Windows too.

- Play Console › Monetize with Play › Products: the subscription `sayd_pro` with two base plans, `monthly` and `yearly` (auto-renewing), and the one-time product `sayd_founder` (Founding member). The ids are `PLAY_PRODUCT_PRO` and `PLAY_PRODUCT_FOUNDER` in wrangler.toml. Prices are set in Play Console in US dollars and Play shows each buyer their own currency; the admin dashboard's price changes don't reach Play.
- The app buys with the Sayd user id as Play's `obfuscatedAccountId`, then sends `{ token, productId }` to `POST /v1/billing/play`. The Worker checks it with the Google Play Developer API, refuses a token used by another account, sets the plan (`users.subscription_id = "play:<token>"`, billing from the base plan) and acknowledges it. Pending payments wait.
- Every 15 minutes the Worker checks again the Play subscriptions whose paid time has run out (renewed, cancelled, on hold, refunded), and the app sends its purchases again when it opens. No Pub/Sub topic, so no Google Cloud billing account.
- Manage billing for a Play subscriber opens Google Play's subscriptions page. Keep Pro answers `on_google_play` (renewal is turned back on in Google Play). Deleting the account cancels the Play subscription (`DEVELOPER_REQUESTED_STOP_PAYMENTS`). Price moves, the yearly reminder and "Pro started" emails skip Play subscribers (Google sends its own).
- The service account: Google Cloud console, the same project as Sayd's Google sign-in › IAM and admin › Service accounts › Create (no roles needed) › Keys › Add key › JSON. Enable the "Google Play Android Developer API" in that project. Then Play Console › Users and permissions › Invite new users › the service account's email › App permissions › Sayd › View financial data, and Manage orders and subscriptions. Put the whole JSON file in the GitHub secret `PLAY_SERVICE_ACCOUNT` (the deploy copies it into the Worker). Until it's set, buying in the app answers "isn't ready yet".
- Local tests: `node test/play-key.mjs` once (a throwaway service account and a stand-in for Google on port 8797, written to .dev.vars).

## Pro bought on iPhone (App Store, 20 Nov 2026)

`src/appstore.ts`. The iPhone app buys with StoreKit and sends the transaction id to `POST /v1/billing/appstore`; the Worker asks Apple's App Store Server API (live first, then the sandbox for TestFlight and App Review), ties the purchase to the account and sets the plan. `users.subscription_id` is `appstore:<original transaction id>`. Every 15 minutes, subscriptions whose paid time ran out are checked again.

1. App Store Connect › Apps › Sayd › Monetization › Subscriptions: a group "Sayd Pro" with `sayd_pro_monthly` ($6) and `sayd_pro_yearly` ($54). In-App Purchases: a non-consumable `sayd_founder` ($79). The ids are in wrangler.toml (`APPSTORE_PRODUCT_*`).
2. App Store Connect › Users and Access › Integrations › In-App Purchase: generate a key. Put its Key ID in `APPSTORE_KEY_ID` and the Issuer ID in `APPSTORE_ISSUER_ID` (wrangler.toml), and the downloaded .p8 file's text in the GitHub secret `APPSTORE_PRIVATE_KEY`.
3. Until those are set, buying in the iPhone app answers "isn't ready yet" and nothing else changes.
- Apple doesn't let a seller cancel someone's App Store subscription, so deleting an account can't stop it; the app tells the person to cancel in Settings.
- Local tests: `node test/appstore-key.mjs` once (a throwaway key and a stand-in for Apple on port 8796, written to .dev.vars).

## Sign in with Apple on iPhone (20 Nov 2026)

The iPhone app uses Apple's built-in sheet and sends the identity token to `POST /v1/auth/apple/native`. Its audience is the bundle id (`APPLE_APP_ID`), so nothing new needs setting up, other than turning on the Sign in with Apple capability for the App ID com.yveskwameh.sayd in the Apple Developer portal.
