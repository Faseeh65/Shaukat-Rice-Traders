// Cold browser profiles, warm localhost build, reproducible synthetic network conditions.
const { chromium } = require('../../.review/node_modules/playwright')
const { once } = require('node:events')
const host = '127.0.0.1'
async function lab(base) {
  const browser = await chromium.launch({ args: ['--disable-gpu'] })
  try {
    if (process.env.SHOP_BASELINE === '1') {
      const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
      for (const [name, path] of Object.entries({
        home: '/',
        shop: '/shop',
        filtered: '/shop?dish=Biryani',
        about: '/about',
        trade: '/wholesale',
      })) {
        await page.goto(base + path)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: 'docs/review/before/' + name + '.jpg', quality: 82 })
      }
      await page.close()
    }
    for (let trial = 1; trial <= 3; trial++)
      for (const path of ['/', '/shop', '/rice/DEMO-BIR-5']) {
        await fetch(base + path)
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          reducedMotion: 'reduce',
        })
        const session = await page.context().newCDPSession(page)
        await session.send('Network.enable')
        await session.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 80,
          downloadThroughput: 200000,
          uploadThroughput: 90000,
        })
        await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        await page.addInitScript(() =>
          new PerformanceObserver((l) => (window.lcp = l.getEntries().at(-1).startTime)).observe({
            type: 'largest-contentful-paint',
            buffered: true,
          })
        )
        await page.addInitScript(() => {
          window.cls = 0
          new PerformanceObserver((l) =>
            l.getEntries().forEach((e) => {
              if (!e.hadRecentInput) window.cls += e.value
            })
          ).observe({ type: 'layout-shift', buffered: true })
        })
        const res = await page.goto(base + path)
        await page.waitForTimeout(2200)
        console.log(
          path,
          res.status(),
          await page.evaluate(() => ({
            fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
            lcp: window.lcp,
            cls: window.cls,
            bytes: [
              ...performance.getEntriesByType('navigation'),
              ...performance.getEntriesByType('resource'),
            ].reduce((a, r) => a + r.transferSize, 0),
          }))
        )
        await page.close()
      }
  } finally {
    await browser.close()
  }
}
module.exports = lab
if (require.main === module)
  (async () => {
    process.env.NODE_ENV = 'production'
    process.env.SUPABASE_URL = 'https://disabled.invalid'
    process.env.RICE_VIEW_URL = ''
    const server = require('node:http').createServer().listen(0, host)
    await once(server, 'listening')
    const port = server.address().port
    const app = require('next')({ dev: false, hostname: host, port })
    await app.prepare()
    server.on('request', app.getRequestHandler())
    await lab('http://' + host + ':' + port)
  })().then(
    () => process.exit(0),
    (e) => {
      console.error(e)
      process.exit(1)
    }
  )
