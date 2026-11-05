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
  PADDLE_WEBHOOK_SECRET?: string;    // from Paddle, Developer tools > Notifications
  PADDLE_API_KEY?: string;           // from Paddle, Developer tools > Authentication (server-side API key)

  // Plain settings (wrangler.toml [vars])
  GOOGLE_CLIENT_IDS: string;         // comma-separated Google OAuth client ids allowed to sign in
  EMAIL_FROM: string;                // e.g. "Sayd <signin@getsayd.xyz>"
  PUBLIC_URL?: string;               // this Worker's address; emails load the logo and fonts from PUBLIC_URL/email
  CHECKOUT_URL?: string;             // the website's checkout page (getsayd.xyz/checkout); falls back to this Worker's /checkout
  ADMIN_EMAILS?: string;             // comma-separated; these accounts can use /v1/admin routes
  REPLY_TO?: string;                 // where replies to Sayd's emails go (hello@getsayd.xyz)
  DEFAULT_PROVIDER: string;          // writing model for Free
  DEFAULT_MODEL: string;
  PRO_PROVIDER: string;              // writing model for Pro ("priority speed"): the fastest host
  PRO_MODEL: string;
  PRO_FALLBACK_PROVIDER?: string;    // Pro's second choice when the first host fails or has no key
  PRO_FALLBACK_MODEL?: string;
  FREE_WEEKLY_WORDS: string;         // "4000"
  PADDLE_PRICE_MONTHLY?: string;     // Paddle price ids, filled in once Paddle is set up
  PADDLE_PRICE_YEARLY?: string;
  PADDLE_PRICE_FOUNDER?: string;
  PADDLE_ENV?: string;               // "sandbox" (test payments) or "live"
  PADDLE_CLIENT_TOKEN?: string;      // public client-side token for Paddle.js on the checkout page
  DEV_RETURN_CODES?: string;         // "1" only in local testing: email codes come back in the reply
  GOOGLE_CERTS_URL?: string;         // local testing only; defaults to Google's real keys
};

export type User = {
  id: string;
  email: string;
  name: string;
  method: "google" | "email";
  plan: "free" | "pro" | "founder";
  billing: "monthly" | "yearly" | null;
  renews_at: number | null;
  ends_at?: number | null;           // cancelled Pro: when it stops (end of the paid period)
  welcomed_at?: number | null;       // when the welcome email went out
  renewal_reminded_for?: number | null; // the renews_at a yearly reminder was sent for
  created_at: number;
  paddle_customer_id?: string | null;
  paddle_subscription_id?: string | null;
};

export type Variables = { user: User; tokenHash: string };
