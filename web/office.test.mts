import test from 'node:test'
import assert from 'node:assert/strict'
import { amount, day, decimal, fixed, journal, lineValues, outstanding, type Document } from './office/books.ts'

const rice = {
  listed: false,
  revision: 0,
  sku: 'R25',
  name: 'Rice',
  barcode: null,
  bag: 25000,
  retail: '600000',
  wholesale: '500000',
  minimum: 0,
  profile: {},
}
const weigh = (qty: string, unit: string, rate = '20.01') =>
  lineValues(
    {
      sku: 'R25',
      qty,
      unit,
      rate,
      discount: '0',
      site: 'Main',
      batch: 'A',
    },
    rice,
    { maund: '40000' }
  )

test('whole bags and loose rice translate into exact grams', () => {
  assert.equal(weigh('2', 'sack').grams, 50000n)
  assert.equal(weigh('0.001', 'ton').grams, 1000n)
  assert.equal(weigh('0.5', 'maund').grams, 20000n)
  assert.deepEqual(weigh('0.5', 'kg'), { grams: 500n, total: 1001n })
  for (const [n, u] of [
    ['0.01', 'bag'],
    ['0.1', 'g'],
    ['1', 'lb'],
    ['0', 'ton'],
  ])
    assert.throws(() => weigh(n, u))
})

test('PKR parsing, formatting and Karachi day boundaries', () => {
  assert.equal(decimal(fixed('9999999999999.99')), '9999999999999.99')
  assert.equal(amount(-123405n), '-1,234.05')
  for (const x of ['-1', '1.0001', '1e3', 'NaN']) assert.throws(() => fixed(x))
  assert.equal(day('2026-12-31T19:00:00Z'), '2027-01-01')
})

test('collections and reversals do not create sales', () => {
  const entries = [
    ['Receivable', 'Sales', '6000000'],
    ['Cost of goods sold', 'Inventory', '5000000'],
    ['Cash', 'Receivable', '4000000'],
    ['Bank', 'Receivable', '2000000'],
    ['Expenses', 'Cash', '200000'],
  ].map(([debit, credit, amount], id) => ({ debit, credit, amount, id, ref: String(id) }))
  const j = journal(entries)
  assert.equal(j.bal('Receivable'), 0n)
  assert.equal(j.gross, 1000000n)
  assert.equal(j.net, 800000n)
  assert.equal(
    [...j.balances.values()].reduce((a, b) => a + b),
    0n
  )
  const invoice = { ref: '1', kind: 'Sale', paid: '4000000', total: '6000000' } as Document
  const payment = { ref: '2', source: '1', kind: 'Collection', total: '2000000' } as Document
  const reversal = { ref: '3', source: '2', kind: 'Reverse' } as Document
  assert.equal(outstanding(invoice, [invoice, payment]), 0n)
  assert.equal(outstanding(invoice, [invoice, payment, reversal]), 2000000n)
})
