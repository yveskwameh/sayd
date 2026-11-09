// Questions about plans and payment, for the Pricing page. Prices come from pricing.ts.
import { price, PRICING } from './pricing';
export const BILLING_FAQ = [
  { q: 'Do I need a card to start?', a: 'No. Download Sayd, sign in with Google or an email code, and the free plan starts straight away.' },
  { q: 'What happens when my free cloud words run out?', a: `Sayd keeps working. It switches to private mode on your computer until Monday, when your ${price.freeWords} cloud words reset. Pro removes the limit.` },
  { q: 'Can I try Pro for free?', a: 'Yes. Every week the free plan includes 1,000 words written with Pro styles: Polish, Structure, and Pidgin laid out like Structure. When they run out, Sayd writes with Instant until Monday.' },
  { q: 'What does Pro add?', a: 'Unlimited cloud words, the Polish and Structure styles with your own settings, Pidgin laid out like Structure, restyling any past dictation, a Dictionary that fills itself with the names and words you use, AI summaries of your week and long notes, and the fastest models.' },
  { q: 'How do I upgrade?', a: 'Open Sayd, go to Plan and account, and pick monthly, yearly, a Pro pass or founding. Checkout opens in your browser.' },
  { q: 'Can I pay once instead of subscribing?', a: `Yes. A Pro pass gives you Pro for 3 months for ${price.pass3} or 12 months for ${price.pass12}, paid once, and nothing renews. Buy another to add more time, or start a monthly or yearly plan whose first payment waits until your pass ends.` },
  { q: 'Can I give Sayd Pro as a gift?', a: `Yes. On the gift page, pick 3 months for ${price.pass3} or 12 months for ${price.pass12}, add their name and a message, and choose whether we email it to them now, on a day you pick, or send it to you to hand over. They open it in Sayd and Pro starts then. Nothing renews.` },
  { q: 'Can I cancel any time?', a: 'Yes. Cancel from Manage billing in Sayd and Pro stays on until the end of the period you paid for. Nothing renews after that.' },
  { q: 'What if Sayd is not for me?', a: `Ask for a refund within ${PRICING.guaranteeDays} days of paying and you get every cent back, no questions asked. See the refund policy for how.` },
  { q: 'Who handles the payment?', a: 'Our online reseller, which is the Merchant of Record. It takes the payment, adds any sales tax or VAT and sends your receipt.' },
];
