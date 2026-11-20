// Review: the authenticator app second step (choice, setup with QR, code entry), phone and laptop, light and dark.
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = 'http://localhost:5180'
const sql = (q) => execSync(`npx wrangler d1 execute sayd --local --command "${q}" 2>/dev/null`, { cwd: __dirname + '/..' })
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  for (const theme of ['light', 'dark']) for (const [w, h, ua] of [[390, 844, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'], [320, 640, 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile'], [1280, 800, undefined]]) {
    sql('DELETE FROM admin_verified; DELETE FROM admin_totp')
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, userAgent: ua })
    await ctx.addCookies([{ name: 'sayd_admin', value: 'm.testtoken123', url: BASE }])
    const p = await ctx.newPage()
    const shot = async (n) => {
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) { bad++; console.log('overflow', n, w, theme) }
      await p.screenshot({ path: `${__dirname}/shots/totp-${n}-${w}-${theme}.png`, fullPage: true })
    }
    await p.goto(BASE + '/'); await p.waitForSelector('text=Add a second step', { timeout: 60000 }); await p.waitForTimeout(300)
    await shot('1choice')
    await p.getByRole('button', { name: 'Use an authenticator app' }).click(); await p.waitForSelector('.totp-qr'); await p.waitForTimeout(300)
    await shot('2setup')
    await ctx.close()
  }
  console.log(bad ? bad + ' problems' : 'all clean')
  await b.close()
})()
