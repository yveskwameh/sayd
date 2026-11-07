import { price } from '../../data/pricing';
// Section 4, "Private and free": what is true in the app today.
// On this Mac: Apple's speech engine and on-device AI, free with no limit, nothing leaves the Mac.
// Fast: cloud speech and writing through Sayd's server, which keeps nothing. Free includes 4,000 cloud
// words a week; after that Sayd switches to private mode until Monday instead of stopping.
export const SAY = '{um} can you move the call to {uh} friday afternoon';
export const SET = 'Can you move the call to Friday afternoon?';

export const MODES = {
  mac: { name: 'On your computer', note: 'Free with no limit. Nothing leaves your computer.' },
  fast: { name: 'Fast', note: `${price.freeWords} free words a week. Nothing is kept.` },
} as const;
export type Mode = keyof typeof MODES;
