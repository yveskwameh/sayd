// Review: each account action's panel open on the user page, and the Alerts screen with notifications allowed.
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const SIZES = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]
const ACTIONS = ['End free Pro', "Set this week's words", 'Edit name or email', 'Sign out everywhere', 'Suspend', 'Delete account']
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  for (const theme of ['light', 'dark']) for (const [w, h] of SIZES) {
    for (const a of ACTIONS) {
      const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme })
      const errs = []
      p.on('pageerror', (e) => errs.push(e.message))
      await p.goto(BASE + '/users/u00010', { waitUntil: 'networkidle' })
      await p.getByRole('button', { name: a, exact: true }).click()
      await p.waitForTimeout(400)
      if (a === 'Edit name or email') await p.fill('input[type=email]', 'new.address@example.com')
      await p.fill('textarea', 'Checking the panel')
      const panel = p.locator('.act-panel')
      const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out: [...document.querySelectorAll('.act-panel *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 4) }))
      const name = `act-${a.replace(/[^a-z]/gi, '').slice(0, 10)}-${w}-${theme}`
      await panel.screenshot({ path: `${__dirname}/shots/${name}.png` })
      if (r.sw > r.cw || r.out.length || errs.length) { bad++; console.log('PROBLEM', name, JSON.stringify(r), errs) }
      await p.close()
    }
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, permissions: ['notifications'] })
    const p = await ctx.newPage()
    await p.goto(BASE + '/alerts', { waitUntil: 'networkidle' })
    await p.waitForTimeout(600)
    await p.screenshot({ path: `${__dirname}/shots/alerts-allowed-${w}-${theme}.png`, fullPage: true })
    await ctx.close()
  }
  console.log(bad ? `${bad} problems` : 'all clean')
  await b.close()
})()
