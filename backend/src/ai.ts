// Calls the AI providers with keys only the Worker knows. The app never sees a key.
// Nothing the user said or wrote is logged or stored: only timings and status codes.

import type { Env, User } from "./env";
import { noteCall, noteLimits, wavSeconds, type Background } from "./stats";

export type Provider = "groq" | "cerebras" | "gemini" | "anthropic" | "moonshot" | "workers-ai";

const OPENAI_ENDPOINTS: Record<Exclude<Provider, "anthropic" | "workers-ai">, string> = {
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
    "workers-ai": env.AI ? "binding" : undefined,
  }[provider];
}

export type ModelChoice = { provider: Provider; model: string };

/** The free backup on Cloudflare Workers AI (zero data retention, 10,000 free Neurons a day). */
const WORKERS_AI_TEXT: ModelChoice = { provider: "workers-ai", model: "@cf/openai/gpt-oss-20b" };
const WORKERS_AI_WHISPER = "@cf/openai/whisper-large-v3-turbo";

/** Pulls the answer out of a Workers AI reply, whichever shape the model returns. */
function workersAIText(res: unknown): string {
  const r = res as {
    response?: string;
    output_text?: string;
    choices?: { message?: { content?: string } }[];
    output?: { type?: string; content?: { type?: string; text?: string }[] }[];
  };
  if (typeof r?.output_text === "string") return r.output_text;
  if (typeof r?.response === "string") return r.response;
  const choice = r?.choices?.[0]?.message?.content;
  if (typeof choice === "string") return choice;
  const parts = (r?.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text" && typeof c.text === "string")
    .map((c) => c.text as string);
  return parts.join("");
}

async function runWorkersAI(env: Env, model: string, input: Record<string, unknown>): Promise<unknown> {
  if (!env.AI) throw new ProviderError(503);
  try {
    return await env.AI.run(model as Parameters<Ai["run"]>[0], input as never);
  } catch {
    throw new ProviderError(502);
  }
}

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
  // Everyone's last resort: Cloudflare's own models, free up to a daily allowance, no data kept.
  if (env.AI) list.push(WORKERS_AI_TEXT);
  const usable = list.filter((m) => keyFor(env, m.provider));
  return usable.length ? usable : [free];
}

/** Tries each model in turn until one answers. Returns the text and which model wrote it. */
export async function chatFirst(
  env: Env,
  choices: ModelChoice[],
  instructions: string,
  prompt: string,
  maxTokens: number,
  bg?: Background
): Promise<{ text: string } & ModelChoice> {
  let last: unknown = new ProviderError(503);
  for (const choice of choices) {
    const started = Date.now();
    try {
      const { text, inputTokens, outputTokens } = await chat(env, choice.provider, choice.model, instructions, prompt, maxTokens, bg);
      noteCall(env, bg, { ...choice, kind: "chat", ok: true, ms: Date.now() - started, inputTokens, outputTokens });
      return { text, ...choice };
    } catch (err) {
      last = err;
      if (err instanceof ProviderError && err.status !== 503) noteCall(env, bg, { ...choice, kind: "chat", ok: false, ms: Date.now() - started });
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
  maxTokens: number,
  bg?: Background
): Promise<ChatReply> {
  const key = keyFor(env, provider);
  if (!key) throw new ProviderError(503);

  if (provider === "workers-ai") {
    const res = await runWorkersAI(env, model, {
      instructions,
      input: prompt,
      max_output_tokens: maxTokens,
      reasoning: { effort: "low" },
    });
    const text = workersAIText(res).trim();
    if (!text) throw new ProviderError(502);
    const u = (res as { usage?: { prompt_tokens?: number; completion_tokens?: number } }).usage;
    return { text, inputTokens: u?.prompt_tokens ?? estimateTokens(instructions + prompt), outputTokens: u?.completion_tokens ?? estimateTokens(text) };
  }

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
    const data = (await res.json()) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    const text = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    return { text, inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 };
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
  noteLimits(env, bg, provider, model, res.headers);
  if (!res.ok) throw new ProviderError(res.status);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const text = data.choices?.[0]?.message?.content ?? "";
  // Token counts for the admin dashboard's cost figures. Never the text itself.
  return { text, inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 };
}

type ChatReply = { text: string; inputTokens: number; outputTokens: number };
/** About 4 characters a token, for replies that don't report their own counts. */
const estimateTokens = (text: string) => Math.ceil(text.length / 4);

const WHISPER_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];

/** Whisper on Groq. The audio is passed straight through and never stored. */
async function transcribeGroq(env: Env, audio: Blob, vocabularyPrompt: string, bg?: Background): Promise<string> {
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
    const started = Date.now();
    const res = await send("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: form,
    });
    noteLimits(env, bg, "groq", model, res.headers);
    noteCall(env, bg, { provider: "groq", model, kind: "transcribe", ok: res.ok, ms: Date.now() - started, audioSeconds: res.ok ? wavSeconds(audio.size) : 0 });
    if (res.ok) return (((await res.json()) as { text?: string }).text ?? "").trim();
    lastStatus = res.status;
    // A retired or renamed model: try the next one. Anything else: stop.
    if (res.status !== 400 && res.status !== 404) break;
  }
  throw new ProviderError(lastStatus);
}

/**
 * Speech to text: Whisper on Groq, and if Groq is busy, out of quota or down,
 * the same Whisper model on Cloudflare Workers AI (free daily allowance, no data kept).
 */
export async function transcribe(env: Env, audio: Blob, vocabularyPrompt: string, bg?: Background): Promise<string> {
  try {
    return await transcribeGroq(env, audio, vocabularyPrompt, bg);
  } catch (err) {
    if (!(err instanceof ProviderError) || !env.AI) throw err;
    console.log(JSON.stringify({ event: "provider_fallback", provider: "groq", kind: "transcribe", status: err.status }));
    const bytes = new Uint8Array(await audio.arrayBuffer());
    let binary = "";
    for (let k = 0; k < bytes.length; k += 0x8000) binary += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    const started = Date.now();
    try {
      const res = (await runWorkersAI(env, WORKERS_AI_WHISPER, {
        audio: btoa(binary),
        language: "en",
        ...(vocabularyPrompt ? { initial_prompt: vocabularyPrompt.slice(0, 800) } : {}),
      })) as { text?: string };
      noteCall(env, bg, { provider: "workers-ai", model: WORKERS_AI_WHISPER, kind: "transcribe", ok: true, ms: Date.now() - started, audioSeconds: wavSeconds(audio.size) });
      return (res?.text ?? "").trim();
    } catch (fallbackErr) {
      noteCall(env, bg, { provider: "workers-ai", model: WORKERS_AI_WHISPER, kind: "transcribe", ok: false, ms: Date.now() - started });
      throw fallbackErr;
    }
  }
}
