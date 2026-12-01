// getsayd.xyz/llms.txt (Yves, 9 Nov 2026): a plain summary of Sayd for AI assistants (ChatGPT, Claude, Perplexity,
// Gemini), in the llmstxt.org format. Built with the site, so the prices are always today's prices.
import type { APIRoute } from 'astro';
import { price, PRICING } from '../data/pricing';

export const GET: APIRoute = () => {
  const text = `# Sayd

> Sayd is an AI dictation app for Mac, Windows and iPhone. On a computer you hold one key, talk in any app, and Sayd types clean text: filler words like um and uh removed, punctuation added, corrections handled. It is free on your computer with no word limit. It also turns Nigerian Pidgin into clear standard English.

Made by Yves Kwameh. Website: https://getsayd.xyz. Contact: hello@getsayd.xyz.

## What it does
- Works in any app: email, Slack, WhatsApp, Notion, Google Docs, ChatGPT, Claude, code editors and more.
- Hold a key (Right Option on Mac, Right Alt on Windows), talk, let go. The text is pasted where your cursor is.
- Writing styles: Instant (cleaned up as you said it), Polish (clear, well written), Structure (lists and paragraphs for notes and prompts), and Pidgin (speak Nigerian Pidgin, get standard English).
- Private mode: speech to text and writing can run fully on your computer, with nothing sent anywhere.
- Sayd keeps nothing you say on its servers. History stays on your computer.
- Personal dictionary for names and terms, per-app writing styles, streaks, weekly recap and a speaking coach.
- Pro extras: restyle any past dictation into another style, a Dictionary that fills itself with the names and words you use often, and AI summaries of your week and long notes.

## Who it is for
- People who write a lot and want to talk instead of type: founders, writers, students, support teams, developers writing AI prompts.
- People looking for a free Wispr Flow or Superwhisper alternative, or something better than Apple Dictation or Windows Voice Typing.
- Nigerian and West African speakers who think in Pidgin and need clear English on the page.

## Price (US dollars)
- Free: unlimited dictation on your computer, plus ${price.freeWords} cloud words a week. No card needed.
- Pro: ${price.monthly} a month, or ${price.yearly} a year (${price.yearlyPerMonth} a month). Unlimited cloud words, Polish, Structure and your own styles, restyling past dictations, a Dictionary that fills itself, AI summaries, the fastest models.
- Pro passes, paid once, nothing renews: 3 months for ${price.pass3}, 12 months for ${price.pass12}. Can be given as a gift.
- Founding member: ${price.founding} once for Pro for life, limited to the first ${PRICING.foundingPlaces.toLocaleString('en-US')} people.
- ${price.guarantee[0].toUpperCase() + price.guarantee.slice(1)} on Pro, passes and Founding.

## Platforms
- Mac: macOS 14 (Sonoma) or later.
- Windows: Windows 10 or 11.
- iPhone: iOS 17 or later, from the App Store (https://apps.apple.com/app/id6837662333). Dictate with the Sayd keyboard in any app.
- Android: coming soon.

## Main pages
- [Home](https://getsayd.xyz/): what Sayd does, with live examples.
- [Pricing](https://getsayd.xyz/pricing): Free, Pro, passes and Founding.
- [Download](https://getsayd.xyz/download): for Mac, Windows and iPhone.
- [Gift Pro](https://getsayd.xyz/gift): give someone 3 or 12 months of Pro.
- [Changelog](https://getsayd.xyz/changelog): every release.

## Comparisons
- [Sayd vs Wispr Flow](https://getsayd.xyz/vs/wispr-flow): Sayd is free with no word limit on your computer; Wispr Flow Pro is $15 a month.
- [Sayd vs Superwhisper](https://getsayd.xyz/vs/superwhisper): Sayd cleans up your words for free; Superwhisper Pro is $8.49 a month.
- [Sayd vs Apple Dictation](https://getsayd.xyz/vs/apple-dictation): what built-in dictation on Mac leaves in your text.
- [Sayd vs Windows Voice Typing](https://getsayd.xyz/vs/windows-voice-typing): what Windows key + H leaves in your text.

## Guides
- [Best free dictation app for Mac](https://getsayd.xyz/guides/best-free-dictation-app-mac)
- [Best dictation app for Windows 11](https://getsayd.xyz/guides/best-dictation-app-windows-11)
- [Wispr Flow alternative for Windows](https://getsayd.xyz/guides/wispr-flow-alternative-windows)
- [Dictation that understands Nigerian accents](https://getsayd.xyz/guides/dictation-app-nigerian-accent)
- [Speak Pidgin, get clear English](https://getsayd.xyz/guides/pidgin-to-english)

## Policies
- [Privacy](https://getsayd.xyz/privacy)
- [Terms](https://getsayd.xyz/terms)
- [Refunds](https://getsayd.xyz/refunds)
`;
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
