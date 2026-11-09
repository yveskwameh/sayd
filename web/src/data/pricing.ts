// Sayd's prices for the whole website. Every section that shows a price reads it from here.
// The prices themselves are set in the admin dashboard (Pricing screen), which changes them on Polar and on
// Sayd's server and then rebuilds this website through a Cloudflare deploy hook. Each build reads today's
// prices from https://api.getsayd.xyz/v1/prices; if the server can't be reached, the launch prices below are used.
// The number of founding places comes from the same reply and is changed in the same screen (Yves, 7 Nov 2026).
const LAUNCH = { proMonthly: 6, proYearly: 54, foundingOnce: 79, pass3: 18, pass12: 54, foundingPlaces: 500 };

async function livePrices() {
  try {
    const res = await fetch(process.env.SAYD_PRICES_URL ?? 'https://api.getsayd.xyz/v1/prices', { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const p = (await res.json()) as { proMonthly: number; proYearly: number; founder: number; pass3?: number; pass12?: number; foundingPlaces?: number };
    if (![p.proMonthly, p.proYearly, p.founder].every((c) => Number.isInteger(c) && c >= 100)) throw new Error('bad reply');
    const pass = (c: number | undefined, fallback: number) => (Number.isInteger(c) && c! >= 100 ? c! / 100 : fallback);
    const places = Number.isInteger(p.foundingPlaces) && p.foundingPlaces! > 0 ? p.foundingPlaces! : LAUNCH.foundingPlaces;
    return { proMonthly: p.proMonthly / 100, proYearly: p.proYearly / 100, foundingOnce: p.founder / 100, pass3: pass(p.pass3, LAUNCH.pass3), pass12: pass(p.pass12, LAUNCH.pass12), foundingPlaces: places };
  } catch (e) {
    console.warn(`[pricing] Couldn't read today's prices (${(e as Error).message}), using the launch prices.`);
    return LAUNCH;
  }
}

// How many founding places are taken at build time (Yves, 9 Nov 2026: a live counter). Visitors' browsers then
// ask the server again (FoundingLeft.astro), so the number stays right between rebuilds. Null if unreachable.
async function foundingTaken(): Promise<number | null> {
  try {
    const res = await fetch(process.env.SAYD_FOUNDING_URL ?? 'https://api.getsayd.xyz/v1/founding', { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const j = (await res.json()) as { taken?: number };
    return Number.isInteger(j.taken) && j.taken! >= 0 ? j.taken! : null;
  } catch { return null; }
}
export const FOUNDING_TAKEN = await foundingTaken();

export const PRICING = {
  currency: '$',
  ...(await livePrices()), // proMonthly, proYearly (per year), foundingOnce, pass3 and pass12 (Pro passes, paid once) in dollars, and foundingPlaces (how many in total)
  freeCloudWords: 4000,   // Free cloud words each week
  guaranteeDays: 30,      // Money-back guarantee on Pro and Founding (Yves, 5 Nov 2026)
};

const fmt = (n: number) => `${PRICING.currency}${Number.isInteger(n) ? n : n.toFixed(2)}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
export const price = {
  monthly: fmt(PRICING.proMonthly),                                   // $6
  yearly: fmt(PRICING.proYearly),                                     // $54
  yearlyPerMonth: fmt(round2(PRICING.proYearly / 12)),                        // $4.50
  yearlySaving: fmt(round2(PRICING.proMonthly * 12 - PRICING.proYearly)),     // $18
  yearlySavingPct: Math.round((1 - PRICING.proYearly / (PRICING.proMonthly * 12)) * 100), // 25
  founding: fmt(PRICING.foundingOnce),                                // $79
  pass3: fmt(PRICING.pass3),                                          // $18, Pro for 3 months, paid once
  pass12: fmt(PRICING.pass12),                                        // $54, Pro for 12 months, paid once
  pass3PerMonth: fmt(round2(PRICING.pass3 / 3)),                      // $6
  pass12PerMonth: fmt(round2(PRICING.pass12 / 12)),                   // $4.50
  places: PRICING.foundingPlaces.toLocaleString('en-US'),             // 500
  freeWords: PRICING.freeCloudWords.toLocaleString('en-US'),          // 4,000
  guarantee: `${PRICING.guaranteeDays}-day money-back guarantee`,
};
