# Where secrets live

Never put an API key in code, in project.yml, in Info.plist or in any committed file.
Anything inside the Mac app can be extracted by anyone who downloads it.

| Secret | Where it goes | Who can read it |
| --- | --- | --- |
| Your personal test keys (Groq, Cerebras, Gemini, Claude, Kimi) | Sayd > Settings > Developer (tap Version 7 times to show it). Saved in the macOS Keychain | Only you, on your Mac |
| Production provider keys (`GROQ_API_KEY` and the optional others) | GitHub repo > Settings > Secrets and variables > Actions. The deploy workflow copies them into Cloudflare Worker secrets | GitHub Actions and the Worker. Never the app |
| `AUTH_SECRET` | Same GitHub secret, then Worker secret | The Worker. Signs sessions and sign-in codes |
| `RESEND_API_KEY` | Same GitHub secret, then Worker secret | The Worker, to send sign-in emails |
| `POLAR_ACCESS_TOKEN` | Same GitHub secret, then Worker secret | The Worker, to create checkouts and manage subscriptions in Polar |
| `POLAR_WEBHOOK_SECRET` | Same GitHub secret, then Worker secret | The Worker, to check Polar's messages |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | GitHub Actions only, to deploy |
| Local backend testing | `backend/.dev.vars` (git-ignored). Copy from `.dev.vars.example` | Only your Mac |

Not secret, so they live in `backend/wrangler.toml`: the D1 database id, the Google OAuth client id, model names, the email sender address and Polar product ids.

## Deploying

GitHub > Actions > **Deploy backend** > Run workflow. It only runs when you start it by hand. Full steps: `backend/SETUP.md`.

## If a key leaks

Delete it on the provider's dashboard straight away, create a new one, update the GitHub secret, and run the deploy again.
If `AUTH_SECRET` leaks, replace it and redeploy: every session ends and everyone signs in again.
