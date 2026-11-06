const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch()
  const shots = [['/', 1440, 900, 'light', 'ov-d'], ['/', 390, 844, 'dark', 'ov-m'], ['/users?u=u00004', 1440, 900, 'light', 'us-d'], ['/users', 390, 844, 'dark', 'us-m']]
  for (const [p, w, h, t, n] of shots) {
    const pg = await b.newPage({ viewport: { width: w, height: h }, colorScheme: t, deviceScaleFactor: 2 })
    await pg.goto('http://localhost:5180' + p, { waitUntil: 'networkidle' }); await pg.waitForTimeout(800)
    await pg.screenshot({ path: `/tmp/claude-0/${n}.png` }); await pg.close()
  }
  await b.close()
})()
