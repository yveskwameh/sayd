// Who sells Sayd, for the Terms, Privacy and Refunds pages. Paddle checks that this legal name matches the
// name on the Paddle account exactly. `address` is the postal address the Privacy notice needs (Paddle asks for
// one). Yves chose (5 Nov 2026) to keep it empty: the Privacy page then says the address is available on request by email.
import { CONTACT_EMAIL } from './contact';
export const LEGAL = {
  // Matches the Paddle account exactly (first name Yves, last name Vonsaata), as Paddle requires.
  name: 'Yves Vonsaata',
  trading: 'Sayd',
  email: CONTACT_EMAIL,
  address: '',
  updated: '5 November 2026',
};
