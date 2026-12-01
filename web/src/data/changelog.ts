// What changed in Sayd, newest first, written for people who use it (from the app's commit history).
// Add an entry at the top for each release. Tags: new, better, fixed.
export type Tag = 'new' | 'better' | 'fixed';
export const CHANGELOG: { date: string; version?: string; title: string; items: { tag: Tag; text: string }[] }[] = [
  {
    date: '1 December 2026',
    title: 'Sayd for iPhone is here',
    items: [
      { tag: 'new', text: 'Get Sayd for iPhone from the App Store. It runs on iOS 17 or later and uses the same Sayd account as your Mac or PC.' },
      { tag: 'new', text: 'Turn on the Sayd keyboard, then tap its mic in any app, like Messages, WhatsApp or Gmail. Sayd cleans up how you talk and writes what you meant, the same as on your computer.' },
      { tag: 'new', text: 'Sign in with Apple, Google or a code by email. Pro works on your iPhone and your computer, and you can get it right in the app.' },
    ],
  },
  {
    date: '24 November 2026',
    version: '1.0.4',
    title: 'Tell us how it went, and Sayd learns how you write',
    items: [
      { tag: 'new', text: 'Now and then, when you open Sayd after a good week, it asks how the week went. If something could be better, tick what got in the way and add a line. Yves reads every message.' },
      { tag: 'new', text: 'Send feedback any time from Settings, Plan and account, Help. Questions about Pro? There\'s a Tell us link right under Upgrade.' },
      { tag: 'new', text: 'Every so often after a paste, the pill asks "Did this come out right?". One tap answers it, and No opens a short form.' },
      { tag: 'new', text: 'Sayd learns how you write in each app from your History on your computer, like how long your messages are and how you greet and sign off, so Polish and Structure sound more like you. It never quotes you, and you can turn it off or make it forget in Settings, Writing styles (Pro).' },
      { tag: 'better', text: 'When a dictation doesn\'t go through, Sayd says whether your internet is off or the problem is on our side, keeps the recording for Try again, and lets you tell us what happened.' },
      { tag: 'fixed', text: 'Mac: the pill\'s buttons, like Done, Undo and Try again, always respond to a click, and show the hand pointer when you hover over them.' },
    ],
  },
  {
    date: '11 November 2026',
    version: '1.0.3',
    title: 'Say the web address, clearer writing, and one computer per account',
    items: [
      { tag: 'new', text: 'Say a web address out loud and Sayd writes the real one: "https colon two forward slashes getsayd dot xyz forward slash pricing" becomes https://getsayd.xyz/pricing.' },
      { tag: 'new', text: 'Say "in quotes" or "in brackets" and Sayd puts the marks in for you. "Quote" and "unquote" work too.' },
      { tag: 'better', text: 'Polish and Structure keep everything you said. They take out fillers, repeats and corrections, and they no longer shorten a long dictation into a summary.' },
      { tag: 'better', text: 'Long dictations come out in clear paragraphs, with sentences that read naturally.' },
      { tag: 'better', text: 'If a writing style can\'t finish, the pill says "Pasted as Instant", so you always know what you got.' },
      { tag: 'better', text: 'New installs start on Structure. You can change your style any time in Settings, Writing styles.' },
      { tag: 'better', text: 'Sayd asks you to sign in before you dictate. Press your talk key while signed out and the pill opens Sayd for you.' },
      { tag: 'better', text: 'An account works on one computer at a time. Signing in on another computer signs the first one out, and tells you why.' },
      { tag: 'better', text: 'Sayd for Windows is now version 1.0, the same numbering as the Mac.' },
      { tag: 'fixed', text: 'Mac setup no longer says the cloud isn\'t connected when you pick Fast.' },
    ],
  },
  {
    date: '11 November 2026',
    version: '1.0.2',
    title: 'Sign in with Apple',
    items: [
      { tag: 'new', text: 'Sign in with Apple on Mac and Windows, next to Google and email. If your Apple Account uses the same email as your Sayd account, you land in the same account.' },
      { tag: 'new', text: 'Hide My Email works too: Sayd emails reach you through Apple\'s private relay.' },
      { tag: 'better', text: 'Deleting your Sayd account also removes Sayd from your Apple Account.' },
    ],
  },
  {
    date: '10 November 2026',
    version: '1.0.1',
    title: 'Sayd for Mac is here',
    items: [
      { tag: 'new', text: 'Download Sayd for Mac from getsayd.xyz/download. It runs on macOS 14 (Sonoma) or later.' },
      { tag: 'new', text: 'Signed and checked by Apple, so it opens like any other Mac app with no security warnings.' },
      { tag: 'new', text: 'Sayd for Mac updates itself: new versions download quietly, and Restart to update puts them in place.' },
      { tag: 'better', text: 'Better writing: corrections you make mid-sentence, false starts, repeated words and filler are cleaned up more reliably in Polish, Structure and Pidgin.' },
    ],
  },
  {
    date: '9 November 2026',
    title: 'Restyle, a Dictionary that fills itself, and gifts',
    items: [
      { tag: 'new', text: 'Restyle any past dictation: open it in History and pick Polish, Structure, Pidgin or Instant. Sayd writes it again from what you said, and you keep the version you like (Pro).' },
      { tag: 'new', text: 'Your Dictionary fills itself: Sayd adds the names and words you use often, so they are always spelled right. Remove one and it never comes back (Pro).' },
      { tag: 'new', text: 'Give Sayd Pro as a gift, for 3 or 12 months, from getsayd.xyz/gift. They open it in Sayd.' },
      { tag: 'new', text: 'Have a code? Enter it in Plan and account for a gift or free months of Pro.' },
      { tag: 'new', text: 'Share your week, a streak or a new level as an image, in four designs and four sizes.' },
      { tag: 'new', text: 'Windows: Your week in brief on Progress, and Summarize on long dictations in History (Pro).' },
      { tag: 'new', text: 'Try Pro every week: the free plan includes 1,000 words written with Polish, Structure or Pro Pidgin, then Instant until Monday.' },
      { tag: 'better', text: 'Pidgin on Pro is laid out like Structure, with paragraphs and lists. On Free it stays a plain translation.' },
      { tag: 'better', text: 'The pill shows up the moment you press your talk key, and Sayd stays smooth with a long history.' },
    ],
  },
  {
    date: '7 November 2026',
    title: 'Sayd for Windows',
    items: [
      { tag: 'new', text: 'Sayd now runs on Windows 10 and 11, on regular PCs and Arm PCs like the Surface Pro X. Download it from getsayd.xyz/download.' },
      { tag: 'new', text: 'Hold Right Alt and talk in any app. Pick any key or combination as your talk key on a drawn PC keyboard.' },
      { tag: 'new', text: 'The same account and plan as on the Mac: sign in with Google or an email code, and your Pro or founding membership comes with you.' },
      { tag: 'new', text: 'Private mode on your PC: speech turns into text on your computer, with nothing sent anywhere.' },
      { tag: 'new', text: 'Writing styles for each app, Pidgin to English, your Dictionary, history and weekly progress.' },
      { tag: 'new', text: 'Sayd for Windows updates itself: new versions download quietly and install when Sayd restarts.' },
    ],
  },
  {
    date: '5 November 2026',
    title: 'Plans, payments and your own talk key',
    items: [
      { tag: 'new', text: 'Pro and Founding member plans, with checkout in your browser and a 30-day money-back guarantee.' },
      { tag: 'new', text: 'Pick any key or combination as your talk key. Sayd tells you if macOS or another app already uses it.' },
      { tag: 'new', text: 'Emails when you join, start Pro, become a founding member and before a yearly plan renews.' },
      { tag: 'new', text: 'Priority speed: Pro uses the fastest cloud models.' },
      { tag: 'better', text: 'Google sign-in opens in your default browser, whichever one you use.' },
      { tag: 'better', text: 'New email accounts are asked for a name, and you can change yours any time in Plan and account.' },
      { tag: 'better', text: 'A flat evergreen app icon.' },
      { tag: 'better', text: 'Send feedback now goes to hello@getsayd.xyz.' },
    ],
  },
  {
    date: '4 November 2026',
    version: '0.1.0',
    title: 'The first build',
    items: [
      { tag: 'new', text: 'Hold your talk key, talk in any app, and Sayd writes what you meant: filler out, punctuation in.' },
      { tag: 'new', text: 'Writing styles for each app, and Pidgin to English.' },
      { tag: 'new', text: 'Accounts with Google or an email code, a free plan with 4,000 cloud words a week, and private mode on your Mac.' },
      { tag: 'new', text: 'Your week in brief: an AI summary of what you dictated, with the to-dos you mentioned (Pro).' },
      { tag: 'new', text: 'Music and videos get quieter while you talk, so they stay out of your text.' },
      { tag: 'new', text: 'A drawn keyboard to choose your talk key in setup and Settings.' },
    ],
  },
];
