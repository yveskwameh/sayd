// Sayd's prices for the whole website. Change a number here and every section that shows it updates.
// The Mac app and Paddle keep their own prices; keep them in step with this file (see the Project doc
// claude/sayd-decisions.md, "Plans and money").
export const PRICING = {
  currency: '$',
  proMonthly: 6,          // Pro, paid monthly
  proYearly: 54,          // Pro, paid yearly (Yves, 5 Nov 2026; was 48)
  foundingOnce: 79,       // Founding member, paid once
  foundingPlaces: 500,    // Founding places in total
  freeCloudWords: 4000,   // Free cloud words each week
  guaranteeDays: 30,      // Money-back guarantee on Pro and Founding (Yves, 5 Nov 2026)
};

const fmt = (n: number) => `${PRICING.currency}${Number.isInteger(n) ? n : n.toFixed(2)}`;
export const price = {
  monthly: fmt(PRICING.proMonthly),                                   // $6
  yearly: fmt(PRICING.proYearly),                                     // $54
  yearlyPerMonth: fmt(PRICING.proYearly / 12),                        // $4.50
  yearlySaving: fmt(PRICING.proMonthly * 12 - PRICING.proYearly),     // $18
  yearlySavingPct: Math.round((1 - PRICING.proYearly / (PRICING.proMonthly * 12)) * 100), // 25
  founding: fmt(PRICING.foundingOnce),                                // $79
  places: PRICING.foundingPlaces.toLocaleString('en-US'),             // 500
  freeWords: PRICING.freeCloudWords.toLocaleString('en-US'),          // 4,000
  guarantee: `${PRICING.guaranteeDays}-day money-back guarantee`,
};
