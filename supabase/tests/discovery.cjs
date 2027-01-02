// Visibility changes against the built Next.js site, without Supabase access.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const host = '127.0.0.1'
const origin = 'https://rice.test'
const project = 'https://cataloguecheck.supabase.co'
Object.assign(process.env, {
  NODE_ENV: 'production',
  SUPABASE_URL: project,
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  RICE_VIEW_URL: '',
  VERCEL: '',
  VERCEL_ENV: 'development',
  SITE_ORIGIN: origin,
  ALLOW_INDEXING: 'true',
})
async function run() {
  const server = require('node:http').createServer().listen(0, host)
  await once(server, 'listening')
  const port = server.address().port,
    base = 'http://' + host + ':' + port
  const native = global.fetch
  let visible = true,
    failure = false
  global.fetch = async (input, init) => {
    const url = new URL(new Request(input, init).url)
    if (url.origin === base) return native(input, init)
    if (url.origin !== project || url.pathname !== '/rest/v1/rpc/rice_catalogue')
      throw Error('Blocked remote request')
    if (failure) return new Response(null, { status: 503 })
    return Response.json(
      visible
        ? [
            {
              sku: 'CHECK',
              name: 'Test variety',
              dish: 'Biryani',
              description: null,
              pack: '1 kg',
              price: 100,
              available: false,
            },
          ]
        : []
    )
  }
  const app = require('next')({ dev: false, hostname: host, port })
  await app.prepare()
  server.on('request', app.getRequestHandler())
  const get = async (path) => (await fetch(base + path)).text()
  const xml = await get('/sitemap.xml')
  assert.ok(xml.includes(origin + '/rice/CHECK'))
  assert.doesNotMatch(xml.slice(xml.indexOf('<urlset')), /cart|checkout|confirmation|admin|DEMO|\?|#/)
  const detail = await get('/rice/CHECK')
  assert.ok(detail.includes('rel="canonical" href="' + origin + '/rice/CHECK"'))
  const graph = JSON.parse(detail.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])['@graph']
  const product = graph.find((item) => item['@type'] === 'Product')
  const trail = graph.find((item) => item['@type'] === 'BreadcrumbList')
  assert.equal(trail.itemListElement.at(-1).item, origin + '/rice/CHECK')
  assert.equal(product.sku, 'CHECK')
  assert.deepEqual(product.offers, {
    '@type': 'Offer',
    url: origin + '/rice/CHECK',
    price: 100,
    priceCurrency: 'PKR',
    availability: 'https://schema.org/OutOfStock',
  })
  assert.match(detail, /PKR 100/)
  assert.match(detail, /OutOfStock/)
  assert.match(detail, /Sold out/)
  assert.ok((await get('/sitemap')).includes('/rice/CHECK'))
  assert.match(await get('/shop?q=test'), /noindex/)
  visible = false
  assert.ok(!(await get('/sitemap.xml')).includes('/rice/CHECK'))
  assert.equal((await fetch(base + '/rice/CHECK')).status, 404)
  assert.match(await get('/shop'), /There are no packs on sale today/)
  failure = true
  assert.match(await get('/shop'), /load the collection/)
  console.log(
    'Publish visibility, XML refresh, canonical pack page, sold out, empty, unavailable and missing product checks passed.'
  )
  server.close()
  await app.close()
}
run().then(
  () => process.exit(0),
  (e) => {
    console.error(e.message.slice(0, 300))
    process.exit(1)
  }
)
