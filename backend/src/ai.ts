// Calls the AI providers with keys only the Worker knows. The app never sees a key.
// Nothing the user said or wrote is logged or stored: only timings and status codes.

import type { Env, User } from "./env";

export type Provider = "groq" | "cerebras" | "gemini" | "anthropic" | "moonshot";

const OPENAI_ENDPOINTS: Record<Exclude<Provider, "anthropic">, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  cerebras: "https://api.cerebras.ai/v1/chat/completions",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  moonshot: "https://api.moonshot.ai/v1/chat/completions",
};

export class ProviderError extends Error {
  constructor(public status: number) {
    super(`provider ${status}`);
  }
}

/** fetch, but a network failure becomes a clean ProviderError instead of a crash. */
async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ProviderError(502);
  }
}

function keyFor(env: Env, provider: Provider): string | undefined {
  return {
    groq: env.GROQ_API_KEY,
    cerebras: env.CEREBRAS_API_KEY,
    gemini: env.GEMINI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
    moonshot: env.MOONSHOT_API_KEY,
  }[provider];
}

export type ModelChoice = { provider: Provider; model: string };

/**
 * Which models to try, in order. The app can't choose.
 * Pro ("priority speed"): the fastest host first (Cerebras), then the same model on Groq, then the Free model,
 * so Pro is never slower or less reliable than Free. Free: the default model.
 * A choice whose provider has no key on the server is skipped, so adding a key switches it on.
 */
export function modelsFor(env: Env, user: User): ModelChoice[] {
  const free: ModelChoice = { provider: env.DEFAULT_PROVIDER as Provider, model: env.DEFAULT_MODEL };
  const list: ModelChoice[] =
    user.plan === "free"
      ? [free]
      : [
          { provider: (env.PRO_PROVIDER || env.DEFAULT_PROVIDER) as Provider, model: env.PRO_MODEL || env.DEFAULT_MODEL },
          ...(env.PRO_FALLBACK_PROVIDER && env.PRO_FALLBACK_MODEL
            ? [{ provider: env.PRO_FALLBACK_PROVIDER as Provider, model: env.PRO_FALLBACK_MODEL }]
            : []),
          free,
        ];
  const usable = list.filter((m) => keyFor(env, m.provider));
  return usable.length ? usable : [free];
}

/** Tries each model in turn until one answers. Returns the text and which model wrote it. */
export async function chatFirst(
  env: Env,
  choices: ModelChoice[],
  instructions: string,
  prompt: string,
  maxTokens: number
): Promise<{ text: string } & ModelChoice> {
  let last: unknown = new ProviderError(503);
  for (const choice of choices) {
    try {
      const text = await chat(env, choice.provider, choice.model, instructions, prompt, maxTokens);
      return { text, ...choice };
    } catch (err) {
      last = err;
      if (!(err instanceof ProviderError)) throw err;
      console.log(JSON.stringify({ event: "provider_fallback", provider: choice.provider, status: err.status }));
    }
  }
  throw last;
}

export async function chat(
  env: Env,
  provider: Provider,
  model: string,
  instructions: string,
  prompt: string,
  maxTokens: number
): Promise<string> {
  const key = keyFor(env, provider);
  if (!key) throw new ProviderError(503);

  if (provider === "anthropic") {
    const res = await send("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0,
        system: instructions,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) throw new ProviderError(res.status);
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    return (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  }

  const body: Record<string, unknown> = {
    model,
    max_tokens: maxTokens,
    temperature: 0,
    messages: [
      { role: "system", content: instructions },
      { role: "user", content: prompt },
    ],
  };
  // Reasoning models think before answering, which adds delay. Keep it minimal.
  if (model.includes("gpt-oss")) body.reasoning_effort = "low";

  const res = await send(OPENAI_ENDPOINTS[provider], {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ProviderError(res.status);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

const WHISPER_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];

/** Whisper on Groq. The audio is passed straight through and never stored. */
export async function transcribe(env: Env, audio: Blob, vocabularyPrompt: string): Promise<string> {
  if (!env.GROQ_API_KEY) throw new ProviderError(503);
  let lastStatus = 502;
  for (const model of WHISPER_MODELS) {
    const form = new FormData();
    form.append("model", model);
    form.append("language", "en");
    form.append("temperature", "0");
    form.append("response_format", "json");
    if (vocabularyPrompt) form.append("prompt", vocabularyPrompt.slice(0, 800));
    form.append("file", audio, "audio.wav");
    const res = await send("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: form,
    });
    if (res.ok) return (((await res.json()) as { text?: string }).text ?? "").trim();
    lastStatus = res.status;
    // A retired or renamed model: try the next one. Anything else: stop.
    if (res.status !== 400 && res.status !== 404) break;
  }
  throw new ProviderError(lastStatus);
}
