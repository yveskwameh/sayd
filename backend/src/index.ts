import { Hono } from "hono";

// Sayd's backend. The Mac app sends the cleaned-up dictation here,
// and the Worker calls the AI provider with a key the app never sees.
// Not deployed yet. Login (Better Auth) and plan limits come later;
// for now a shared app token keeps strangers out.

type Env = {
  SAYD_APP_TOKEN: string;
  GROQ_API_KEY?: string;
  CEREBRAS_API_KEY?: string;
  GEMINI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  MOONSHOT_API_KEY?: string;
  DEFAULT_PROVIDER: string;
  DEFAULT_MODEL: string;
};

type Provider = "groq" | "cerebras" | "gemini" | "anthropic" | "moonshot";

const OPENAI_ENDPOINTS: Record<Exclude<Provider, "anthropic">, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  cerebras: "https://api.cerebras.ai/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  moonshot: "https://api.moonshot.ai/v1/chat/completions",
};

function keyFor(env: Env, provider: Provider): string | undefined {
  return {
    groq: env.GROQ_API_KEY,
    cerebras: env.CEREBRAS_API_KEY,
    gemini: env.GEMINI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
    moonshot: env.MOONSHOT_API_KEY,
  }[provider];
}

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) => c.json({ ok: true }));

app.post("/v1/rewrite", async (c) => {
  // Reject anyone without the app token. Constant-time-ish compare is fine at this stage.
  const auth = c.req.header("Authorization") ?? "";
  if (!c.env.SAYD_APP_TOKEN || auth !== `Bearer ${c.env.SAYD_APP_TOKEN}`) {
    return c.json({ error: "unauthorized" }, 401);
  }

  const body = await c.req.json<{
    instructions: string;
    prompt: string;
    maxTokens?: number;
    provider?: Provider;
    model?: string;
  }>();
  if (!body.instructions || !body.prompt || body.prompt.length > 20000) {
    return c.json({ error: "bad request" }, 400);
  }

  const provider = (body.provider ?? c.env.DEFAULT_PROVIDER) as Provider;
  const model = body.model ?? c.env.DEFAULT_MODEL;
  const key = keyFor(c.env, provider);
  if (!key) return c.json({ error: `no key for ${provider}` }, 500);
  const maxTokens = Math.min(body.maxTokens ?? 800, 2000);

  const started = Date.now();
  let text = "";

  if (provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0,
        system: body.instructions,
        messages: [{ role: "user", content: body.prompt }],
      }),
    });
    if (!res.ok) return c.json({ error: `provider ${res.status}` }, 502);
    const data: any = await res.json();
    text = (data.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  } else {
    const res = await fetch(OPENAI_ENDPOINTS[provider], {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0,
        messages: [
          { role: "system", content: body.instructions },
          { role: "user", content: body.prompt },
        ],
      }),
    });
    if (!res.ok) return c.json({ error: `provider ${res.status}` }, 502);
    const data: any = await res.json();
    text = data.choices?.[0]?.message?.content ?? "";
  }

  // Never log the user's text. Only timing and provider.
  console.log(JSON.stringify({ provider, model, ms: Date.now() - started }));
  return c.json({ text, provider, model, ms: Date.now() - started });
});

export default app;
