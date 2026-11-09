// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://getsayd.xyz',
  trailingSlash: 'never',
  build: { format: 'file' },
  // Share the dev server on the local network, so the site can be tested on a phone on the same WiFi.
  server: { host: true },
  integrations: [sitemap({ filter: (page) => !page.includes('/404') && !page.includes('/checkout') && !page.includes('/gift/') })],
});
