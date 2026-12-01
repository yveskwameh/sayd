import { price } from '../../data/pricing';
// Section 5, "How it compares": facts only, checked on each company's own pages on 5 Nov 2026.
// Review every quarter (competitor prices change). Sources:
// Wispr Flow: wisprflow.ai/pricing (Pro $15 a month, $12 a month yearly), docs.wisprflow.ai Privacy Mode
//   (dictation is processed on Wispr's servers; Privacy Mode keeps nothing but is off by default for individuals).
//   Free plan: "limited words per week" (about 2,000 on desktop, per third-party write-ups).
// Superwhisper: superwhisper.com/docs/billing/plans ($8.49 a month, $84.99 a year, $249.99 lifetime;
//   free plan = unlimited local Whisper models, no AI modes; cloud models are Pro).
// Apple Dictation: free and built in; on-device in supported setups; no per-app formatting, no custom vocabulary.
export const UPDATED = 'November 2026';

// "Words that land" (options 1 and 4 together): Sayd's points land as neat word blocks on the brand card,
// the others' limits tumble into a pile, and every rival's name and price sits under the pile.
export const LAND = {
  // Every line is true in the app today (Mac, Windows and iPhone).
  sayd: ['No word limit', 'Cleans up free', 'Keeps nothing', 'Every app', 'A style for each app', 'Your own words', 'Works offline', 'Pidgin to English', 'Mac, Windows, iPhone'],
  // Facts from each app's own pages (see the sources at the top of this file), checked November 2026.
  others: [
    { w: 'Weekly word limit', app: 'Wispr Flow' },
    { w: 'Cleanup on Pro only', app: 'Superwhisper' },
    { w: 'Types what you say', app: 'Apple Dictation' },
    { w: 'Privacy Mode off', app: 'Wispr Flow' },
    { w: 'Cloud models on Pro', app: 'Superwhisper' },
    { w: 'No custom words', app: 'Apple Dictation' },
    { w: 'Runs in the cloud', app: 'Wispr Flow' },
    { w: 'One style everywhere', app: 'Apple Dictation' },
  ],
  // Option C with monthly prices (Yves, 9 Nov 2026): what each Pro costs billed monthly, Sayd first.
  prices: [
    { name: 'Sayd Pro', v: price.monthly, per: 'a month', me: true },
    { name: 'Superwhisper Pro', v: '$8.49', per: 'a month' },
    { name: 'Wispr Flow Pro', v: '$15', per: 'a month' },
    { name: 'Apple Dictation', v: 'Free', per: 'no cleanup' },
  ],
};
