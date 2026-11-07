// Founding places on the Founding member card: the change flow on localhost, then the pricing, founders and overview
// screens at every size in light and dark (Yves, 7 Nov 2026).
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const OUT = process.env.OUT || `${__dirname}/shots`
;(async () => {
  const b = await chromium.launch()
  const errs = []
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } })
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(BASE + '/money/pricing', { waitUntil: 'networkidle' })
  await p.waitForTimeout(400)
  const card = p.locator('.price-card').nth(2)
  await card.screenshot({ path: `${OUT}/places-0-card.png` })
  await card.getByRole('button', { name: 'Change places' }).click()
  await card.locator('.places input').fill('10')
  await p.waitForTimeout(150)
  await card.screenshot({ path: `${OUT}/places-1-too-few.png` })
  await card.locator('.places input').fill('100')
  await p.waitForTimeout(150)
  await card.screenshot({ path: `${OUT}/places-2-edit.png` })
  await card.getByRole('button', { name: 'Review change' }).click()
  await p.waitForTimeout(150)
  await card.screenshot({ path: `${OUT}/places-3-review.png` })
  await card.getByRole('button', { name: /Yes, change/ }).click()
  await p.waitForTimeout(900)
  await card.screenshot({ path: `${OUT}/places-4-done.png` })
  await p.close()
  const SIZES = [[320, 800], [390, 844], [768, 1024], [1024, 768], [1280, 900], [1440, 900]]
  for (const theme of ['light', 'dark']) for (const [w, h] of SIZES) for (const path of ['/money/pricing', '/founders', '/']) {
    const q = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme })
    q.on('pageerror', (e) => errs.push(e.message))
    await q.goto(BASE + path, { waitUntil: 'networkidle' })
    await q.waitForTimeout(500)
    const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (over > 0) errs.push(`${path} ${w} ${theme} scrolls sideways by ${over}px`)
    await q.screenshot({ path: `${OUT}/${path.replace(/\//g, '_') || 'home'}-${w}-${theme}.png`, fullPage: true })
    await q.close()
  }
  console.log(errs.length ? errs.join('\n') : 'ok')
  await b.close()
})()
