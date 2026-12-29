// T-23. Only stores aggregate Event Timing durations, never input, request or response data.
const assert = require('node:assert/strict')
const fs = require('node:fs')
require('./showroom_fixture.cjs')(async (browser, base) => {
  const p = await browser.newPage({ viewport: {width:390,height:844}, isMobile:true, hasTouch:true })
  const session = await p.context().newCDPSession(p)
  await session.send('Network.enable')
  await session.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750})
  await session.send('Emulation.setCPUThrottlingRate',{rate:4})
  await p.addInitScript(() => {
    window.timings = []
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.interactionId && ['pointerdown','pointerup','click'].includes(e.name))
          window.timings.push({ start:e.startTime, duration:e.duration })
      }
    }).observe({type:'event',durationThreshold:16,buffered:true})
  })
  await p.goto(base)
  await p.locator('.js .slider-controls').waitFor()
  const results = {}
  async function sample(name, locator, expected) {
    const start = await p.evaluate(() => performance.now())
    await locator.tap()
    await expected.waitFor({state:'visible'})
    await p.waitForTimeout(400)
    const samples = await p.evaluate(s => window.timings.filter(t=>t.start>=s).map(t=>t.duration),start)
    results[name] = samples.length ? Math.max(...samples) : null
  }
  await sample('menu',p.locator('#menu'),p.locator('nav a').first())
  await p.keyboard.press('Escape')
  await p.locator('#menu:focus').waitFor()
  await p.locator('.select-pack').first().tap()
  const dialog = p.locator('.drawer')
  await dialog.locator('.buy').waitFor()
  await sample('pack',dialog.locator('.packs a').nth(1),dialog.locator('.packs a[aria-current]').filter({hasText:'5 kg'}))
  await sample('add',dialog.locator('.buy button').last(),dialog.locator('form[action="/cart/set"]'))
  assert.equal(await p.locator('.bag b').innerText(),'1')
  await p.keyboard.press('Escape')
  await p.locator('.drawer').waitFor({state:'hidden'})
  const result = {browser:browser.version(), milliseconds:results}
  console.log(JSON.stringify(result))
  fs.writeFileSync('.review/interaction-times.json',JSON.stringify(result))
}).catch(error=>{console.error(error.message); process.exitCode=1})
