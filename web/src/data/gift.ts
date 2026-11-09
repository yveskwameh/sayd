// Gift passes (Yves, 9 Nov 2026): the website talks to Sayd's server from the visitor's browser for these pages.
// PUBLIC_SAYD_API points a local build at a local server; the live site uses api.getsayd.xyz.
export const API: string = import.meta.env.PUBLIC_SAYD_API ?? 'https://api.getsayd.xyz';
export const MESSAGE_MAX = 300;
export const NAME_MAX = 40;
