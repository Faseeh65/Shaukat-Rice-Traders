// Local-only browser integration. Serve real Next.js routes, with an in-memory
// Postgres instance and a process-local Auth transport. No real API requests.
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { once } = require('node:events')
const { chromium } = require('../../.review/node_modules/playwright')
const { PGlite, initialize, uid } = require('./fresh.cjs')
const path = require('node:path')
const host = '127.0.0.1'
const project = 'https://zxneqfnbwnoidciiybqw.supabase.co'
const authToken = crypto.randomUUID()
const privateDir = path.resolve('.review')
process.env.TMP = process.env.TEMP = privateDir
process.env.NODE_ENV = 'production'
process.env.SUPABASE_URL = project
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
process.env.VERCEL = ''
process.env.RICE_VIEW_URL = ''
const db = new PGlite()
const execute = async (cmd = null) =>
  (await db.query('select public.rice_office($1) result', [cmd ? JSON.stringify(cmd) : null])).rows[0].result
async function main() {
  await initialize(db)
  await db.exec(`reset role; insert into rice.admin_user(user_id) values('${uid}');set role authenticated`)
  const server = createServer()
  server.listen(0, host)
  await once(server, 'listening')
  const port = server.address().port
  const base = 'http://' + host + ':' + port
  const native = global.fetch
  let officeInstalled = true
  global.fetch = async (input, init) => {
    const r = new Request(input, init),
      url = new URL(r.url)
    if (url.origin === base) return native(input, init)
    if (url.origin !== project || r.headers.get('apikey') !== 'sb_publishable_test')
      throw Error('Unexpected outbound request')
    if (url.pathname === '/auth/v1/token') return Response.json({ user: { id: uid }, access_token: authToken })
    if (url.pathname === '/rest/v1/rpc/rice_pack_images' || url.pathname.startsWith('/storage/v1/object/'))
      return require('./photos.cjs').storage(db, r, authToken)
    if (url.pathname === '/rest/v1/rpc/rice_shop_copy')
      return Response.json((await db.query('select public.rice_shop_copy() result')).rows[0].result)
    if (r.headers.get('authorization') !== 'Bearer ' + authToken) return new Response(null, { status: 403 })
    if (url.pathname === '/auth/v1/logout') return new Response(null, { status: 204 })
    if (url.pathname === '/auth/v1/user') return Response.json({ id: uid, email: 'owner@example.test' })
    if (url.pathname === '/rest/v1/rpc/rice_dashboard')
      return Response.json((await db.query('select public.rice_dashboard() result')).rows[0].result)
    if (url.pathname === '/rest/v1/rpc/rice_office') {
      if (!officeInstalled) return new Response(null, { status: 404 })
      try {
        return Response.json(await execute((await r.json()).command))
      } catch (e) {
        console.error(e.message)
        return new Response(null, { status: 400 })
      }
    }
    throw Error('Unexpected endpoint')
  }
  const app = require('next')({ dev: false, hostname: host, port })
  await app.prepare()
  server.on('request', app.getRequestHandler())
  const browser = await chromium.launch({ args: ['--disable-gpu', '--renderer-process-limit=2'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 160))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  await page.route('**/*', (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()))
  await page.addInitScript(() => {
    window.print = () => {
      window.printCount = (window.printCount || 0) + 1
    }
  })
  const click = (name, where = page) => where.getByRole('button', { name, exact: true }).first().click()
  const dlg = page.getByRole('dialog')
  const fill = (name, value) => dlg.locator('[name="' + name + '"]').fill(value)
  const nav = async (group, name) => {
    const parent = page.locator('.rail').getByRole('button', { name: group, exact: true })
    if ((await parent.getAttribute('aria-expanded')) !== 'true') await parent.click()
    await click(name, page.locator('.rail'))
    await page.getByRole('heading', { name, level: 1, exact: true }).waitFor()
  }
  const done = async (confirm = false) => {
    await dlg.locator('button.primary').click()
    if (confirm) await click('Confirm and save', dlg)
    await dlg.waitFor({ state: 'hidden' })
  }
  const choose = async (text) => {
    const label = dlg
      .locator('label')
      .filter({ hasText: /^(Customer|Supplier)/ })
      .locator('select')
      .first()
    await label.selectOption({ index: 1 })
    assert.ok((await label.locator('option:checked').innerText()).includes(text))
  }
  const pay = async (n) => dlg.getByLabel('Paid amount').fill(n)
  const item = async (n, rate) => {
    await dlg.locator('.line select').first().selectOption('R25')
    await dlg.getByLabel('Quantity').fill(n)
    await dlg.getByLabel('Rate (PKR)').fill(rate)
  }
  const snap = async (name) =>
    page.screenshot({ path: path.join(privateDir, name + '.png'), animations: 'disabled' })
  try {
    await page.goto(base + '/admin')
    await page.locator('input[name=email]').fill('owner@example.test')
    await page.locator('input[name=password]').fill('offline-fixture')
    await click('Sign in')
    await page.waitForURL(base + '/admin/dashboard')
    await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor()
    await page.locator('.module-grid').waitFor()
    await snap('office-start')
    await page.setViewportSize({ width: 390, height: 900 })
    await snap('office-start-mobile')
    await page.locator('.module-grid button').filter({ hasText: 'CRM' }).click()
    await page.getByRole('heading', { name: 'Customers', level: 1 }).waitFor()
    await page.setViewportSize({ width: 1440, height: 1000 })
    await nav('Administration', 'SOPs')
    await page.locator('textarea[name=sales]').fill('Internal handling instruction')
    page.once('dialog', (d) => d.accept())
    await click('Save SOPs')
    await page.locator('.workspace-settings button:disabled').waitFor()
    await nav('Website', 'Shop settings')
    await page.locator('textarea[name=about]').fill('Approved story')
    page.once('dialog', (d) => d.accept())
    await click('Publish shop settings')
    await page.locator('.workspace-settings button:disabled').waitFor()
    await page.goto(base + '/about')
    await page.getByText('Approved story', { exact: true }).waitFor()
    assert.ok(!(await page.content()).includes('Internal handling instruction'))
    await db.exec('reset role; update rice.erp_config set posting=true;set role authenticated')
    await page.goto(base + '/admin/dashboard')
    await nav('Administration', 'SOPs')
    assert.equal(await page.locator('textarea[name=sales]').inputValue(), 'Internal handling instruction')
    await nav('Administration', 'Business settings')
    await click('Edit business settings')
    await fill('address', 'Faisalabad')
    await done()
    assert.equal((await execute()).config.business.address, 'Faisalabad')
    await nav('Purchasing', 'Suppliers')
    await click('New supplier')
    await fill('name', 'Mill')
    await done()
    await nav('Inventory', 'Products')
    await click('Add product')
    for (const [k, v] of Object.entries({
      name: 'Golden Basmati',
      sku: 'R25',
      bag: '25',
      retail: '6000',
      wholesale: '6000',
      variety: 'Basmati',
    }))
      await fill(k, v)
    const choosePhoto = async (file) => {
      await dlg.locator('input[name=photo]').setInputFiles('public/static/' + file + '-450.webp')
      await dlg.locator('img[alt="Selected product photo"]').evaluate((img) => img.decode())
    }
    await choosePhoto('handi')
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await dlg.evaluate((el) => { el.scrollTop = 0 })
    await snap('inventory-new-photo')
    await done()
    const thumbnail = page.locator('.inventory-sku img')
    await thumbnail.evaluate((img) => img.decode())
    const original = await thumbnail.getAttribute('src')
    assert.equal((await fetch(base + '/pack-image/R25')).status, 404)
    await page.setViewportSize({ width: 1440, height: 1000 })
    await nav('Purchasing', 'Purchase invoices')
    await click('New purchase')
    await choose('Mill')
    await item('100', '5000')
    await done(true)
    let state = await execute()
    assert.equal(state.stock[0].grams, '2500000')
    assert.equal(state.docs[0].total, '50000000')
    await click('Supplier payment')
    await dlg.getByLabel('Amount (PKR)').fill('300000')
    await pay('300000')
    await done(true)
    await nav('CRM', 'Customers')
    await click('New customer')
    await fill('name', 'Customer')
    await done()
    await nav('Sales', 'Point of sale')
    await click('New sale')
    await choose('Customer')
    await item('10', '6000')
    await pay('40000')
    await snap('office-pos')
    await click('Hold sale')
    await dlg.waitFor({ state: 'hidden' })
    assert.equal((await execute()).stock[0].grams, '2500000')
    await nav('Sales', 'Held sales')
    await click('Resume')
    await done(true)
    await page.locator('.sheet').waitFor()
    state = await execute()
    assert.equal(state.docs[0].total, '6000000')
    assert.equal(state.docs[0].cost, '5000000')
    assert.equal(state.stock[0].grams, '2250000')
    for (const width of ['A4', '80', '58']) {
      await page.getByLabel('Paper width').selectOption(width)
      await snap('invoice-' + width)
      const download = page.waitForEvent('download')
      await click('Download PDF')
      await (await download).saveAs(path.join(privateDir, 'office-' + width + '.pdf'))
      await click('Print')
      await page.pdf({ path: path.join(privateDir, 'print-' + width + '.pdf'), preferCSSPageSize: true })
    }
    await click('Print')
    assert.equal(await page.evaluate(() => window.printCount), 4)
    assert.deepEqual(await execute(), state)
    await click('Back')
    await nav('Sales', 'Sales invoices')
    await click('Payment receipt')
    await dlg.getByLabel('Amount (PKR)').fill('20000')
    await pay('20000')
    await done(true)
    await nav('Finance', 'Expenses')
    await click('Record expense')
    await dlg.getByLabel('Amount (PKR)').fill('2000')
    await pay('2000')
    await done(true)
    await nav('Reports', 'Profit and loss')
    await page.getByText('8,000', { exact: true }).waitFor()
    await click('Dashboard', page.locator('.rail'))
    await page.getByText('Rs. 8,000', { exact: true }).waitFor()
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 960 })
      await snap('office-dashboard-' + width)
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'overflow ' + width
      )
    }
    await page.setViewportSize({ width: 1440, height: 960 })
    await nav('Inventory', 'Products')
    await click('Edit')
    await dlg.locator('.pack-photo img').evaluate((img) => img.decode())
    await choosePhoto('pulao')
    await fill('retail', '6500')
    await done()
    await page.waitForFunction((src) => {
      const img = document.querySelector('.inventory-sku img')
      return img && img.getAttribute('src') !== src && img.naturalWidth > 0
    }, original)
    assert.equal((await execute()).items[0].retail, '650000')
    assert.equal((await execute()).docs.find((d) => d.kind === 'Sale').snapshot.lines[0].rate, '600000')
    const before = (await execute()).items[0]
    await page.setViewportSize({ width: 390, height: 844 })
    await snap('inventory-products-mobile')
    await click('Edit photo')
    page.once('dialog', (d) => d.accept())
    await click('Remove photo', dlg)
    await dlg.getByText('Photo removed.').waitFor()
    await click('Close', dlg)
    await click('Add photo')
    await choosePhoto('handi')
    await click('Upload photo', dlg)
    await dlg.getByText(/Photo saved/).waitFor()
    await click('Close', dlg)
    await thumbnail.evaluate((img) => img.decode())
    assert.deepEqual((await execute()).items[0], before)
    await page.setViewportSize({ width: 1440, height: 960 })
    await nav('Website', 'Product catalogue')
    await page.getByText('Product photo', { exact: true }).filter({ visible: true }).first().click()
    await page.locator('details[open] .pack-photo img').first().evaluate((img) => img.decode())
    page.once('dialog', (d) => d.accept())
    await click('Publish')
    await page.getByRole('button', { name: 'Unpublish', exact: true }).waitFor()
    assert.equal((await execute()).items[0].listed, true)
    assert.equal((await fetch(base + '/pack-image/R25')).status, 200)
    page.once('dialog', (d) => d.accept())
    await click('Unpublish')
    await page.getByRole('button', { name: 'Publish', exact: true }).waitFor()
    assert.equal((await execute()).items[0].listed, false)
    assert.equal((await fetch(base + '/pack-image/R25')).status, 404)
    console.log('Verified inventory photo creation, edit, removal, SKU sharing and publish controls.')
    const names = await page.locator('.rail-scroll>div>button').allTextContents()
    for (const group of names) {
      const parent = page.locator('.rail').getByRole('button', { name: group, exact: true })
      if ((await parent.getAttribute('aria-expanded')) !== 'true') await parent.click()
      for (const name of await page.locator('.subnav button').allTextContents()) {
        await nav(group, name)
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          name + ' overflow'
        )
      }
    }
    officeInstalled = false
    await page.goto(base + '/admin/dashboard')
    await page.getByRole('heading', { name: 'ERP and CRM are unavailable' }).waitFor()
    await page.getByText('Add a pack', { exact: true }).waitFor()
    officeInstalled = true
    await page.getByRole('link', { name: 'Check connection again' }).click()
    await page.getByRole('heading', { name: 'Dashboard', level: 1 }).waitFor()
    await page.getByRole('button', { name: 'New sale', exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log(
      'Browser passed: purchasing, sale, payment, expense, profit, downloads, print invocation, immutable reprints, navigation and mobile.'
    )
  } catch (error) {
    console.error(page.url(), errors.slice(0, 4), (await page.locator('body').innerText()).slice(-700))
    await snap('office-failure')
    throw error
  } finally {
    await browser.close()
    server.close()
    await app.close()
  }
}
main()
  .then(() => db.close())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
