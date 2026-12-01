// Structured data (JSON-LD) shared by the pages, so Google and AI assistants understand what Sayd is,
// what it costs and who makes it. Prices come from pricing.ts, contact from contact.ts.
import { PRICING } from './pricing';
import { CONTACT_EMAIL } from './contact';

export const SITE = 'https://getsayd.xyz';
const ORG_ID = `${SITE}/#organization`;

export const organization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'Sayd',
  url: SITE,
  logo: `${SITE}/icons/sayd-512.png`,
  email: CONTACT_EMAIL,
  founder: { '@type': 'Person', name: 'Yves Kwameh', url: 'https://yveskwameh.com' },
};

export const website = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${SITE}/#website`,
  name: 'Sayd',
  url: SITE,
  publisher: { '@id': ORG_ID },
  inLanguage: 'en',
};

export const app = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  '@id': `${SITE}/#app`,
  name: 'Sayd',
  description: 'AI dictation for Mac, Windows and iPhone. Talk in any app, and Sayd keeps the words you meant and leaves out the rest.',
  applicationCategory: 'ProductivityApplication',
  operatingSystem: 'macOS 14 or later, Windows 10 or 11, iOS 17 or later',
  installUrl: [`${SITE}/download`, 'https://apps.apple.com/app/id6837662333'],
  url: SITE,
  image: `${SITE}/icons/sayd-512.png`,
  publisher: { '@id': ORG_ID },
  offers: [
    { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro, monthly', price: String(PRICING.proMonthly), priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro, yearly', price: String(PRICING.proYearly), priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Founding member', price: String(PRICING.foundingOnce), priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro pass, 3 months', price: String(PRICING.pass3), priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Pro pass, 12 months', price: String(PRICING.pass12), priceCurrency: 'USD' },
  ],
};

export const faqPage = (items: { q: string; a: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

export const breadcrumbs = (trail: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Sayd', path: '/' }, ...trail].map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${SITE}${t.path === '/' ? '/' : t.path}` })),
});
