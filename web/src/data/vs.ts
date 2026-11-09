// The comparison pages (/vs/...). Facts come from each company's own pages, checked on the date below.
// Review every quarter, because competitors change prices and plans. Sources are listed on each page.
import { price, PRICING } from './pricing';

export const CHECKED = '9 November 2026';
type Cell = string | boolean;
export interface Rival {
  slug: string; name: string; short: string;
  title: string; description: string; h1: string; lede: string;
  pickSayd: string[]; pickThem: string[];
  rows: [string, Cell, Cell][];
  yearly: number; yearlyNote: string;
  /** What Pro costs billed monthly (Yves, 9 Nov 2026: compare monthly prices), and its label. */
  monthly: number; monthlyNote: string;
  points: { h: string; p: string }[];
  faq: { q: string; a: string }[];
  sources: { label: string; url: string }[];
}

export const RIVALS: Rival[] = [
  {
    slug: 'wispr-flow', name: 'Wispr Flow', short: 'Wispr Flow',
    title: `Sayd vs Wispr Flow: a free Wispr Flow alternative for Mac and Windows`,
    description: `Sayd vs Wispr Flow compared: price, free plan limits, privacy and cleanup. Sayd is free with no word limit on your computer, and Pro is ${price.monthly} a month instead of $15.`,
    h1: 'Sayd vs Wispr Flow',
    lede: `Both turn your voice into clean writing in any app. Sayd is free with no word limit on your computer, keeps nothing by default and costs ${price.monthly} a month for Pro. Wispr Flow runs in the cloud, works on more devices and costs $15 a month.`,
    pickSayd: [
      'You write on a Mac or a Windows PC and want dictation free, with no weekly limit',
      'You want your words to stay on your computer by default',
      `You want Pro for ${price.monthly} a month, or pay once as a founding member`,
      'You speak Pidgin and want clear English back',
    ],
    pickThem: [
      'You need dictation on your iPhone or Android phone as well',
      'You want meeting notes in the same app',
      'Your team needs SSO, admin controls or a HIPAA agreement',
    ],
    rows: [
      ['Free plan', `Unlimited on your computer, plus ${price.freeWords} cloud words a week`, 'A limited number of words a week'],
      ['Where your voice is processed', 'On your computer by default, or the cloud with Fast', 'In the cloud'],
      ['Keeps your audio and text', 'Never', 'Unless Privacy Mode is on'],
      ['Removes filler and fixes punctuation', true, true],
      ['Dictionary for names and jargon', true, true],
      ['Pidgin to English', true, false],
      ['Mac and Windows', true, true],
      ['iPhone and Android', false, true],
      ['Meeting notes', false, true],
      ['Pro price', `${price.monthly} a month or ${price.yearly} a year`, '$15 a month, or $12 a month billed yearly'],
      ['Pay once option', `${price.founding} for life, ${price.places} places`, false],
    ],
    yearly: 144, yearlyNote: 'Wispr Flow Pro, billed yearly',
    monthly: 15, monthlyNote: 'Wispr Flow Pro',
    points: [
      { h: 'Free means free on your computer', p: `Wispr Flow's free plan stops after a set number of words each week. Sayd's free plan has no limit for dictation on your computer, and gives you ${price.freeWords} cloud words a week on top. When those run out, Sayd keeps working on your computer until Monday.` },
      { h: 'Private by default', p: 'Wispr Flow sends your voice to its servers, and its Privacy Mode is off unless you turn it on. Sayd writes on your computer by default. When you turn on Fast, your words pass through Sayd\'s server and are never kept.' },
      { h: 'Less than half the price', p: `Wispr Flow Pro is $15 a month. Sayd Pro is ${price.monthly} a month, or ${price.yearlyPerMonth} billed yearly, or ${price.founding} once for the first ${price.places} founding members. Sayd also comes with a ${PRICING.guaranteeDays}-day money-back guarantee, no questions asked.` },
    ],
    faq: [
      { q: 'Is Sayd a good Wispr Flow alternative?', a: `Yes, if you work on a Mac or a Windows PC. Sayd does the same core job: you talk in any app and get clean text with filler removed and punctuation added. It's free with no word limit on your computer, and Pro is ${price.monthly} a month.` },
      { q: 'Is there a free Wispr Flow alternative with no word limit?', a: `Sayd is free with no word limit for dictation on your computer. You also get ${price.freeWords} cloud words a week for the faster cloud mode.` },
      { q: 'Does Sayd work on Windows or iPhone?', a: 'Windows, yes: Sayd runs on Windows 10 or 11 and on Macs with macOS 14 or later. iPhone and Android, not yet. If you need dictation on your phone today, Wispr Flow covers those.' },
      { q: 'Can I move from Wispr Flow to Sayd?', a: 'Yes. Download Sayd, sign in, allow the microphone and accessibility, and hold your talk key. Add your names and jargon to Sayd\'s Dictionary so it spells them right from day one.' },
    ],
    sources: [
      { label: 'Wispr Flow pricing', url: 'https://wisprflow.ai/pricing' },
      { label: 'Wispr Flow Privacy Mode', url: 'https://docs.wisprflow.ai' },
    ],
  },
  {
    slug: 'superwhisper', name: 'Superwhisper', short: 'Superwhisper',
    title: 'Sayd vs Superwhisper: free AI cleanup for dictation on Mac and Windows',
    description: `Sayd vs Superwhisper compared: free plans, AI cleanup, price and privacy. Sayd cleans up your words for free on your Mac or Windows PC, and Pro is ${price.monthly} a month instead of $8.49.`,
    h1: 'Sayd vs Superwhisper',
    lede: `Both run dictation on your Mac or Windows PC for free. The difference is what happens to your words: Sayd removes filler, fixes punctuation and writes in each app's style on the free plan. Superwhisper's AI modes are part of Pro.`,
    pickSayd: [
      'You want AI cleanup of your dictation without paying',
      `You want Pro at ${price.yearly} a year, or ${price.founding} once`,
      'You want one simple setup: hold a key, talk, done',
      'You speak Pidgin and want clear English back',
    ],
    pickThem: [
      'You want to transcribe audio and video files',
      'You want meeting recordings with speakers separated',
      'You want to choose between many local models or use your own API keys',
      'You need it on your iPhone or Android phone too',
    ],
    rows: [
      ['Free dictation on your computer', 'Unlimited', 'Unlimited, with local Whisper models'],
      ['AI cleanup on the free plan', true, false],
      ['Writing styles', 'Instant free, Polish and Structure on Pro', 'Up to two modes free, without AI'],
      ['Dictionary for names and jargon', true, true],
      ['Pidgin to English', true, false],
      ['File transcription', false, true],
      ['Meeting recordings', false, true],
      ['Mac and Windows', true, true],
      ['iPhone and Android', false, true],
      ['Pro price', `${price.monthly} a month or ${price.yearly} a year`, '$8.49 a month or $84.99 a year'],
      ['Pay once option', `${price.founding}, ${price.places} places`, '$249.99 lifetime'],
    ],
    yearly: 84.99, yearlyNote: 'Superwhisper Pro, billed yearly',
    monthly: 8.49, monthlyNote: 'Superwhisper Pro',
    points: [
      { h: 'Clean writing on the free plan', p: 'Superwhisper\'s free plan types what you say. Its AI modes, like Super and Mail, need Pro. Sayd\'s free plan already takes out the ums, fixes punctuation and handles corrections like "three, no wait, four".' },
      { h: 'Built for writing, not settings', p: 'Superwhisper gives you many models and modes to tune. Sayd keeps it to one talk key and a writing style for each app, so Gmail gets an email and Slack gets a message without you switching anything.' },
      { h: 'Cheaper to go Pro', p: `Sayd Pro is ${price.monthly} a month against $8.49, or ${price.yearlyPerMonth} against $7.08 billed yearly. If you'd rather pay once, Sayd's founding membership is ${price.founding} against Superwhisper's $249.99 lifetime licence.` },
    ],
    faq: [
      { q: 'Is Sayd a good Superwhisper alternative?', a: 'Yes, if you want your dictation cleaned up without paying. Both run on your Mac or Windows PC for free, but Sayd removes filler, fixes punctuation and writes in each app\'s style on the free plan.' },
      { q: 'Does Sayd work offline?', a: 'Yes. Dictation on your computer works with no internet. You only need a connection to sign in and to use Fast, the cloud mode.' },
      { q: 'Can Sayd transcribe audio files or meetings?', a: 'Not today. Sayd is built for talking into the app you\'re using. If you need file transcription or meeting recordings, Superwhisper Pro has them.' },
      { q: 'Is there a lifetime deal?', a: `Sayd's founding membership is ${price.founding} once for Pro for life, limited to the first ${price.places} people.` },
    ],
    sources: [{ label: 'Superwhisper plans', url: 'https://superwhisper.com/docs/billing/plans' }, { label: 'Superwhisper for Windows', url: 'https://superwhisper.com/windows' }],
  },
  {
    slug: 'apple-dictation', name: 'Apple Dictation', short: 'Apple Dictation',
    title: 'Sayd vs Apple Dictation: a better dictation app for Mac',
    description: 'Sayd vs Apple Dictation on Mac: what built-in dictation does, what it leaves in your text, and how Sayd cleans up filler, corrections and punctuation in every app.',
    h1: 'Sayd vs Apple Dictation',
    lede: 'Sayd is free on your computer, like Apple Dictation. Apple Dictation types what you say. Sayd writes what you meant, taking out the ums and false starts and setting your words in the right style for the app you\'re in.',
    pickSayd: [
      'You want filler words and false starts removed for you',
      'You want "no wait" corrections handled, not typed out',
      'You want emails to read like emails and messages like messages',
      'You speak Pidgin and want clear English back',
    ],
    pickThem: [
      'You want something built in with no account',
      'You dictate in a language Sayd doesn\'t cover well yet',
      'You only need short notes typed as you say them',
    ],
    rows: [
      ['Price', `Free, with no word limit. Pro ${price.monthly} a month if you want more`, 'Free, built in'],
      ['No account needed', false, true],
      ['Removes filler like "um" and "like"', true, false],
      ['Handles corrections like "no wait"', true, false],
      ['Adds punctuation', true, true],
      ['A writing style for each app', true, false],
      ['Dictionary for names and jargon', true, false],
      ['Pidgin to English', true, false],
      ['Works on your Mac without internet', true, 'On Apple silicon, in supported languages'],
      ['Hold a key to talk', true, 'Press a key to start and stop'],
      ['Works on Windows too', true, false],
    ],
    yearly: 0, yearlyNote: 'Apple Dictation is free',
    monthly: 0, monthlyNote: 'Apple Dictation',
    points: [
      { h: 'Free, like Apple Dictation', p: `Sayd's dictation on your computer is free with no word limit and keeps working offline, so you don't pay to switch. Pro adds unlimited cloud words and more writing styles for ${price.monthly} a month, only if you want them.` },
      { h: 'It writes what you meant', p: 'Apple Dictation types every word, including "um", "so" and the sentence you started twice. Sayd takes those out and keeps your correction when you say "Friday, no wait, Monday".' },
      { h: 'Every app gets the right tone', p: 'Sayd knows which app you\'re typing in. Gmail gets a tidy email with a sign-off, Slack gets a short message, and ChatGPT gets a clear prompt, from the same way of talking.' },
    ],
    faq: [
      { q: 'What is the best dictation app for Mac?', a: 'If you only need words typed as you say them, Apple Dictation is free and built in. If you want clean writing, with filler removed, corrections handled and the right style for each app, Sayd does that for free on your Mac.' },
      { q: 'Does Sayd replace Apple Dictation?', a: 'It can. Sayd works in the same apps, starts with a key you hold, and writes cleaner text. You can keep Apple Dictation turned on as well; they don\'t clash.' },
      { q: 'Is Sayd private like Apple Dictation?', a: 'Yes. By default Sayd uses Apple\'s speech engine on your Mac, so your voice stays on your Mac. With Fast, your words pass through Sayd\'s server and are never kept.' },
      { q: 'Which Macs does Sayd run on?', a: 'Any Mac running macOS 14 (Sonoma) or later.' },
    ],
    sources: [{ label: 'Apple: use Dictation on Mac', url: 'https://support.apple.com/guide/mac-help/use-dictation-mh40584/mac' }],
  },
  {
    slug: 'windows-voice-typing', name: 'Windows Voice Typing', short: 'Windows Voice Typing',
    title: 'Sayd vs Windows Voice Typing: a better way to dictate on Windows',
    description: 'Sayd vs Windows Voice Typing (Windows key + H): what built-in voice typing does, what it leaves in your text, and how Sayd cleans up filler, corrections and punctuation in every app, free.',
    h1: 'Sayd vs Windows Voice Typing',
    lede: 'Sayd is free on your PC, like Windows Voice Typing. Voice Typing types what you say. Sayd writes what you meant, taking out the ums and false starts and setting your words in the right style for the app you\'re in.',
    pickSayd: [
      'You want filler words and false starts removed on any PC, not only Copilot+ PCs',
      'You want "no wait" corrections handled, not typed out',
      'You want emails to read like emails and messages like messages',
      'You speak Pidgin and want clear English back',
    ],
    pickThem: [
      'You want something built in with no account',
      'You dictate in a language Sayd doesn\'t cover well yet',
      'You only need short notes typed as you say them',
    ],
    rows: [
      ['Price', `Free, with no word limit. Pro ${price.monthly} a month if you want more`, 'Free, built in'],
      ['No account needed', false, true],
      ['Removes filler like "um" and "like"', true, 'Only on Copilot+ PCs, in English'],
      ['Handles corrections like "no wait"', true, 'Say "delete that" and start again'],
      ['Adds punctuation', true, true],
      ['A writing style for each app', true, false],
      ['Dictionary for names and jargon', true, false],
      ['Pidgin to English', true, false],
      ['Works without internet', 'Yes, with the private speech model', 'No, it uses Microsoft\'s online speech service'],
      ['Hold a key to talk', true, 'Press Windows key + H to start'],
      ['Works on Mac too', true, false],
    ],
    yearly: 0, yearlyNote: 'Windows Voice Typing is free',
    monthly: 0, monthlyNote: 'Windows Voice Typing',
    points: [
      { h: 'Free, like Voice Typing', p: `Sayd's dictation on your PC is free with no word limit, so you don't pay to switch. Pro adds unlimited cloud words and more writing styles for ${price.monthly} a month, only if you want them.` },
      { h: 'It writes what you meant', p: 'Voice Typing types every word on most PCs, including "um", "so" and the sentence you started twice. Sayd takes those out on any PC and keeps your correction when you say "Friday, no wait, Monday".' },
      { h: 'Every app gets the right tone', p: 'Sayd knows which app you\'re typing in. Gmail gets a tidy email with a sign-off, Slack gets a short message, and ChatGPT gets a clear prompt, from the same way of talking.' },
    ],
    faq: [
      { q: 'What is the best dictation app for Windows?', a: 'If you only need words typed as you say them, Windows Voice Typing is free and built in: press Windows key + H. If you want clean writing, with filler removed, corrections handled and the right style for each app, Sayd does that for free on your PC.' },
      { q: 'Does Sayd replace Windows Voice Typing?', a: 'It can. Sayd works in the same apps, starts with a key you hold (Right Alt unless you pick another), and writes cleaner text. You can keep Voice Typing as well; they don\'t clash.' },
      { q: 'Does Sayd need the internet on Windows?', a: 'Not for dictation on your PC once the private speech model is downloaded in Settings. Fast, the cloud mode, needs a connection, and your words are never kept.' },
      { q: 'Which PCs does Sayd run on?', a: 'Any PC running Windows 10 or 11, on Intel, AMD or Arm.' },
    ],
    sources: [{ label: 'Microsoft: use voice typing to talk instead of type on your PC', url: 'https://support.microsoft.com/en-us/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc-fec94565-c4bd-329d-e59a-af033fa5689f' }],
  },
];
