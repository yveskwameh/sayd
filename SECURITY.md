# Where secrets live

Never put an API key in code, in project.yml, in Info.plist or in any committed file.
Anything inside the Mac app can be extracted by anyone who downloads it.

| Secret | Where it goes | Who can read it |
| --- | --- | --- |
| Your personal test keys (Groq, Cerebras, Gemini, Claude, Kimi) | Sayd > Settings > Cloud AI. Saved in the macOS Keychain | Only you, on your Mac |
| Production provider keys | GitHub repo > Settings > Secrets and variables > Actions. The deploy workflow copies them into Cloudflare Worker secrets | GitHub Actions and the Worker. Never the app |
| `SAYD_APP_TOKEN` | Same GitHub secret, then Worker secret | The Worker. Temporary, replaced by user login (Better Auth) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | GitHub Actions only, to deploy |
| Local backend testing | `backend/.dev.vars` (git-ignored). Copy from `.dev.vars.example` | Only your Mac |

## GitHub Actions secrets to add (when we deploy the backend)

`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SAYD_APP_TOKEN`, `GROQ_API_KEY`,
`CEREBRAS_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` (optional), `MOONSHOT_API_KEY` (optional).

The deploy workflow only runs when you start it by hand from the Actions tab.

## If a key leaks

Delete it on the provider's dashboard straight away, create a new one, and update it in the places above.
