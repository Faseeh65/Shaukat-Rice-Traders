import { test } from 'node:test'
import assert from 'node:assert/strict'
import { candidate, escape } from './catalog.mts'

const rice = {
  name: 'Rice & <grain>',
  sku: 's',
  pack: '5 kg',
  asset: 'photo',
  price: 1250,
  product: 'rice',
  dish: null,
  available: 1,
}
const other = { ...rice, pack: '10 kg', price: 2500, sku: 't', available: 0 }
test('SEO-05 escapes special characters in offline XML', () => {
  assert.equal(escape('Rice & <grain>'), 'Rice &amp; &lt;grain&gt;')
})
test('SEO-04/06 two direct pack links, one parent in the isolated sitemap', () => {
  const { graphs, sitemap } = candidate('https://rice.test', [[rice, other]])
  assert.equal(sitemap.match(/<loc>/g)?.length, 3)
  assert.ok(!sitemap.includes('?option'))
  for (const p of graphs[0].schema.hasVariant) {
    assert.equal(new URL(p.url).searchParams.get('option'), p.sku)
    assert.equal(p.offers.priceCurrency, 'PKR')
    assert.equal(p.offers.price, p.sku === 's' ? 1250 : 2500)
  }
  assert.ok(graphs[0].schema.hasVariant[1].offers.availability.endsWith('OutOfStock'))
  assert.equal(candidate('https://rice.test', [[{ ...rice, asset: null }]]).graphs.length, 0)
  assert.throws(() => candidate('https://rice.example', [[rice]]))
})
test('SEO-03/07 candidate pagination and fresh price projection', () => {
  const products = Array.from({ length: 7 }, (_, i) => [{ ...rice, product: 'p' + i, sku: 's' + i }])
  assert.match(candidate('https://rice.test', products).sitemap, /shop\?page=2/)
  products.pop()
  products[0][0].price = 900
  const next = candidate('https://rice.test', products)
  assert.equal(next.graphs[0].schema.hasVariant[0].offers.price, 900)
  assert.ok(!next.sitemap.includes('page=2'))
})
