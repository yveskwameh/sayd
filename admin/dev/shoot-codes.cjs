// Finance > Codes: every size in light and dark, plus making a creator code. Localhost only.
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
    await p.waitForTimeout(400)
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (wide) problems.push(`${opt} ${w} ${theme}: sideways scroll`)
    await p.screenshot({ path: `${__dirname}/shots/codes-${opt}-${w}-${theme}.png`, fullPage: true })
    await p.close()
  }
  // Making a creator code
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } })
  await p.goto(`${BASE}/money/codes`, { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'New' }).first().click()
  await p.getByPlaceholder('Tolu Builds').fill('Kemi Codes')
  await p.getByRole('button', { name: 'Make a creator code' }).click()
  await p.waitForTimeout(500)
  await p.screenshot({ path: `${__dirname}/shots/codes-make.png` })
  console.log(problems.length ? problems.join('\n') : 'no problems')
  await b.close()
})()
