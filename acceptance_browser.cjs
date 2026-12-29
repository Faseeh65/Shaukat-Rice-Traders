// T-01/03/19/23. Chromium, synthetic data, local origin only.
const assert = require('node:assert/strict')
const { AxeBuilder } = require('./.review/node_modules/@axe-core/playwright')
const run = require('./showroom_fixture.cjs')
run(async (browser, base, code) => {
  const errors = []
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await context.route('**/*', route => new URL(route.request().url()).origin === base ?
    route.continue() : route.abort())
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.name))
  page.setDefaultTimeout(12000)
  const fit = async name => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (overflow > 0) errors.push([name, overflow])
  }
  const scan = async name => {
    const { violations } = await new AxeBuilder({ page }).analyze()
    for (const v of violations) errors.push([name, v.id, v.nodes.slice(0,3).map(n => n.target)])
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto(base)
    await page.locator('.js .slider-controls').waitFor()
    await page.locator('[data-step="1"]').tap()
    await page.locator('.hero[data-scene="biryani"]').waitFor()
    for (let i=0; i<3; i++) {
      await page.screenshot({path: '.review/scene-' + width + '-' + i + '.png'})
      await page.waitForTimeout(95)
    }
    await page.locator('[data-step="-1"]').tap()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() => !document.documentElement.classList.contains('animate'))
    await page.locator('.hero[data-scene="impression"]').waitFor()
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.locator('[data-step="1"]').press('Enter')
    await page.locator('.hero[data-scene="biryani"] .button').press('Enter')
    await page.waitForURL(base + '/shop?dish=Biryani')
    await page.goBack()
    await page.locator('.hero .button').waitFor()
    await fit('restored ' + width)
  }
  await page.goto(base)
  await page.locator('.js #menu').focus()
  await page.keyboard.press('Enter')
  await page.locator('nav a:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#menu:focus').waitFor()
  await page.goto(base + '/contact')
  await scan('contact')
  await page.goto(base + '/admin')
  await page.locator('[name=code]').fill(code)
  await page.locator('[name=code]').press('Enter')
  await page.locator('.overview').waitFor()
  for (const route of ['/admin/accounts','/admin/reports','/admin/customers','/admin/stock']) {
    await page.goto(base + route)
    await scan(route)
    await page.setViewportSize({width:320,height:640})
    await fit(route)
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    await fit('200% ' + route)
    await page.setViewportSize({width:390,height:844})
  }
  assert.deepEqual(errors, [])
  console.log('PASS T-01/03/23 scene changes, navigation interruption, Escape focus, contact and owner scans, reflow')
}).catch(e => { console.error(e.message); process.exitCode=1 })
