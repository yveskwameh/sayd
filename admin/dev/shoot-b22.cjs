// Review: the option A user page (every tab, the actions row, billing panels, an open order) and the Feedback page.
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const SIZES = (process.env.SIZES || '320x640,390x844,768x1024,1024x768,1280x800,1440x900').split(',').map((s) => s.split('x').map(Number))
const THEMES = (process.env.THEMES || 'light,dark').split(',')
const TABS = ['overview', 'plan-and-billing', 'usage', 'feedback', 'activity', 'notes']
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  const check = async (p, name) => {
    const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, out: [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.utabs,.fb-filters,.chips,.orow') }).map((e) => e.className || e.tagName).slice(0, 5) }))
    if (r.sw > r.cw || r.out.length) { bad++; console.log('PROBLEM', name, JSON.stringify(r)) }
  }
  for (const theme of THEMES) for (const [w, h] of SIZES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: w < 500 ? 2 : 1 })
    for (const t of TABS) {
      const p = await ctx.newPage()
      const errs = []
      p.on('pageerror', (e) => errs.push(e.message))
      await p.goto(`${BASE}/users/u00015?tab=${t}`, { waitUntil: 'networkidle' })
      await p.waitForTimeout(300)
      if (t === 'plan-and-billing') { await p.locator('button.orow').first().click(); await p.waitForTimeout(200) }
      const name = `u-${t}-${w}-${theme}`
      await check(p, name)
      if (errs.length) { bad++; console.log('ERR', name, errs) }
      await p.screenshot({ path: `${__dirname}/shots/${name}.png`, fullPage: true })
      await p.close()
    }
    // Billing panels
    for (const label of ['Give extra days', 'Cancel at period end', 'Refund and end Pro now']) {
      const p = await ctx.newPage()
      await p.goto(`${BASE}/users/u00015?tab=plan-and-billing`, { waitUntil: 'networkidle' })
      await p.getByRole('button', { name: label }).click()
      await p.fill('textarea', 'Checking the panel')
      await p.waitForTimeout(200)
      const name = `bill-${label.split(' ')[0].toLowerCase()}-${w}-${theme}`
      await check(p, name)
      await p.locator('.act-panel').screenshot({ path: `${__dirname}/shots/${name}.png` })
      await p.close()
    }
    // Phone menus
    if (w < 761) {
      const p = await ctx.newPage()
      await p.goto(`${BASE}/users/u00015`, { waitUntil: 'networkidle' })
      await p.locator('.actbar-phone > .btn').click()
      await p.waitForTimeout(150)
      await p.screenshot({ path: `${__dirname}/shots/menu-actions-${w}-${theme}.png` })
      await p.locator('.actbar-phone > .btn').click()
      await p.locator('.utabs-pick').click()
      await p.waitForTimeout(150)
      await p.screenshot({ path: `${__dirname}/shots/menu-tabs-${w}-${theme}.png` })
      await p.close()
    }
    const p = await ctx.newPage()
    const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    await p.goto(`${BASE}/feedback`, { waitUntil: 'networkidle' })
    await p.waitForTimeout(400)
    await check(p, `fb-${w}-${theme}`)
    if (errs.length) { bad++; console.log('ERR feedback', errs) }
    await p.screenshot({ path: `${__dirname}/shots/fb-${w}-${theme}.png`, fullPage: true })
    await p.close()
    await ctx.close()
  }
  console.log(bad ? `${bad} problems` : 'all clean')
  await b.close()
})()
