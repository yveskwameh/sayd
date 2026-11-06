// Review: Team, Account, a member's limited view, and "Choose your password", at every size, light and dark.
const { chromium } = require('playwright')
const fs = require('fs')
const tok = (f) => fs.readFileSync(`/tmp/claude-0/${f}`, 'utf8').trim()
const shots = [
  ['owner', tok('own.txt'), ['/team', '/account']],
  ['member', tok('act.txt'), ['/', '/users', '/account', '/more', '/team']],
  ['temp', tok('temp.txt'), ['/']],
]
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]) for (const [who, t, paths] of shots) for (const path of paths) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme })
    await ctx.addCookies([{ name: 'sayd_admin', value: t, domain: 'localhost', path: '/' }])
    const p = await ctx.newPage()
    const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    await p.goto('http://localhost:5180' + path)
    await p.waitForTimeout(1500)
    if (who === 'owner' && path === '/team' && w === 1280) { await p.click('text=Invite someone'); await p.waitForTimeout(300); await p.screenshot({ path: `${__dirname}/shots/team-form-${theme}.png`, fullPage: true }) }
    const sw = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    if (sw || errs.length) { bad++; console.log('PROBLEM', who, path, w, theme, sw, errs) }
    await p.screenshot({ path: `${__dirname}/shots/${who}${path.replace(/\//g, '_')}-${w}-${theme}.png`, fullPage: true })
    await ctx.close()
  }
  console.log(bad ? bad + ' problems' : 'all clean')
  await b.close()
})()
