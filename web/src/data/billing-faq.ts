// Questions about plans and payment, for the Pricing page. Prices come from pricing.ts.
import { price, PRICING } from './pricing';
export const BILLING_FAQ = [
  { q: 'Do I need a card to start?', a: 'No. Download Sayd, sign in with Google or an email code, and the free plan starts straight away.' },
  { q: 'What happens when my free cloud words run out?', a: `Sayd keeps working. It switches to private mode on your Mac until Monday, when your ${price.freeWords} cloud words reset. Pro removes the limit.` },
  { q: 'How do I upgrade?', a: 'Open Sayd, go to Plan and account, and pick monthly, yearly or founding. Checkout opens in your browser.' },
  { q: 'Can I cancel any time?', a: 'Yes. Cancel from Manage billing in Sayd and Pro stays on until the end of the period you paid for. Nothing renews after that.' },
  { q: 'What if Sayd is not for me?', a: `Ask for a refund within ${PRICING.guaranteeDays} days of paying and you get every cent back, no questions asked. See the refund policy for how.` },
  { q: 'Who handles the payment?', a: 'Paddle.com, our online reseller and Merchant of Record. Paddle takes the payment, adds any sales tax or VAT and sends your receipt.' },
];
