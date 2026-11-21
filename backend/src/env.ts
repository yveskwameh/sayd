// Everything the Worker reads from Cloudflare. Secrets are set with `wrangler secret put`
// (or by the GitHub deploy workflow), never written in files.

export type Env = {
  DB: D1Database;
  AI?: Ai;                           // Cloudflare Workers AI: the free backup when Groq is busy or out of quota
  RL_AUTH?: RateLimit;               // Cloudflare rate limiter: sign-in routes, per address (wrangler.toml [[ratelimits]])
  RL_PUBLIC?: RateLimit;             // Cloudflare rate limiter: other routes without an account (gifts, usage counts)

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
  REVIEW_CODE?: string;              // 6 digits: the fixed sign-in code for REVIEW_EMAIL (store reviewers), never emailed
  APPLE_PRIVATE_KEY?: string;        // Sign in with Apple key (.p8, PEM): signs the client secret for revoking on account deletion
  APPSTORE_PRIVATE_KEY?: string;     // App Store Connect In-App Purchase key (.p8, PEM): the App Store Server API (appstore.ts)
  PLAY_SERVICE_ACCOUNT?: string;     // Google Cloud service account JSON key with Play Console access (Pro bought on Android, play.ts)
  GOOGLE_DESKTOP_SECRET?: string;    // the "Sayd Windows" Desktop app client's secret: the Windows app's Google code swap          // sayd-web's Cloudflare deploy hook: rebuilds the website after a price change

  // Plain settings (wrangler.toml [vars])
  GOOGLE_CLIENT_IDS: string;         // comma-separated Google OAuth client ids allowed to sign in
  GOOGLE_DESKTOP_CLIENT_ID?: string; // the "Sayd Windows" Desktop app client (its secret is GOOGLE_DESKTOP_SECRET)
  EMAIL_FROM: string;                // e.g. "Sayd <signin@getsayd.xyz>"
  PUBLIC_URL?: string;               // this Worker's address; emails load the logo and fonts from PUBLIC_URL/email
  SITE_URL?: string;                 // the website (https://getsayd.xyz): checkout success and return pages, portal return
  REVIEW_EMAIL?: string;             // the store review account (review@getsayd.xyz); its code is REVIEW_CODE
  ADMIN_EMAILS?: string;             // comma-separated; these accounts can use /v1/admin routes
  REPLY_TO?: string;                 // where replies to Sayd's emails go (hello@getsayd.xyz)
  FEEDBACK_TO?: string;              // where feedback from the apps is emailed; falls back to REPLY_TO
  ALERTS_TO?: string;                // where the owner's alerts go (AI budget); falls back to REPLY_TO
  DEFAULT_PROVIDER: string;          // writing model for Free
  DEFAULT_MODEL: string;
  PRO_PROVIDER: string;              // writing model for Pro ("priority speed"): the fastest host
  PRO_MODEL: string;
  PRO_FALLBACK_PROVIDER?: string;    // Pro's second choice when the first host fails or has no key
  PRO_FALLBACK_MODEL?: string;
  FREE_WEEKLY_WORDS: string;         // "4000"
  FREE_TASTE_WORDS?: string;         // "1000": Free's weekly taste of Pro styles, counted by the server
  RATE_PER_MINUTE?: string;          // "30": requests a minute per account on each AI route
  RATE_PER_DAY?: string;             // "2000": requests a day per account on each AI route
  FREE_DAILY_CHARS?: string;         // "300000": characters a day a Free account may send to the writing model
  PRO_DAILY_CHARS?: string;          // "3000000": the same for Pro
  POLAR_PRODUCT_MONTHLY?: string;    // Polar product ids (Sayd Pro Monthly, Pro Yearly, Founding Member)
  POLAR_PRODUCT_YEARLY?: string;
  POLAR_PRODUCT_FOUNDER?: string;
  POLAR_PRODUCT_PASS3?: string;      // Pro passes, paid once: 3 months and 12 months (empty until the products exist on Polar)
  POLAR_PRODUCT_PASS12?: string;
  POLAR_ENV?: string;
  APPSTORE_KEY_ID?: string;          // the In-App Purchase key's id (App Store Connect › Users and Access › Integrations)
  APPSTORE_ISSUER_ID?: string;       // the issuer id shown on that page
  APPSTORE_PRODUCT_MONTHLY?: string; // App Store product ids: Pro monthly and yearly (one subscription group) and Founding member
  APPSTORE_PRODUCT_YEARLY?: string;
  APPSTORE_PRODUCT_FOUNDER?: string;
  APPSTORE_API_URL?: string;         // local testing only; defaults to Apple's live, then sandbox, server
  PLAY_PACKAGE?: string;             // the Android app on Google Play (com.yveskwameh.sayd)
  PLAY_PRODUCT_PRO?: string;         // Play subscription with base plans "monthly" and "yearly" (empty until set up in Play Console)
  PLAY_PRODUCT_FOUNDER?: string;     // Play one-time product: Founding member
  PLAY_API_URL?: string;             // local testing only; defaults to https://androidpublisher.googleapis.com
  PLAY_TOKEN_URL?: string;           // local testing only; defaults to Google's token address                // "sandbox" (test payments) or "live"
  DEV_RETURN_CODES?: string;         // "1" only in local testing: email codes come back in the reply
  GOOGLE_CERTS_URL?: string;         // local testing only; defaults to Google's real keys
  APPLE_SERVICES_ID?: string;        // Sign in with Apple web client id (Services ID), e.g. com.yveskwameh.sayd.signin
  APPLE_APP_ID?: string;             // the primary App ID (com.yveskwameh.sayd); Apple's notifications are addressed to it
  APPLE_TEAM_ID?: string;            // Apple Developer team id (L3QP7R7FMZ)
  APPLE_KEY_ID?: string;             // id of the Sign in with Apple key (its private key is APPLE_PRIVATE_KEY)
  APPLE_KEYS_URL?: string;           // local testing only; defaults to Apple's real keys
  APPLE_AUTH_URL?: string;           // local testing only; defaults to https://appleid.apple.com
};

