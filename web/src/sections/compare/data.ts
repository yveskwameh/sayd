import { PRICING, price } from '../../data/pricing';
// Section 5, "How it compares": facts only, checked on each company's own pages on 5 Nov 2026.
// Review every quarter (competitor prices change). Sources:
// Wispr Flow: wisprflow.ai/pricing (Pro $15 a month, $12 a month yearly), docs.wisprflow.ai Privacy Mode
//   (dictation is processed on Wispr's servers; Privacy Mode keeps nothing but is off by default for individuals).
//   Free plan: "limited words per week" (about 2,000 on desktop, per third-party write-ups).
// Superwhisper: superwhisper.com/docs/billing/plans ($8.49 a month, $84.99 a year, $249.99 lifetime;
//   free plan = unlimited local Whisper models, no AI modes; cloud models are Pro).
// Apple Dictation: free and built in; on-device in supported setups; no per-app formatting, no custom vocabulary.
export const UPDATED = 'November 2026';

export const ROWS = ['Where it runs', 'Free plan', 'Cleans up your words', 'Paid plan'] as const;

export const SAYD = {
  name: 'Sayd',
  cells: ['On your computer, or the cloud with Fast', `Unlimited on your computer, plus ${price.freeWords} cloud words a week`, 'Yes, in every app, with a style for each', `${price.monthly} a month or ${price.yearly} a year`],
};

export const RIVALS = [
  {
    id: 'wispr-flow', name: 'Wispr Flow', href: '/vs/wispr-flow',
    cells: ['In the cloud', 'A limited number of words a week', 'Yes', '$15 a month or $144 a year'],
    yearly: 144, free: 'Limited words a week',
  },
  {
    id: 'superwhisper', name: 'Superwhisper', href: '/vs/superwhisper',
    cells: ['On your Mac, cloud models on Pro', 'Unlimited on your Mac, without AI cleanup', 'Yes, with AI modes on Pro', '$8.49 a month, $84.99 a year or $249.99 once'],
    yearly: 84.99, free: 'Unlimited on your Mac, no AI cleanup',
  },
  {
    id: 'apple-dictation', name: 'Apple Dictation', href: '/vs/apple-dictation',
    cells: ['On your Mac in most setups', 'Free and built in', 'No, it types what you say', 'Free'],
    yearly: 0, free: 'Free and built in, no cleanup',
  },
];
export const SAYD_YEARLY = PRICING.proYearly;
export const SAYD_FREE = `Unlimited on your computer, plus ${price.freeWords} cloud words a week`;

// Option C, round 2 (Yves, 5 Nov 2026): the key points as a picture, then the offer.
// Three things people weigh, true for each app as of November 2026. A "no" always carries its honest reason.
export const POINTS = ['Free with no limit on your computer', 'Cleans up your words, free', 'Keeps nothing by default'] as const;
export const SHORT = ['No limit', 'Free cleanup', 'Keeps nothing'] as const;
export const MATRIX = [
  { id: 'sayd', name: 'Sayd', yearly: PRICING.proYearly, marks: [[true, ''], [true, ''], [true, '']] },
  { id: 'wispr-flow', name: 'Wispr Flow', yearly: 144, marks: [[false, 'Weekly word limit'], [true, 'Within the limit'], [false, 'Privacy Mode is off by default']] },
  { id: 'superwhisper', name: 'Superwhisper', yearly: 84.99, marks: [[true, ''], [false, 'Pro only'], [true, '']] },
  { id: 'apple-dictation', name: 'Apple Dictation', yearly: 0, marks: [[true, ''], [false, 'Types what you say'], [true, 'In most setups']] },
] as const;

// The offer, built on Hormozi's value equation: the dream outcome, proof it works, no wait, no effort,
// then scarcity (founding places) and a price anchor. Every line is true in the app today.
export const OFFER = {
  title: 'Talk. Clean writing lands in any app.',
  free: [
    'Free forever on your computer, no word limit',
    `${price.freeWords} cloud words a week, free`,
    'Filler, repeats and punctuation fixed as you talk',
    'Pidgin to English included',
    'No card needed',
  ],
  pro: `Pro is ${price.monthly} a month, or ${price.yearly} a year (${price.yearlyPerMonth} a month, ${price.yearlySavingPct}% off): unlimited cloud words, Polish and Structure styles, and AI summaries.`,
  founding: `Founding members pay ${price.founding} once and keep Pro. Only ${price.places} places.`,
  guarantee: `${price.guarantee} on Pro, Pro passes and Founding. Not happy, get every cent back.`,
  anchor: 'Wispr Flow Pro is $144 every year.',
};
