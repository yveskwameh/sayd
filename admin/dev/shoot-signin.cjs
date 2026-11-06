// Review: the sign-in screen (email step and code step) at every size, light and dark.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch()
  let bad = 0
  for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1280, 800]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: theme })
    await p.goto('http://localhost:5180/'); await p.waitForSelector('input[type=email]', { timeout: 60000 }); await p.waitForTimeout(400)
    await p.screenshot({ path: `${__dirname}/shots/signin-email-${w}-${theme}.png` })
    await p.fill('input[type=email]', 'someone.with.a.long.address@example.com')
    await p.click('button.btn.pri')
    await p.waitForSelector('.code-input')
    await p.fill('.code-input', '123')
    const sw = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    if (sw) { bad++; console.log('overflow', w, theme) }
    await p.screenshot({ path: `${__dirname}/shots/signin-code-${w}-${theme}.png` })
    await p.close()
  }
  console.log(bad ? bad + ' problems' : 'all clean')
  await b.close()
})()
