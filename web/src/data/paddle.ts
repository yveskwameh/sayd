// Paddle settings for the checkout page (getsayd.xyz/checkout). Neither value is secret:
// the client-side token is meant to sit in the browser. The backend's wrangler.toml holds the same two values.
// Going live: set env to 'live' and swap in the live client-side token (starts with live_).
export const PADDLE = {
  env: 'sandbox' as 'sandbox' | 'live',
  clientToken: 'test_c91a6c7defd49c9258016c4c275',
};
