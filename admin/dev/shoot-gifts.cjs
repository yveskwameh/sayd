// Finance > Codes with the Gifts list: every size in light and dark. Localhost only.
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const SIZES = [[320, 800], [390, 844], [768, 1024], [1024, 800], [1280, 900], [1440, 900]]
;(async () => {
  const b = await chromium.launch()
  const problems = []
  for (const opt of ['c']) for (const theme of ['light', 'dark']) for (const [w, h] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: w >= 1024 ? 1 : 2 })
    p.on('pageerror', (e) => problems.push(`${opt} ${w}: ${e.message}`))
    await p.goto(`${BASE}/money/codes`, { waitUntil: 'networkidle' })
    await p.waitForTimeout(400); await p.evaluate(() => [...document.querySelectorAll('section.card')].pop()?.scrollIntoView())
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (wide) problems.push(`${opt} ${w} ${theme}: sideways scroll`)
    await p.screenshot({ path: `${__dirname}/shots/gifts-${opt}-${w}-${theme}.png`, fullPage: true })
    await p.close()
  }
  console.log(problems.length ? problems.join('\n') : 'no problems')
  await b.close()
})()
