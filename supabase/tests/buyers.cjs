const assert = require('node:assert/strict')
const { chromium } = require('../../.review/node_modules/playwright')
module.exports = async function buyers(base, db, guest, password) {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--renderer-process-limit=2'] })
  const errors = []
  let p
  const goto = async (path) => {
    const response = await p.goto(base + path)
    assert.equal(response.status(), 200, path)
    await p.locator(path === '/admin' ? 'form[action="/admin/action"]' : 'html.js').waitFor()
  }
  const click = (name, root = p) => root.getByRole('button', { name, exact: true }).first().click()
  const fill = (name, value) =>
    p
      .locator('[name="' + name + '"]')
      .first()
      .fill(value)
  const check = async (text) => assert.ok((await p.locator('main').innerText()).includes(text), text)
  const snap = async (name) =>
    p.screenshot({ path: '.review/rollback/' + name + '.png', fullPage: true, animations: 'disabled' })
  const size = async (width) => {
    await p.setViewportSize({ width, height: width < 500 ? 844 : 940 })
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      p.url() + ' overflow ' + width
    )
  }
  async function page(width) {
    const q = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' })
    q.setDefaultTimeout(15000)
    q.on('pageerror', (e) => errors.push(e.message))
    await q.route('**/*', (r) => (new URL(r.request().url()).origin === base ? r.continue() : r.abort()))
    return q
  }
  const query = async (sql) => (await db.query(sql)).rows
  try {
    for (const width of [390, 1440]) {
      p = await page(width)
      await goto('/')
      await p.locator('.film .opening h1').waitFor()
      await p.locator('.featured .pack-card').first().waitFor()
      await p.evaluate(() => document.fonts.ready)
      await p.screenshot({ path: '.review/rollback/home-' + width + '.jpg' })
      await p.locator('.finder').press('Enter')
      await click('Biryani')
      await p.locator('.finder-panel a[href="/shop?dish=Biryani"]').waitFor()
      await p.keyboard.press('Escape')
      assert.ok(await p.locator('.finder').evaluate((el) => document.activeElement === el))
      for (const [i, sku] of ['DEMO-BIR-5', 'DEMO-PUL-2', 'DEMO-DAY-1', 'DEMO-BWL-1'].entries()) {
        await p.locator('[data-choice="' + i + '"]').press('Enter')
        const dialog = p.locator('.finder-panel')
        await dialog
          .locator('a[href="/rice/' + sku + '"]')
          .first()
          .waitFor()
        await p.keyboard.press('Escape')
      }
      await goto('/shop#search')
      await fill('q', 'basmati')
      await p.locator('#search').press('Enter')
      await p.waitForURL('**/shop?q=basmati')
      assert.equal(await p.locator('.pack-card').count(), 2)
      await check('PKR 400/kg')
      await snap('search-' + width)
      const bir = p.locator('.pack-card').filter({ hasText: '1121' })
      await click('Add to cart', bir)
      await p.getByRole('link', { name: 'View cart', exact: true }).click()
      await p.locator('[aria-label="Increase DEMO-BIR-5"]').click()
      await goto('/shop?dish=Everyday')
      await click('Add to cart')
      await p.getByRole('link', { name: 'View cart', exact: true }).click()
      await p.reload()
      await p.locator('.cart-line').last().waitFor()
      await check('3 packs · 11 kg')
      await check('PKR 4,300')
      await p.locator('.cart-line').filter({ hasText: 'Everyday' }).getByText('Remove').click()
      await check('2 packs · 10 kg')
      await check('PKR 4,000')
      await snap('cart-' + width)
      await p.locator('main a[href="/checkout"]').click()
      await fill('area', 'Wrong City')
      await p.getByText(/Delivery unavailable/).waitFor()
      for (const k of ['name', 'area', 'address', 'phone']) await fill(k, guest[k])
      await p.locator('footer a[href="/privacy"]').click()
      await p.goBack()
      await p.getByText('Place order · PKR 4,150').waitFor()
      await snap('checkout-' + width)
      const place = p.getByText('Place order · PKR 4,150')
      if (width === 390)
        await p.route(
          '**/guest',
          async (r) => {
            await r.fetch()
            await r.abort()
          },
          { times: 1 }
        )
      await place.evaluate((b) => {
        b.click()
        b.click()
      })
      await p.waitForURL('**/confirmation')
      await p.getByText('Order saved').waitFor()
      await check('PKR 4,150')
      await p.reload()
      await p.getByText('Order saved').waitFor()
      await snap('confirmation-' + width)
      assert.equal((await query('select ref from rice.orders')).length, width === 390 ? 1 : 3)
      assert.equal(await p.locator('.bag b').innerText(), '0')
      await goto('/shop')
      for (const b of await p.getByRole('button', { name: 'Add to cart' }).all()) {
        await b.click()
        await click('Continue shopping', p.locator('dialog[open]'))
      }
      await goto('/checkout')
      await checkAfter(p, '4 packs · 9 kg')
      for (const k of ['name', 'area', 'address', 'phone']) await fill(k, guest[k])
      await p.getByText('Place order · PKR 3,700').press('Enter')
      await p.waitForURL('**/confirmation')
      await p.getByText('Order saved').waitFor()
      await check('PKR 3,700')
      await p.close()
      console.log(width, 'both guest purchases, refresh, cart edits and draft restore passed')
    }
    p = await page(390)
    const stock = () => query('select id,on_hand,reserved from rice.balance order by id')
    const beforeEnquiries = await stock()
    for (const [url, trade] of [
      ['/contact', false],
      ['/wholesale?sku=DEMO-BIR-5', true],
    ]) {
      await goto(url)
      await fill('name', guest.name)
      await fill('reply', 'buyer@example.test')
      if (trade) {
        assert.match(await p.locator('[name=rice]').inputValue(), /1121/)
        await fill('city', guest.area)
        await fill('quantity', '50 kg')
      } else await p.locator('select[name=topic]').selectOption('Product')
      await fill('message', 'Test question')
      if (!trade) {
        await p.route('**/guest', (r) => r.abort(), { times: 1 })
        await click('Send enquiry')
        await p.locator('form [role=alert]').waitFor()
        assert.equal(await p.locator('[name=message]').inputValue(), 'Test question')
      }
      await p.getByText('Send enquiry', { exact: true }).evaluate((b) => {
        b.click()
        b.click()
      })
      await p.getByText('Enquiry received').waitFor()
      assert.deepEqual(await stock(), beforeEnquiries)
      assert.equal((await query('select id from rice.enquiry')).length, trade ? 2 : 1)
      assert.equal((await query('select ref from rice.orders')).length, 4)
    }
    assert.equal((await query('select id from rice.enquiry')).length, 2)
    assert.equal((await query('select ref from rice.orders')).length, 4)
    console.log('Both enquiries, retry, duplicate clicks, no extra orders')
    const session = await p.context().newCDPSession(p)
    for (const path of [
      '/',
      '/shop',
      '/rice/DEMO-BIR-5',
      '/wholesale',
      '/contact',
      '/delivery',
      '/about',
      '/faq',
      '/returns',
      '/terms',
      '/privacy',
      '/sitemap',
      '/policies',
      '/cart',
      '/checkout',
      '/confirmation',
    ]) {
      await goto(path)
      for (const width of [360, 390, 768, 1024, 1366, 1440, 320]) await size(width)
      await size(1440)
      // At 200% browser zoom a 1440px screen has a 720 CSS px layout viewport.
      await session.send('Emulation.setDeviceMetricsOverride', {
        mobile: false,
        width: 720,
        height: 470,
        deviceScaleFactor: 2,
      })
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path + ' zoom')
      await session.send('Emulation.clearDeviceMetricsOverride')
      if (path === '/rice/DEMO-BIR-5') {
        await size(390)
        await snap('product-390')
        const button = await p.locator('.sticky-buy').boundingBox()
        const checker = await p.locator('label').filter({ hasText: 'Check area' }).boundingBox()
        assert.ok(button.y + button.height <= checker.y)
        await p.route('**/static/handi.webp', (r) => r.abort())
        await p.reload()
        await p.getByText('Photo unavailable').waitFor()
        await p.unroute('**/static/handi.webp')
      }
    }
    console.log('Template widths and error checks', errors)
    await size(1440)
    await goto('/shop?q=basmati&dish=Biryani')
    await p.locator('h3 a').click()
    await checkAfter(p, '1121 Basmati')
    await p.goBack()
    await p.locator('html.js .pack-card h3').waitFor()
    assert.match(p.url(), /dish=Biryani/)
    await goto('/shop?q=unmatched')
    await check('No matches')
    await db.exec(`insert into rice.pool values('pack/SMALL',10);
       insert into rice.offer(sku,name,pack,pool,units,price,published) values('SMALL','1121 Basmati','1 kg','pack/SMALL',1,400,1);
       update rice.web_settings set products='{"DEMO-BIR-5":{"group":"bir"},"SMALL":{"group":"bir","dish":"Biryani"}}'`)
    await goto('/shop?dish=Biryani')
    for (const sku of ['DEMO-BIR-5', 'SMALL']) {
      await p.locator('.pack-card select').selectOption(sku)
      await click('Add to cart')
      await click('Continue shopping', p.locator('dialog[open]'))
    }
    await goto('/cart')
    await checkAfter(p, '2 packs · 6 kg')
    await p.locator('.cart-line').first().getByText('Remove').click()
    await check('1 pack · 1 kg')
    await check('PKR 400')
    await goto('/checkout')
    for (const k of ['name', 'area', 'address', 'phone']) await fill(k, guest[k])
    await db.exec("update rice.offer set price=410 where sku='SMALL'")
    await click('Place order · PKR 550')
    await p.getByText(/A pack or delivery cost changed/).waitFor()
    await p.reload()
    await db.exec("update rice.offer set published=0 where sku='SMALL'")
    await click('Place order · PKR 560')
    await p.getByText(/A pack or delivery cost changed/).waitFor()
    await goto('/cart')
    await check('Pack unavailable')
    console.log('Variants, filters, Back, stale price and expired cart checks passed')
    await goto('/admin')
    await p.locator('.rice-signin form').waitFor()
    assert.equal(await p.locator('header, footer').count(), 0)
    for (const width of [390, 1440]) {
      await size(width)
      const card = await p.locator('.rice-signin section').boundingBox()
      assert.ok(Math.abs(card.x + card.width / 2 - width / 2) <= 1, 'Centered admin sign-in')
    }
    await click('Show password')
    assert.equal(await p.locator('#password').getAttribute('type'), 'text')
    await click('Hide password')
    assert.equal(await p.locator('#password').getAttribute('type'), 'password')
    await fill('email', 'owner@example.test')
    await fill('password', password)
    await click('Sign in')
    await p.waitForURL('**/admin/dashboard')
    const rail = p.locator('.rail')
    await click('Website', rail)
    await click('Enquiry inbox', rail)
    await check('Test question')
    await snap('inbox-1440')
    await click('Storefront orders', rail)
    await check('PKR 4,150')
    await click('Contact & policies', rail)
    await fill('email', 'shop@example.test')
    p.once('dialog', (d) => d.accept())
    const saved = p.waitForResponse(
      (r) => r.url().endsWith('/admin/office') && r.request().postData() === 'null'
    )
    await click('Publish details')
    await saved
    await click('Pack guidance', rail)
    await p.locator('input[list=skus]').fill('DEMO-DAY-1')
    await p.locator('select[name=dish]').selectOption('Everyday')
    await fill('description', 'Test cooking notes')
    p.once('dialog', (d) => d.accept())
    const publish = p.waitForResponse(
      (r) => r.url().endsWith('/admin/office') && r.request().postData() === 'null'
    )
    await click('Publish details')
    await publish
    await goto('/rice/DEMO-DAY-1')
    await check('Test cooking notes')
    await goto('/contact')
    await check('shop@example.test')
    console.log('Admin inbox, orders and contact publishing verified.')
    await p.goto(base + '/admin/dashboard')
    await click('Website', rail)
    await click('Product catalogue', rail)
    const catalogue = p.locator('.website.products-only')
    const add = catalogue.locator('details').first()
    await add.locator('summary').click()
    for (const [name, value] of Object.entries({
      sku: 'PIC-5',
      name: 'Photo trial',
      pack: '5 kg',
      price: '950',
      stock: '4',
    }))
      await add.locator('[name="' + name + '"]').fill(value)
    const pick = async (root, path) => {
      await root.locator('input[type=file]').setInputFiles(path)
      await root.locator('img[alt="Selected product photo"]').waitFor()
    }
    const decoded = async (img) => {
      await img.scrollIntoViewIfNeeded()
      await img.evaluate((image) => image.decode())
      assert.ok(await img.evaluate((image) => image.naturalWidth > 0 && image.naturalWidth <= 1200))
    }
    await pick(add, 'public/static/handi-450.webp')
    await size(390)
    await snap('new-pack-390')
    await size(1440)
    await click('Save pack', add)
    await p.waitForURL('**/admin/dashboard?notice=saved')
    const draft = catalogue.locator('details').filter({ hasText: 'PIC-5' })
    await draft.locator('summary').click()
    await decoded(draft.locator('.pack-photo img'))
    for (const suffix of ['', '?preview=1'])
      assert.equal((await fetch(base + '/pack-image/PIC-5' + suffix)).status, 404)
    const item = catalogue.locator('details').filter({ hasText: 'DEMO-BIR-5' })
    await item.locator('summary').click()
    const photo = item.locator('.pack-photo')
    const shopper = await page(390)
    // A filename and MIME type alone must never make an upload valid.
    const invalid = await p.request.post(base + '/admin/action', {
      headers: { Origin: base },
      multipart: {
        action: 'uploadPhoto',
        sku: 'DEMO-BIR-5',
        photo: { name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') },
      },
    })
    assert.equal(invalid.status(), 400)
    const denied = await shopper.request.post(base + '/admin/action', {
      headers: { Origin: base },
      multipart: { action: 'removePhoto', sku: 'DEMO-BIR-5' },
    })
    assert.equal(denied.status(), 403)
    let first
    for (const [operation, path] of [
      ['Upload', 'public/static/handi-450.webp'],
      ['Replace', 'public/static/pulao-450.webp'],
    ]) {
      await pick(photo, path)
      await click(operation + ' photo', photo)
      await photo.getByText(/Photo saved/).waitFor()
      await decoded(photo.locator('img'))
      const result = await fetch(base + '/pack-image/DEMO-BIR-5')
      assert.equal(result.headers.get('content-type'), 'image/webp')
      const bytes = Buffer.from(await result.arrayBuffer())
      if (first) assert.notDeepEqual(bytes, first)
      first = bytes
      for (const route of ['/', '/shop', '/rice/DEMO-BIR-5']) {
        await shopper.goto(base + route)
        await decoded(shopper.locator('.pack-card img.uploaded-pack[src^="/pack-image/DEMO-BIR-5?"]').first())
      }
    }
    await click('Add to cart', shopper.locator('.product-detail'))
    await shopper.getByRole('link', { name: 'View cart', exact: true }).click()
    await decoded(shopper.locator('.cart-line img.uploaded-pack'))
    await shopper.goto(base + '/rice/DEMO-BIR-5')
    await size(390)
    await photo.screenshot({ path: '.review/rollback/edit-photo.png' })
    p.once('dialog', (d) => d.accept())
    await click('Remove photo', photo)
    await photo.getByText('Photo removed.').waitFor()
    assert.equal((await fetch(base + '/pack-image/DEMO-BIR-5')).status, 404)
    await shopper.reload()
    await decoded(shopper.locator('.product-detail img'))
    assert.equal(await shopper.locator('.product-detail .uploaded-pack').count(), 0)
    await shopper.close()
    console.log('Draft privacy, owner preview, upload, shop, detail, replace, remove and fallback verified.')
    assert.deepEqual(errors, [])
  } catch (e) {
    console.error(
      p?.url(),
      (
        await p
          ?.locator('body')
          .innerText()
          .catch(() => '')
      )?.slice(0, 800)
    )
    throw e
  } finally {
    await browser.close()
  }
}
async function checkAfter(page, text) {
  await page.getByText(text, { exact: true }).waitFor()
}
