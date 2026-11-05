// The FAQ's six questions (from the website plan) and their answers. Every answer is true in the app today.
// Used by the FAQ section and its FAQPage structured data. Prices come from pricing.ts.
import { price } from './pricing';

export const FAQ = [
  { q: 'Is it free?', a: `Yes. Dictation on your Mac is free with no word limit, and the free plan includes ${price.freeWords} cloud words a week. Pro is ${price.monthly} a month or ${price.yearly} a year, with a ${price.guarantee}.` },
  { q: 'Why do I need an account?', a: 'Your account keeps your plan and counts your free cloud words each week. Sign in with Google or a 6-digit email code. Your account never holds your audio or what you say.' },
  { q: 'Which Macs does it run on?', a: 'Any Mac running macOS 26 or later.' },
  { q: 'Does it keep my audio?', a: 'No. On your Mac, nothing leaves it. With Fast, your words pass through Sayd to be written and are never kept. Your history stays on your Mac.' },
  { q: 'Does it work offline?', a: 'Yes. Sayd writes on your Mac with no internet. You need a connection to sign in and to use Fast.' },
  { q: 'How is it different from Wispr Flow?', a: `Sayd is free with no limit on your Mac, keeps nothing by default and turns Pidgin into clear English. Pro is ${price.monthly} a month instead of $15. Wispr Flow runs in the cloud, with a weekly limit on its free plan.` },
];
