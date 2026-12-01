// Answer pages (/guides/...), Yves approved all five on 9 Nov 2026. Each answers one question people ask search
// engines and AI assistants, with the answer in the first two sentences, then the options, how to pick and questions.
// Facts about other apps come from src/data/vs.ts and their own pages (checked on CHECKED); review every quarter.
import { price } from './pricing';
import { CHECKED } from './vs';

export { CHECKED };

export interface Guide {
  slug: string;
  title: string;        // under 60 characters
  description: string;  // under 160 characters
  h1: string;
  answer: string;       // the short answer, two sentences
  options: { name: string; price: string; free: string; bestFor: string; me?: boolean; href?: string }[];
  sections: { h: string; p: string }[];
  faq: { q: string; a: string }[];
  sources: { label: string; url: string }[];
}

const SAYD = (bestFor: string) => ({ name: 'Sayd', price: `Free; Pro ${price.monthly} a month`, free: `Unlimited on your computer, plus ${price.freeWords} cloud words a week`, bestFor, me: true, href: '/download' });
const WISPR = { name: 'Wispr Flow', price: '$15 a month', free: 'A limited number of words a week', bestFor: 'Dictation on your phone as well', href: '/vs/wispr-flow' };
const SUPER = { name: 'Superwhisper', price: '$8.49 a month', free: 'Unlimited local dictation, no AI cleanup', bestFor: 'Transcribing files and meetings', href: '/vs/superwhisper' };
const APPLE = { name: 'Apple Dictation', price: 'Free, built in', free: 'Yes, no account', bestFor: 'Short notes with nothing to install', href: '/vs/apple-dictation' };
const WINVT = { name: 'Windows Voice Typing', price: 'Free, built in', free: 'Yes, no account', bestFor: 'Quick notes with nothing to install', href: '/vs/windows-voice-typing' };

