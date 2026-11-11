# Sayd admin dashboard

The admin dashboard at admin.getsayd.xyz: a React app plus a small read-only API, on one Cloudflare Worker (`sayd-admin`). It reads the same D1 database as the backend (`sayd`). Phase 1 never writes to the database.

## What's in here

- `src/` the web app (React 19, Vite, TanStack Router and Query, Tailwind, Geist). Screens: Overview (the bento) and Users (list with a side sheet). The other menu items show "Coming next".
- `worker/` the API under `/api` (Hono): `/api/overview`, `/api/users`, `/api/users/:id`. Every request needs a Cloudflare Access sign-in whose email is on `ADMIN_EMAILS`.
- `shared/` types and prices shared by both (and later a mobile app). Prices must match Sayd/Pricing.swift, web/src/data/pricing.ts, backend/src/emails.ts and Polar.
- `dev/` local tools only: a copy of the database schema, made-up sample data (`make_seed.py`), the screenshot check (`shoot.cjs`) and the icon maker.

## One-time setup (Yves)

Do step 1 before the first deploy, so the address is never open.

1. **Cloudflare Access** (free up to 50 people), in the Cloudflare account that holds `sayd-backend`:
   1. Open Zero Trust. If asked, pick a team name (for example `sayd`) and the Free plan. Your team domain is then `sayd.cloudflareaccess.com`.
   2. Access, Applications, Add an application, Self-hosted. Name `Sayd Admin`, domain `admin.getsayd.xyz`, session 1 month.
   3. Policy: Allow, Include, Emails, `kvonsaata@gmail.com`. Login method: One-time PIN (Google can be added later).
   4. Save, then copy the application's **Audience (AUD) tag** from its Overview.
2. In `admin/wrangler.jsonc`, fill `ACCESS_TEAM_DOMAIN` (such as `sayd.cloudflareaccess.com`) and `ACCESS_AUD` (the tag). Neither is a secret.
3. Deploy from Terminal:
   ```
   cd ~/Documents/Porjects/sayd/admin
   npm ci
   npm run deploy
   ```
   The first deploy creates the custom domain admin.getsayd.xyz on the getsayd.xyz zone.
4. Open https://admin.getsayd.xyz, sign in with the one-time code Access emails you.
5. On iPhone: open it in Safari, Share, Add to Home Screen. It opens full screen like an app. (Phone alerts come in phase 2 and need it installed this way.)

## Working on it locally

```
cd admin
cp .dev.vars.example .dev.vars     # skips Access on localhost only
python3 dev/make_seed.py 1284      # made-up people, never real data
npx wrangler d1 execute sayd --local --file=dev/schema.sql
npm run seed:local
npm run dev                        # http://localhost:5173
```

`DEV_SAMPLE_SERVICES=1` in `.dev.vars` shows fixed service results on localhost, for screenshots where the real services can't be reached.

## How the numbers are worked out

- Days and weeks are the admin's own: the browser sends its offset from UTC. Cloud words use the backend's weeks (ISO weeks, Monday to Sunday).
- MRR = Pro monthly × $6 + Pro yearly × $54 ÷ 12. Pro people who cancelled still count until their period ends ("cancelling").
- Active this week = people with a sign-in used since Monday. The bars show the day each person was last seen, because daily history isn't kept yet.
- Hit the word limit = Free people at 4,000 cloud words this week.
- Services are checked live from the Worker, at most once a minute: Backend `/health` and the website through service bindings, the database with a query, Groq, Polar and Resend by reaching their APIs (an answer below 500 means up, slow from 1.5 s).
- Not available yet, shown as "Not measured yet" or "Not tracked yet": Groq's daily limits (needs the backend to save Groq's rate limit headers), app version and Mac names (need the X-Sayd-Version header and device names in sessions), MRR over time (needs a daily snapshot).

## Alerts on your phone

1. On the iPhone, open admin.getsayd.xyz in Safari, tap Share, then Add to Home Screen.
2. Open Sayd Admin from the Home Screen, sign in, go to More, then Alerts.
3. Tap Turn on for this device and allow notifications. A test arrives straight away.

On a Mac or PC, open Alerts in Chrome, Edge, Firefox or Safari and tap Turn on for this device. The dashboard Worker also runs a health check every 5 minutes (`triggers.crons` in wrangler.jsonc).

## Passkeys and sign-in alerts (security plan, 11 Nov 2026)

Every new sign-in to the dashboard has two steps: the email code (owners) or the password (team members), then a passkey (Touch ID, Face ID, a phone or a security key). Someone without a passkey adds one before anything opens and gets 10 backup codes, each usable once. Account shows your passkeys, adds another, removes one (never the last) and makes new backup codes. Team, Reset passkeys clears a member's passkeys after a lost device. Sign-ins last 7 days.

- Every finished sign-in emails and pushes the owner (Alerts, Dashboard sign-ins; it can be switched off there). It needs the backend deployed with `dashboardSignIn` on AdminRPC.
- Lost every passkey and every backup code (owner): remove your passkeys in the database, then sign in and add a new one:
  ```
  cd ~/Documents/Porjects/sayd/admin
  npx wrangler d1 execute sayd --remote --command "DELETE FROM admin_passkeys WHERE email = 'kvonsaata@gmail.com'; DELETE FROM admin_backup_codes WHERE email = 'kvonsaata@gmail.com'"
  ```
- Optional, recommended: a pepper for team member passwords. In Terminal, in the admin folder, run `openssl rand -base64 32`, copy the result, then `npx wrangler secret put ADMIN_PEPPER` and paste it. Passwords saved before are replaced with peppered ones on each member's next sign-in. Keep the value: if it's lost or changed, every member needs Reset password from Team.
- Locally, passkeys need `PASSKEY_ORIGINS` in `.dev.vars` and `npx wrangler dev --port 8790 --local-upstream localhost:8790` (without `--local-upstream`, the local Worker sees the live hostname and the browser refuses the passkey). Then open http://localhost:8790.
- Headers: `public/_headers` gives the pages a content policy (no inline scripts, which is why the theme script is `public/theme.js`), no framing, no indexing. The API sets the same in `worker/index.ts`. Sign-in tries are limited to 10 a minute per address (`ratelimits` in wrangler.jsonc).
- `npm audit` lists 6 low and moderate issues in vite-plugin-pwa's build tools (glob, minimatch, workbox-build). They run only while building, never in the dashboard, and the only "fix" npm offers is going back to vite-plugin-pwa 1.1.0, so they stay until vite-plugin-pwa updates.
