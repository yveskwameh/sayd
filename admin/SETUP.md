# Sayd admin dashboard

The admin dashboard at admin.getsayd.xyz: a React app plus a small read-only API, on one Cloudflare Worker (`sayd-admin`). It reads the same D1 database as the backend (`sayd`). Phase 1 never writes to the database.

## What's in here

- `src/` the web app (React 19, Vite, TanStack Router and Query, Tailwind, Geist). Screens: Overview (the bento), Users (list with pages) and a page per person, plus the sign-in screen. The other menu items show "Coming next".
- `worker/` the API under `/api` (Hono): `/api/overview`, `/api/users`, `/api/users/:id`. Every request needs a signed-in admin (see Sign-in).
- `shared/` types and prices shared by both (and later a mobile app). Prices must match Sayd/Pricing.swift, web/src/data/pricing.ts, backend/src/emails.ts and Polar.
- `dev/` local tools only: a copy of the database schema, made-up sample data (`make_seed.py`), the screenshot check (`shoot.cjs`) and the icon maker.

## Sign-in

The dashboard uses Sayd's own sign-in, so there's nothing to set up and no card: enter your email, Sayd emails a 6-digit code (the same sign-in email as the app), and you're in for 30 days on that browser.

- Only emails on `ADMIN_EMAILS` (wrangler.jsonc) can get a code. The backend must list the same email in its own `ADMIN_EMAILS`, because the dashboard asks the backend whether the account is an admin on every check (every 5 minutes).
- The session token sits in an HttpOnly cookie, so the page's code can't read it. Sign out (sidebar, or More on phones) ends the session on the server too.
- The dashboard reaches the backend through a service binding (`BACKEND` to `sayd-backend`), so both Workers must be in the same Cloudflare account. On localhost it uses `BACKEND_URL` instead.

## Deploy (Yves)

```
cd ~/Documents/Porjects/sayd/admin
npx wrangler login      # first time only: pick the account with getsayd.xyz and sayd-backend
npm run deploy
```

The first deploy also creates admin.getsayd.xyz. Open it, sign in with the code, and on iPhone use Safari, Share, Add to Home Screen.

## Working on it locally

```
cd ~/Documents/Porjects/sayd/admin
npm install                       # first time only
cp .dev.vars.example .dev.vars    # first time only; skips signing in on localhost only
npm run setup:local               # first time only: local copy of the database, made-up people
npm run dev                       # then open http://localhost:5173
```

Made-up people are written to `dev/seed.sql` by `dev/make_seed.py` (not committed). Never real data.

`DEV_SAMPLE_SERVICES=1` in `.dev.vars` shows fixed service results on localhost, for screenshots where the real services can't be reached.

## How the numbers are worked out

- Days and weeks are the admin's own: the browser sends its offset from UTC. Cloud words use the backend's weeks (ISO weeks, Monday to Sunday).
- MRR = Pro monthly × $6 + Pro yearly × $54 ÷ 12. Pro people who cancelled still count until their period ends ("cancelling").
- Active this week = people with a sign-in used since Monday. The bars show the day each person was last seen, because daily history isn't kept yet.
- Hit the word limit = Free people at 4,000 cloud words this week.
- Services are checked live from the Worker, at most once a minute: Backend `/health` and the website through service bindings, the database with a query, Groq, Polar and Resend by reaching their APIs (an answer below 500 means up, slow from 1.5 s).
- Not available yet, shown as "Not measured yet" or "Not tracked yet": Groq's daily limits (needs the backend to save Groq's rate limit headers), app version and Mac names (need the X-Sayd-Version header and device names in sessions), MRR over time (needs a daily snapshot).
