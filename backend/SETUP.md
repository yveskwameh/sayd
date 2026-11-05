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
| `POST /v1/billing/portal` | A one-time link to Paddle's customer portal (change card, invoices, cancel) |
| `GET /checkout` | Sayd's checkout page: loads Paddle.js, which opens Paddle's checkout |
| `POST /v1/paddle/webhook` | Paddle tells the Worker about subscriptions and the founding purchase |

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
| `PADDLE_WEBHOOK_SECRET` | Payments, see "Payments with Paddle" below |
| `PADDLE_API_KEY` | Payments, see "Payments with Paddle" below |

The other provider keys (`CEREBRAS_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `MOONSHOT_API_KEY`) are optional.

### 8. Deploy

Commit the `wrangler.toml` changes (database id and Google client id), then GitHub > **Actions** > **Deploy backend** > **Run workflow**. It checks the code, updates the database, deploys the Worker and copies the secrets in.

In **Run workflow**, pick the branch that has this backend: `app`, until it's merged into `main`. (The workflow already exists on `main` from the first build, so the button is there; the `main` copy is the old version.)

Then open `https://api.getsayd.xyz/health` (or the Worker's workers.dev address before the custom domain exists). It should say `{"ok":true}`.

Later you can give it a nicer address (for example `api.getsayd.xyz`): Cloudflare > Workers & Pages > sayd-backend > Settings > Domains & Routes > **Add** > Custom domain.

## Payments with Paddle

Start in Paddle's sandbox: it works like the real thing with test cards and no real money, and needs no approval. Switch to live once Paddle approves Sayd (they check the website, pricing and legal pages first).

1. **Sandbox account.** Sign up at sandbox-login.paddle.com (separate from a live account).
2. **Products.** Paddle > **Catalog** > **Products** > **New product**:
   - **Sayd Pro**, tax category *Standard digital goods*. Add two prices: **$6.00 USD, recurring every 1 month** and **$54.00 USD, recurring every 1 year**.
   - **Sayd Founding member**, same tax category. One price: **$79.00 USD, one-time**.
   Copy the three price ids (they start with `pri_`) into `PADDLE_PRICE_MONTHLY`, `PADDLE_PRICE_YEARLY` and `PADDLE_PRICE_FOUNDER` in `wrangler.toml`.
3. **Client-side token.** Paddle > **Developer tools** > **Authentication** > **Client-side tokens** > **New client-side token**. Copy it (starts with `test_`) into `PADDLE_CLIENT_TOKEN` in `wrangler.toml`. It's public, so it's fine in the file.
4. **API key.** Same page > **API keys** > **New API key**. If it asks for permissions, allow Customers (read and write), Transactions (read and write), Customer portal sessions (write) and Subscriptions (read). Add it as the GitHub secret `PADDLE_API_KEY`. Never put it in a file.
5. **Default payment link.** Paddle > **Checkout** > **Checkout settings** > **Default payment link**: `https://getsayd.xyz/checkout`. That page is part of the website (web/src/pages/checkout.astro), so it sits on the domain Paddle approves; its client-side token and environment are in web/src/data/paddle.ts. The backend sends buyers there through `CHECKOUT_URL` in `wrangler.toml`.
6. **Webhook.** Paddle > **Developer tools** > **Notifications** > **New destination**. URL: `https://api.getsayd.xyz/v1/paddle/webhook`. Events: `subscription.created`, `subscription.activated`, `subscription.updated`, `subscription.canceled`, `subscription.paused`, `subscription.past_due`, `transaction.completed`. Save, then copy its **secret key** into the GitHub secret `PADDLE_WEBHOOK_SECRET`.
7. **Push.** Commit `wrangler.toml` and push the `app` branch. The deploy runs by itself and copies the secrets in.

Test it: in Sayd, Plan and account > **Upgrade to Pro**. Pay with Paddle's test card `4242 4242 4242 4242`, any future date, any CVC. Come back to Sayd: it shows Pro within a few seconds.

Going live later: create the same products in the live account, swap the three price ids, the client-side token (`live_`), the API key and the webhook secret, and set `PADDLE_ENV = "live"`. On the website, set `env: 'live'` and the live client-side token in web/src/data/paddle.ts.

## Testing on your Mac (optional)

1. `cp .dev.vars.example .dev.vars` and put any long string in `AUTH_SECRET`. Leave `RESEND_API_KEY` empty, so sign-in codes come back in the reply instead of by email.
2. `npm run db:local`
3. `npx wrangler dev --var GOOGLE_CLIENT_IDS:test-client --var GOOGLE_CERTS_URL:http://127.0.0.1:8799/certs`
4. In a second Terminal tab: `npm test`. It runs 48 checks against the local Worker: email codes, Google tokens (real signatures from a stand-in key server), sessions, the weekly limit, Pro, Paddle and sign out.

## Privacy

- Audio goes straight to Groq and back. It isn't saved anywhere.
- Dictated text is sent to the model and the answer goes back to the app. Neither is saved or logged.
- The logs only hold timings, status codes, the model name and the plan.
- The database holds email addresses, names, plans, hashed session tokens, hashed sign-in codes and word counts.
