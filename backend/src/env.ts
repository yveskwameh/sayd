// Everything the Worker reads from Cloudflare. Secrets are set with `wrangler secret put`
// (or by the GitHub deploy workflow), never written in files.

export type Env = {
  DB: D1Database;
  AI?: Ai;                           // Cloudflare Workers AI: the free backup when Groq is busy or out of quota

  // Secrets
  AUTH_SECRET: string;               // long random string; signs session tokens and email codes
  GROQ_API_KEY?: string;             // Whisper and the default writing model
  CEREBRAS_API_KEY?: string;
  GEMINI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  MOONSHOT_API_KEY?: string;
  RESEND_API_KEY?: string;           // sends the 6-digit sign-in emails
  POLAR_WEBHOOK_SECRET?: string;     // from Polar, Settings > Webhooks > Sayd backend
  POLAR_ACCESS_TOKEN?: string;       // from Polar, Settings > Developers (organization access token)
  WEB_DEPLOY_HOOK?: string;
  GOOGLE_DESKTOP_SECRET?: string;    // the "Sayd Windows" Desktop app client's secret: the Windows app's Google code swap          // sayd-web's Cloudflare deploy hook: rebuilds the website after a price change

  // Plain settings (wrangler.toml [vars])
  GOOGLE_CLIENT_IDS: string;         // comma-separated Google OAuth client ids allowed to sign in
  GOOGLE_DESKTOP_CLIENT_ID?: string; // the "Sayd Windows" Desktop app client (its secret is GOOGLE_DESKTOP_SECRET)
  EMAIL_FROM: string;                // e.g. "Sayd <signin@getsayd.xyz>"
  PUBLIC_URL?: string;               // this Worker's address; emails load the logo and fonts from PUBLIC_URL/email
  SITE_URL?: string;                 // the website (https://getsayd.xyz): checkout success and return pages, portal return
  ADMIN_EMAILS?: string;             // comma-separated; these accounts can use /v1/admin routes
  REPLY_TO?: string;                 // where replies to Sayd's emails go (hello@getsayd.xyz)
  ALERTS_TO?: string;                // where the owner's alerts go (AI budget); falls back to REPLY_TO
  DEFAULT_PROVIDER: string;          // writing model for Free
  DEFAULT_MODEL: string;
  PRO_PROVIDER: string;              // writing model for Pro ("priority speed"): the fastest host
  PRO_MODEL: string;
  PRO_FALLBACK_PROVIDER?: string;    // Pro's second choice when the first host fails or has no key
  PRO_FALLBACK_MODEL?: string;
  FREE_WEEKLY_WORDS: string;         // "4000"
  POLAR_PRODUCT_MONTHLY?: string;    // Polar product ids (Sayd Pro Monthly, Pro Yearly, Founding Member)
  POLAR_PRODUCT_YEARLY?: string;
  POLAR_PRODUCT_FOUNDER?: string;
  POLAR_PRODUCT_PASS3?: string;      // Pro passes, paid once: 3 months and 12 months (empty until the products exist on Polar)
  POLAR_PRODUCT_PASS12?: string;
  POLAR_ENV?: string;                // "sandbox" (test payments) or "live"
  DEV_RETURN_CODES?: string;         // "1" only in local testing: email codes come back in the reply
  GOOGLE_CERTS_URL?: string;         // local testing only; defaults to Google's real keys
};

export type User = {
  id: string;
  email: string;
  name: string;
  method: "google" | "email";
  plan: "free" | "pro" | "founder";
  billing: "monthly" | "yearly" | "pass" | null;   // "pass": Pro paid once, until ends_at
  renews_at: number | null;
  ends_at?: number | null;           // cancelled Pro or a pass: when it stops (end of the paid period)
  pass_reminded_for?: number | null; // the pass end date the "ends in 7 days" email was sent for
  welcomed_at?: number | null;       // when the welcome email went out
  renewal_reminded_for?: number | null; // the renews_at a yearly reminder was sent for
  created_at: number;
  subscription_id?: string | null;   // the Polar subscription, for Pro
  founder_seat?: number | null;      // founding members: their place, 1 to 500, in order of purchase
  is_test?: number;                  // 1 = test account: no income in the dashboard, no public founding place
  founder_order_id?: string | null;  // the Polar order of a founding purchase
  price_cents?: number | null;       // Pro: what they pay each period; founders: what they paid once (from Polar)
  suspended_at?: number | null;      // paused from the admin dashboard: no cloud, private dictation still works
  comped?: number;                   // 1 = Pro given for free from the admin dashboard (never counted as income)
  comp_until?: number | null;        // when that free Pro ends (NULL = for good)
};

export type Variables = { user: User; tokenHash: string };
