// List prices of the AI models Sayd uses, in US dollars, for the Finance tab's cost figures.
// Change a number here when a provider changes its price. Sources checked 6 Nov 2026:
// - Groq: morphllm.com/groq-pricing (13 Oct 2026, from GroqCloud's model docs). Whisper requests are billed as at least 10 seconds.
// - Cloudflare Workers AI: developers.cloudflare.com/workers-ai/platform/pricing ($0.011 per 1,000 Neurons, 10,000 Neurons free a day).
// - Cerebras: activepieces.com (2026), used only once a CEREBRAS_API_KEY is set.

export type ModelPrice = {
  label: string
  audioPerHour?: number // speech to text, per hour of audio
  inPerMillion?: number // writing, per million input tokens
  outPerMillion?: number // writing, per million output tokens
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'groq/whisper-large-v3-turbo': { label: 'Whisper turbo (Groq)', audioPerHour: 0.04 },
  'groq/whisper-large-v3': { label: 'Whisper (Groq)', audioPerHour: 0.111 },
  'groq/openai/gpt-oss-20b': { label: 'gpt-oss-20b (Groq)', inPerMillion: 0.075, outPerMillion: 0.3 },
  'groq/openai/gpt-oss-120b': { label: 'gpt-oss-120b (Groq)', inPerMillion: 0.15, outPerMillion: 0.6 },
  'cerebras/gpt-oss-120b': { label: 'gpt-oss-120b (Cerebras)', inPerMillion: 0.35, outPerMillion: 0.75 },
  'workers-ai/@cf/openai/whisper-large-v3-turbo': { label: 'Whisper turbo (Workers AI)', audioPerHour: 0.03 },
  'workers-ai/@cf/openai/gpt-oss-20b': { label: 'gpt-oss-20b (Workers AI)', inPerMillion: 0.2, outPerMillion: 0.3 },
}

/** Workers AI: what one dollar buys in Neurons, and the free Neurons each day. */
export const NEURONS_PER_DOLLAR = 1000 / 0.011
export const WORKERS_AI_FREE_NEURONS = 10_000

/** Polar's fee on each payment (Starter plan): 5% + 50 cents. Cards from outside the US add 1.5%, not counted here. */
export const PAYMENT_FEE = { percent: 5, fixedCents: 50 }

export type Usage = { provider: string; model: string; kind: string; audioSeconds: number; billedSeconds: number; inputTokens: number; outputTokens: number }

/** What a group of calls costs at list price, in dollars. Groq bills its minimum seconds; Workers AI the real audio. */
export function listCost(u: Usage): number {
  const p = MODEL_PRICES[`${u.provider}/${u.model}`]
  if (!p) return 0
  const seconds = u.provider === 'groq' ? Math.max(u.billedSeconds, u.audioSeconds) : u.audioSeconds
  return (p.audioPerHour ?? 0) * (seconds / 3600) + (p.inPerMillion ?? 0) * (u.inputTokens / 1e6) + (p.outPerMillion ?? 0) * (u.outputTokens / 1e6)
}

/** Polar's fee on one payment of `cents`, in cents. */
export const paymentFee = (cents: number) => (cents > 0 ? Math.round((cents * PAYMENT_FEE.percent) / 100 + PAYMENT_FEE.fixedCents) : 0)

/**
 * What Sayd pays today for these calls: Groq only on a paid plan, Workers AI only above the free Neurons each day.
 * Shared by the dashboard and the backend's budget alert (backend/src/budget.ts).
 */
export function actualCost(rows: (Usage & { day: string })[], groqPlan: string): number {
  let total = 0
  const workersByDay = new Map<string, number>()
  for (const r of rows) {
    if (r.provider === 'groq') total += groqPlan === 'free' ? 0 : listCost(r)
    else if (r.provider === 'workers-ai') workersByDay.set(r.day, (workersByDay.get(r.day) ?? 0) + listCost(r))
    else total += listCost(r)
  }
  for (const dollars of workersByDay.values()) {
    const neurons = dollars * NEURONS_PER_DOLLAR
    total += Math.max(0, neurons - WORKERS_AI_FREE_NEURONS) / NEURONS_PER_DOLLAR
  }
  return total
}

/** The monthly AI budget: which figure it watches, and the share of it that sends the early warning. */
export type BudgetBasis = 'paid' | 'actual' // at paid-plan prices, or what Sayd pays today
export const BUDGET_WARN_PERCENT = 80
