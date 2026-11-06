// Review: every page at phone, tablet, laptop and wide sizes, light and dark.
// Fails on sideways scrolling or anything poking out of the page.
const { chromium } = require('playwright')
const BASE = process.env.BASE || 'http://localhost:5180'
const SIZES = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]
const PAGES = (process.env.PAGES || '/,/users,/users?u=u00003').split(',')
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  for (const theme of ['light', 'dark']) for (const [w, h] of SIZES) for (const path of PAGES) {
    const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme })
    const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
    await p.goto(BASE + path, { waitUntil: 'networkidle' })
    await p.waitForTimeout(700)
    const r = await p.evaluate(() => {
      const de = document.documentElement
      const out = []
      for (const el of document.querySelectorAll('body *')) {
        const rc = el.getBoundingClientRect()
        if (rc.width && rc.right > innerWidth + 1 && !el.closest('.chips,.hide-m [style*=overflow],table') && getComputedStyle(el).position !== 'fixed') out.push(el.className || el.tagName)
      }
      return { sw: de.scrollWidth, cw: de.clientWidth, out: [...new Set(out)].slice(0, 5) }
    })
    const name = `${path.replace(/[/?=]/g, '_') || 'home'}-${w}-${theme}`
    await p.screenshot({ path: `${__dirname}/shots/${name}.png`, fullPage: true })
    const problem = r.sw > r.cw || r.out.length || errs.length
    if (problem) { bad++; console.log('PROBLEM', name, JSON.stringify(r), errs.slice(0, 3)) }
    await p.close()
  }
  console.log(bad ? `${bad} problems` : 'all clean')
  await b.close()
})()
