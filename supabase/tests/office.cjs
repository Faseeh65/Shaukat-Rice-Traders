const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

module.exports = async function verifyOffice(db, uid) {
  const call = async (command = null) =>
    (await db.query('select public.rice_office($1) result', [command ? JSON.stringify(command) : null])).rows[0]
      .result
  const post = async (kind, fields) => (await call({ request: randomUUID(), kind, ...fields })).ref
  const cash = (amount) => [{ method: 'Cash', amount: String(amount) }]
  const line = (qty, rate) => [
    { sku: 'R25', site: 'Mill', batch: 'A', unit: 'bag', qty: String(qty), rate: String(rate) },
  ]
  const balance = (state, account) =>
    state.entries.reduce(
      (sum, e) => sum + (e.debit === account ? 1n : e.credit === account ? -1n : 0n) * BigInt(e.amount),
      0n
    )
  await assert.rejects(post('Expense', { amount: '1', payments: cash(1) }), /Posting disabled/)
  await db.exec('reset role; update rice.erp_config set posting=true; set role authenticated')
  const supplier = await post('Supplier', { name: 'Supplier', phone: '03000000001' })
  await post('Item', {
    sku: 'R25',
    name: 'Rice',
    retail: '600000',
    wholesale: '600000',
    bag: '25000',
    minimum: '0',
  })
  assert.deepEqual(await call({ kind: 'Access' }), { authorized: true })
  await post('ShopSettings', { revision: 0, profile: { intro: 'Public intro' } })
  await assert.rejects(post('ShopSettings', { revision: 0, profile: { intro: 'Stale' } }), /changed/)
  await assert.rejects(post('ShopSettings', { revision: 1, profile: { procedures: 'Hidden' } }))
  await post('Procedures', { revision: 0, profile: { stock: 'Private stock policy' } })
  await db.exec('reset role;set role anon')
  assert.deepEqual((await db.query('select public.rice_shop_copy() result')).rows[0].result, {
    intro: 'Public intro',
  })
  await assert.rejects(db.query('select * from rice.erp_config'), { code: '42501' })
  await db.exec('reset role;set role authenticated')
  const purchase = await post('Purchase', { party: supplier, lines: line(100, 500000) })
  let state = await call()
  assert.equal(state.stock[0].grams, '2500000')
  assert.equal(state.stock[0].value, '50000000')
  await post('Payment', { party: supplier, source: purchase, amount: '30000000', payments: cash(30000000) })
  assert.equal(balance(await call(), 'Payable'), -20000000n)
  const customer = await post('Customer', { name: 'Customer', phone: '03000000002' })
  await assert.rejects(post('Customer', { name: 'Duplicate', phone: '+923000000002' }), { code: '23505' })
  const cmd = {
    kind: 'Sale',
    party: customer,
    lines: line(10, 600000),
    payments: cash(4000000),
    request: randomUUID(),
  }
  const { ref } = await call(cmd)
  assert.equal((await call(cmd)).ref, ref)
  await assert.rejects(call({ ...cmd, lines: line(5, 600000) }), /Duplicate request/)
  state = await call()
  assert.equal(state.docs[0].total, '6000000')
  assert.equal(state.stock[0].grams, '2250000')
  assert.equal(balance(state, 'Receivable'), 2000000n)
  assert.equal(balance(state, 'Cost of goods sold'), 5000000n)
  assert.equal(-balance(state, 'Sales') - balance(state, 'Cost of goods sold'), 1000000n)
  await post('Collection', { party: customer, source: ref, amount: '2000000', payments: cash(2000000) })
  await post('Expense', { amount: '200000', payments: cash(200000), category: 'Fuel' })
  state = await call()
  assert.equal(balance(state, 'Receivable'), 0n)
  assert.equal(balance(state, 'Inventory'), 2250000n * 20n)
  assert.equal(
    -balance(state, 'Sales') - balance(state, 'Cost of goods sold') - balance(state, 'Expenses'),
    800000n
  )
  assert.equal(balance(state, 'Cash'), -24200000n)
  assert.equal(balance(state, 'Inventory') + balance(state, 'Cash') + balance(state, 'Payable'), 800000n)
  console.log(
    '100 bag scenario verified: stock 2250 kg, AP 200000, AR 0, COGS 50000, gross 10000, net 8000 PKR'
  )
  await assert.rejects(post('Sale', { party: customer, lines: line(100, 600000) }), /Insufficient stock/)
  await assert.rejects(
    post('Sale', { party: customer, lines: line(1, 600000), payments: cash(900000) }),
    /Invalid settlement/
  )
  assert.deepEqual(await call(), state)
  await assert.rejects(post('Hold', { cart: { lines: [] } }), /Invalid cart/)
  await assert.rejects(
    post('Collection', { party: customer, source: ref, amount: '1', payments: cash(1) }),
    /Allocation/
  )
  const edit = { name: 'Updated name', phone: '03000000002', party: customer, revision: 0 }
  await post('Customer', edit)
  await assert.rejects(post('Customer', edit), /Contact changed/)
  const product = {
    name: 'Updated product',
    sku: 'R25',
    bag: '25000',
    retail: '630000',
    wholesale: '600000',
    minimum: '0',
    revision: 0,
  }
  await post('Item', product)
  await assert.rejects(post('Item', product), /Product changed/)
  const catalogue = async () => (await db.query("select * from public.rice_catalogue() where sku='R25'")).rows
  assert.deepEqual(await catalogue(), [])
  await post('Listing', { sku: 'R25', revision: 1, listed: true })
  const published = await catalogue()
  assert.equal(published[0].pack, '25 kg')
  assert.equal(published[0].available, true)
  assert.equal(String(published[0].price), '6300')
  await post('Listing', { sku: 'R25', revision: 2, listed: false })
  assert.deepEqual(await catalogue(), [])
  assert.deepEqual((await call()).docs, state.docs)
  await post('Sale return', { source: ref, party: customer, lines: line(1, 0), payments: cash(300000) })
  assert.equal(balance(await call(), 'Receivable'), -300000n)
  await post('Refund', { party: customer, amount: '300000', payments: cash(300000) })
  await post('Purchase return', { party: supplier, source: purchase, lines: line(1, 0) })
  assert.equal(balance(await call(), 'Payable'), -19500000n)
  const po = await post('PO', { party: supplier, lines: line(5, 500000) })
  const receipt = await post('Receipt', { source: po, party: supplier, lines: line(3, 500000) })
  await assert.rejects(post('Receipt', { source: po, party: supplier, lines: line(3, 500000) }))
  const before = await call()
  await post('Purchase', { party: supplier, source: receipt })
  assert.deepEqual((await call()).stock, before.stock)
  await assert.rejects(post('Purchase', { party: supplier, source: receipt }))
  await post('Transfer', { lines: line(2, 0), destination: 'Shop' })
  const stock = await call()
  assert.equal(
    balance(stock, 'Inventory'),
    stock.stock.reduce((s, i) => s + BigInt(i.value), 0n)
  )
  const lead = await post('Lead', { name: 'Wholesale' })
  await post('Stage', { party: lead, stage: 'Contacted' })
  await post('Activity', { party: lead, memo: 'Call', due: '2027-01-01' })
  await post('Convert', { party: lead })
  assert.equal((await call()).parties.find((p) => p.id === lead).kind, 'Customer')
  const order = await post('Order', { party: lead, lines: line(2, 600000) })
  await post('Cancel', { party: lead, source: order })
  await assert.rejects(post('Sale', { party: lead, source: order, lines: line(2, 600000) }))
  const parallel = await Promise.allSettled(
    [1, 2].map(() => post('Sale', { party: customer, lines: line(80, 600000) }))
  )
  assert.equal(parallel.filter((x) => x.status === 'fulfilled').length, 1)
  const negotiated = await post('Customer', { name: 'Negotiated', profile: { 'price/R25': '590000' } })
  await db.exec(`reset role;update rice.admin_user set enabled=false;
    insert into rice.erp_member values('${uid}','Sales','{sales}',true);set role authenticated`)
  await assert.rejects(post('Quote', { party: negotiated, lines: line(1, 580000) }), { code: '42501' })
  await post('Quote', { party: negotiated, lines: line(1, 590000) })
  const redacted = await call()
  assert.equal(redacted.docs[0].cost, null)
  assert.equal(redacted.docs[0].snapshot.lines[0].cost, undefined)
  assert.equal(redacted.entries.length, 0)
  await db.exec(
    'reset role;delete from rice.erp_member;update rice.admin_user set enabled=true;set role authenticated'
  )
  const voucher = await post('Expense', { amount: '200', payments: cash(200), category: 'Rent' })
  await post('Reverse', { source: voucher, memo: 'Incorrect amount' })
  await assert.rejects(post('Reverse', { source: voucher, memo: 'Duplicate' }))
  assert.equal(balance(await call(), 'Expenses'), 200000n)
  await post('Close', {
    date: (await db.query("select (now() at time zone 'Asia/Karachi')::date::text d")).rows[0].d,
  })
  await assert.rejects(post('Expense', { amount: '100', payments: cash(100) }), /Period closed/)
  await db.exec(`reset role; update rice.admin_user set enabled=false; set role authenticated`)
  await assert.rejects(call(), { code: '42501' })
  await db.exec(
    `reset role; insert into rice.erp_member values('${uid}','Viewer','{}',true);set role authenticated`
  )
  await assert.rejects(post('Expense', { amount: '100', payments: cash(100) }), { code: '42501' })
  await assert.rejects(post('Procedures', { revision: 1, profile: {} }), { code: '42501' })
  await assert.rejects(post('ShopSettings', { revision: 1, profile: {} }), { code: '42501' })
  await assert.rejects(post('Listing', { sku: 'R25', revision: 3, listed: true }), { code: '42501' })
  await assert.rejects(post('WebSettings', {revision:0,profile:{}}),{code:'42501'})
  await assert.rejects(post('WebProduct', {revision:0,sku:'R25',profile:{}}),{code:'42501'})
  for(const key of ['web','purchases','inbox'])assert.equal((await call())[key],undefined)
  assert.equal((await call()).entries.length, 0)
  await db.exec('reset role;update rice.admin_user set enabled=true;set role authenticated')
}
