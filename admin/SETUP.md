# Sayd admin dashboard

The admin dashboard at admin.getsayd.xyz: a React app plus a small read-only API, on one Cloudflare Worker (`sayd-admin`). It reads the same D1 database as the backend (`sayd`). Phase 1 never writes to the database.

## What's in here

- `src/` the web app (React 19, Vite, TanStack Router and Query, Tailwind, Geist). Screens: Overview (the bento), Users (list with pages), a page per person, Team (owners), Account, sign-in and Choose your password. The other menu items show "Coming next".
- `worker/` the API under `/api` (Hono): `/api/overview`, `/api/users`, `/api/users/:id`. Every request needs someone signed in, and each section checks what they were given (see Who can get in).
- `shared/` types and prices shared by both (and later a mobile app). Prices must match Sayd/Pricing.swift, web/src/data/pricing.ts, backend/src/emails.ts and Polar.
- `dev/` local tools only: a copy of the database schema, made-up sample data (`make_seed.py`), the screenshot check (`shoot.cjs`) and the icon maker.

## Who can get in

- **Owners** are the emails in `ADMIN_EMAILS` (wrangler.jsonc), today only kvonsaata@gmail.com. They see everything, manage the Team, and sign in with Sayd's 6-digit email code ("Owner? Email me a code instead" on the sign-in screen). The backend must list the same email in its own `ADMIN_EMAILS`.
- **Team members** are invited from Team: enter their email, pick what they can see (Overview, Users, Money, Usage, Infrastructure, Emails, Founders), Send invitation. They get an email with a temporary password and a link (/welcome). After signing in with it they must choose their own password before anything opens. Without Money, MRR and payments stay hidden on the Overview too.
- The temporary password works for 7 days. Resend invitation (or Reset password for someone already active) makes a new one and signs them out. Remove takes their access away at once. Every change goes into `admin_audit` and shows under Recent changes.
- Passwords: at least 10 characters with letters and a number or symbol, stored as PBKDF2-SHA256 hashes. Five wrong tries lock the account for 15 minutes. Changing the password signs out every other browser.
- The invitation email is sent by the backend (its private `AdminMail` entrypoint, reached through the `MAILER` service binding), with Sayd's email template and key. If it can't go out, the Team screen shows the temporary password once so it can be passed on another way.
- Sessions last 30 days, in an HttpOnly, SameSite Strict cookie. Requests that change something must be JSON.
- The backend tables come from backend/migrations/0007_admin_team.sql, applied when the backend deploys.

## Deploy

Pushing to GitHub deploys it through Cloudflare Workers Builds (set up once, steps below), the same way as the website. By hand instead: `npm run deploy` here.

One-time setup in Cloudflare (the account with getsayd.xyz and sayd-backend):
1. Workers & Pages, Create application, Import a repository, GitHub, `yveskwameh/sayd`.
2. Project name `sayd-admin`. Production branch `app`. Root directory `admin`.
3. Build command `npm run build`. Deploy command `npx wrangler deploy`.
4. Under Build watch paths, include `admin/*`, so only admin changes rebuild it.
5. Save and deploy. The first deploy creates admin.getsayd.xyz.

The backend must deploy first (push `app`: the "Deploy backend" workflow adds the tables and the AdminRPC entrypoint). Changing prices also needs the Polar token with products write and the website deploy hook, see backend/SETUP.md, "Prices".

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
