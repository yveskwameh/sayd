(async () => {
const { chromium } = require('playwright')
const fs = require('fs')
const svg = fs.readFileSync(__dirname + '/icon-square.svg', 'utf8')
const b = await chromium.launch(); const p = await b.newPage()
for (const [n, size] of [['icon-192.png',192],['icon-512.png',512],['apple-touch-icon.png',180]]) {
  await p.setViewportSize({ width: size, height: size })
  await p.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`)
  await p.screenshot({ path: __dirname + '/../public/' + n, omitBackground: true })
}
await b.close()
})()
