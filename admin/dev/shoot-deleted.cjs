// Deleted accounts: the Deleted list, a deleted person's page and the Restore panel, every size, light and dark.
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const SIZES = [[320, 800], [390, 844], [768, 1024], [1024, 800], [1280, 900], [1440, 900]]
;(async () => {
  const b = await chromium.launch(); const probs = []
  for (const theme of ['light', 'dark']) for (const [w, h] of SIZES) {
    for (const [name, path, restore] of [['list', '/users?f=deleted'], ['user', '/users/del2'], ['admin', '/users/del4', true]]) {
      const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: w < 1024 ? 2 : 1 })
      p.on('pageerror', (e) => probs.push(`${name} ${w}: ${e.message}`))
      await p.goto(BASE + path, { waitUntil: 'networkidle' })
      await p.waitForTimeout(400)
      if (restore) { await p.getByRole('button', { name: 'Restore account' }).click(); await p.waitForTimeout(300) }
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) probs.push(`${name} ${w} ${theme}: sideways scroll`)
      await p.screenshot({ path: `${__dirname}/shots/deleted-${name}-${w}-${theme}.png`, fullPage: true })
      await p.close()
    }
  }
  console.log(probs.length ? probs.join('\n') : 'no problems'); await b.close()
})()