export type User = {
  id: string;
  email: string;
  name: string;
  method: "google" | "email" | "apple";
  plan: "free" | "pro" | "founder";
  billing: "monthly" | "yearly" | "pass" | null;   // "pass": Pro paid once, until ends_at
  renews_at: number | null;
  ends_at?: number | null;           // cancelled Pro or a pass: when it stops (end of the paid period)
  pass_reminded_for?: number | null; // the pass end date the "ends in 7 days" email was sent for
  welcomed_at?: number | null;       // when the welcome email went out
  renewal_reminded_for?: number | null; // the renews_at a yearly reminder was sent for
  created_at: number;
  subscription_id?: string | null;   // the Polar subscription, or "play:<token>" for Pro bought on Google Play, "appstore:<id>" on the App Store
  founder_seat?: number | null;      // founding members: their place, 1 to 500, in order of purchase
  is_test?: number;                  // 1 = test account: no income in the dashboard, no public founding place
  founder_order_id?: string | null;  // the Polar order of a founding purchase
  price_cents?: number | null;       // Pro: what they pay each period; founders: what they paid once (from Polar)
  suspended_at?: number | null;      // paused from the admin dashboard: no cloud, private dictation still works
  comped?: number;                   // 1 = Pro given for free from the admin dashboard (never counted as income)
  comp_until?: number | null;        // when that free Pro ends (NULL = for good)
  apple_sub?: string | null;         // Apple's id for the person, once they sign in with Apple
  apple_refresh?: string | null;     // Apple's refresh token, encrypted (only to tell Apple when the account is deleted)
};

export type Variables = { user: User; tokenHash: string };