const S = {
  wispr: { label: 'Wispr Flow pricing', url: 'https://wisprflow.ai/pricing' },
  superwhisper: { label: 'Superwhisper plans', url: 'https://superwhisper.com/docs/billing/plans' },
  apple: { label: 'Apple: use Dictation on Mac', url: 'https://support.apple.com/guide/mac-help/use-dictation-mh40584/mac' },
  windows: { label: 'Microsoft: use voice typing on your PC', url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f' },
};

export const GUIDES: Guide[] = [
  {
    slug: 'best-free-dictation-app-mac',
    title: 'The best free dictation app for Mac in 2026',
    description: `Sayd is a free dictation app for Mac with no word limit that removes filler and adds punctuation in any app. How it compares with Apple Dictation and others.`,
    h1: 'What is the best free dictation app for Mac?',
    answer: `Sayd is the best free dictation app for Mac if you want clean writing: it is free with no word limit, works in any app, and removes filler words and fixes punctuation as you talk. Apple Dictation is free and built in, but it types every filler and leaves the cleanup to you.`,
    options: [SAYD('Clean writing in any app, free'), APPLE, SUPER, WISPR],
    sections: [
      { h: 'What "free" really means', p: `Most dictation apps are free until a weekly word limit runs out. Sayd's free plan has no limit for dictation on your Mac, and adds ${price.freeWords} cloud words a week for the fastest mode. Apple Dictation is free with no limit too, but it doesn't clean up what you say.` },
      { h: 'What to look for', p: 'Check four things: whether it works in every app (email, Slack, ChatGPT, Notion), whether it removes filler and handles corrections like "no wait", whether your words stay private, and what happens when a free limit ends.' },
      { h: 'How to try Sayd on your Mac', p: 'Download Sayd, allow the microphone and accessibility, then hold Right Option in any app, talk and let go. Sayd works on macOS 14 or later.' },
    ],
    faq: [
      { q: 'Is Sayd really free on Mac?', a: `Yes. Dictation on your Mac is free with no word limit, and the free plan includes ${price.freeWords} cloud words a week. Pro is ${price.monthly} a month if you want unlimited cloud words and the Polish and Structure styles.` },
      { q: 'Is Sayd better than Apple Dictation?', a: 'For writing, yes: Sayd removes filler, handles corrections and adds punctuation in every app. For a quick note with nothing to install, Apple Dictation is fine.' },
      { q: 'Does it work offline?', a: 'Yes. In private mode, Sayd turns speech into text and tidies it on your Mac, with nothing sent anywhere.' },
    ],
    sources: [S.apple, S.superwhisper, S.wispr],
  },
  {
    slug: 'best-dictation-app-windows-11',
    title: 'The best dictation app for Windows 11',
    description: 'Sayd is AI dictation for Windows 10 and 11 that types clean text in any app, free with no word limit. How it compares with Windows Voice Typing and others.',
    h1: 'What is the best dictation app for Windows 11?',
    answer: `Sayd is the best dictation app for Windows 11 if you want clean writing in any app: hold Right Alt, talk, and it types your words with filler removed and punctuation added, free with no word limit. Windows Voice Typing (Windows key + H) is built in and free, but it types what you say word for word.`,
    options: [SAYD('Clean writing in any Windows app, free'), WINVT, WISPR, SUPER],
    sections: [
      { h: 'Built in versus an app', p: 'Windows Voice Typing is good for a quick line. For emails, messages and AI prompts you want an app that cleans up how you talk, keeps your corrections and adds punctuation, so the text is ready to send.' },
      { h: 'Private by default', p: 'Sayd can turn speech into text and tidy it on your PC, with nothing sent anywhere. When you turn on the cloud for speed, your words pass through Sayd\'s server and are never kept.' },
      { h: 'How to try Sayd on Windows', p: 'Download Sayd for Windows 10 or 11, sign in, then hold Right Alt in any app, talk and let go.' },
    ],
    faq: [
      { q: 'Is there a free dictation app for Windows 11?', a: `Yes. Sayd is free on your PC with no word limit, plus ${price.freeWords} cloud words a week. Windows Voice Typing is also free and built in.` },
      { q: 'Does Sayd work on Windows 10?', a: 'Yes, Sayd runs on Windows 10 and Windows 11.' },
      { q: 'How is Sayd different from Windows Voice Typing?', a: 'Sayd removes filler, handles corrections, adds a writing style for each app and keeps a dictionary for names. Voice Typing types what you say as you say it.' },
    ],
    sources: [S.windows, S.wispr, S.superwhisper],
  },
  {
    slug: 'wispr-flow-alternative-windows',
    title: 'A free Wispr Flow alternative for Windows',
    description: `Looking for a Wispr Flow alternative on Windows? Sayd is free with no word limit on your PC, and Pro is ${price.monthly} a month instead of $15.`,
    h1: 'What is a good Wispr Flow alternative for Windows?',
    answer: `Sayd is a free Wispr Flow alternative for Windows: it does the same core job, clean text in any app from your voice, with no weekly word limit on your PC. Pro is ${price.monthly} a month instead of Wispr Flow's $15.`,
    options: [SAYD('The same job for less, with no weekly limit'), WISPR, WINVT, SUPER],
    sections: [
      { h: 'What stays the same', p: 'You hold a key in any app, talk, and get clean text with filler removed and punctuation added. Sayd also has a dictionary for names and a writing style for each app.' },
      { h: 'What changes', p: `Sayd's free plan has no weekly limit on your PC, your words stay on your computer by default, and Pro costs less than half. Sayd also runs on iPhone. Wispr Flow runs on Android too and takes meeting notes, which Sayd doesn't do yet.` },
      { h: 'Moving over', p: 'Download Sayd for Windows, sign in, and add your names and jargon to the Dictionary so they are spelled right from day one.' },
    ],
    faq: [
      { q: 'Is Sayd cheaper than Wispr Flow?', a: `Yes. Sayd Pro is ${price.monthly} a month or ${price.yearly} a year. Wispr Flow Pro is $15 a month, or $12 a month billed yearly.` },
      { q: 'Does Sayd work on Mac too?', a: 'Yes, on macOS 14 or later, with the same account.' },
      { q: 'Does Sayd have a phone app?', a: 'Yes, on iPhone with iOS 17 or later, from the App Store. Android is coming soon.' },
    ],
    sources: [S.wispr],
  },
  {
    slug: 'dictation-app-nigerian-accent',
    title: 'Dictation that understands Nigerian accents',
    description: 'Sayd is AI dictation for Mac, Windows and iPhone that handles Nigerian and West African accents, understands Pidgin and writes clear English in any app.',
    h1: 'Which dictation app understands Nigerian accents?',
    answer: 'Sayd works well with Nigerian and West African accents because it is built on speech models trained on a wide range of accents, with an AI step that fixes what you meant. It also understands Pidgin and writes it as clear standard English.',
    options: [SAYD('Nigerian accents and Pidgin, free'), APPLE, WINVT, WISPR],
    sections: [
      { h: 'Why accents trip up dictation', p: 'Older dictation was trained mostly on American and British voices, so it guesses wrong on names, places and the way many Nigerians speak. Newer models hear far more accents, and an AI step fixes what you meant, not just what it heard.' },
      { h: 'Make it spell your names right', p: 'Add names, places and words you use often to Sayd\'s Dictionary, like Chukwuemeka, Rumuokoro or jollof. Sayd spells them right from then on.' },
      { h: 'Speak the way you speak', p: 'Pick the Pidgin style and talk in Pidgin. Sayd writes clear standard English, ready for an email, a message or a document.' },
    ],
    faq: [
      { q: 'Is Sayd free?', a: `Yes. Sayd is free on your computer with no word limit, plus ${price.freeWords} cloud words a week.` },
      { q: 'Does it work with Yoruba, Igbo or Hausa?', a: 'Sayd writes in English, and it understands Nigerian English and Pidgin. Other languages are not supported yet.' },
      { q: 'Does it work on my phone?', a: 'Not yet. Sayd runs on Mac (macOS 14 or later) and Windows 10 or 11.' },
    ],
    sources: [S.apple, S.windows],
  },
  {
    slug: 'pidgin-to-english',
    title: 'Speak Pidgin, get clear English: Sayd',
    description: 'Talk in Nigerian Pidgin and Sayd types clear standard English in any app on Mac and Windows. Free on your computer.',
    h1: 'How do I type in Pidgin and get English?',
    answer: 'Use Sayd: pick its Pidgin style, hold one key and talk in Pidgin, and it types clear standard English in whatever app you are using. It works on Mac and Windows and is free on your computer.',
    options: [SAYD('Pidgin in, clear English out, in any app'), WISPR, APPLE, WINVT],
    sections: [
      { h: 'How it works', p: 'Say "abeg tell oga say the money don enter since yesterday", and Sayd writes "Please tell the boss the payment came in yesterday." The meaning stays; the words become standard English.' },
      { h: 'Where you can use it', p: 'Anywhere you type: WhatsApp on your computer, Gmail, Slack, Google Docs, ChatGPT and more. Sayd pastes the English where your cursor is.' },
      { h: 'How to start', p: 'Download Sayd, sign in, choose the Pidgin style on Home, then hold your talk key (Right Option on Mac, Right Alt on Windows) and talk.' },
    ],
    faq: [
      { q: 'Is the Pidgin style free?', a: `Yes. Sayd is free on your computer, and the free plan includes ${price.freeWords} cloud words a week.` },
      { q: 'Does it translate English back into Pidgin?', a: 'No. Sayd turns spoken Pidgin into written English, for messages and documents that need standard English.' },
      { q: 'Do other dictation apps do this?', a: 'Other dictation apps and built-in dictation type what you say, word for word. Sayd has a style made for Pidgin.' },
    ],
    sources: [],
  },
];
