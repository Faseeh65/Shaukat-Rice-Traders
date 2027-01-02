import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planSupply, filterPacks, filterQuery, matches, groupPacks, delivery, rate } from './shop.ts'
const pack = {
  sku: 'A',
  name: 'Long Basmati',
  dish: 'Biryani',
  price: 2000,
  pack: '5 kg',
  available: true,
  description: null,
}
const other = { ...pack, sku: 'B', pack: '2 kg', price: 700, dish: 'Pulao', available: false }
const filters = { q: 'basmati', dish: '', weight: '', variety: '', stock: '', sort: 'low' }
test('weight planning uses whole packs and grams, preserving exact PKR', () => {
  assert.deepEqual(planSupply('63', pack), { qty: 13, total: 65, extra: 2, cost: 26000 })
  assert.deepEqual(planSupply('0.3', { ...pack, pack: '0.1 kg' }), { qty: 3, total: 0.3, extra: 0, cost: 6000 })
  for (const text of ['0', '-1', '1e3', 'NaN', '0.0001', '1000000'])
    assert.equal(planSupply(text, pack), undefined)
  assert.equal(rate(pack), 400)
})
test('filters intersect and aliases, weights, order and variants survive', () => {
  assert.ok(matches(pack, '5kg', ''))
  assert.ok(matches(other, 'pilaf', ''))
  assert.ok(matches({ ...pack, dish: 'Everyday' }, '  everyday  meals  ', 'Everyday'))
  assert.deepEqual(filterPacks([pack, other], filters), [other, pack])
  for (const f of [{ dish: 'Biryani' }, { weight: '5 kg' }, { stock: 'available' }])
    assert.deepEqual(filterPacks([pack, other], { ...filters, ...f }), [pack])
  assert.equal(filterQuery({ dish: 'Rice bowls', sort: 'high' }), '?dish=Rice+bowls&sort=high')
  assert.equal(groupPacks([pack, other].map((p) => ({ ...p, group: 'shared' }))).length, 1)
})
test('unquoted delivery stays unknown even when a free area exists', () => {
  const info = { area: 'Test City', fee: '0', limitKg: '5' }
  assert.equal(delivery(info, ' test city ', 5000), 0)
  assert.equal(delivery(info, 'Test City', 5001), null)
  assert.equal(delivery(info, 'Other', 1), null)
  assert.equal(delivery({ area: 'Town' }, 'Town', 1), null)
})
