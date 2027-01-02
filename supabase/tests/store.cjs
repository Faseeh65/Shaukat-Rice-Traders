const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { PGlite, initialize, uid } = require('./fresh.cjs')
const { randomUUID } = require('node:crypto')
const packs = [
  [
    'DEMO-BIR-5',
    '1121 Basmati',
    '5 kg',
    2000,
    'Biryani',
    'For distinct, long grains between layers of masala.',
  ],
  ['DEMO-PUL-2', 'Super Basmati', '2 kg', 800, 'Pulao', 'A fragrant choice for rice simmered in yakhni.'],
  [
    'DEMO-DAY-1',
    'Everyday Long Grain',
    '1 kg',
    300,
    'Everyday',
    'A light, fluffy base for dal and daily curries.',
  ],
  ['DEMO-BWL-1', 'Brown Rice', '1 kg', 450, 'Rice bowls', 'A firmer bite for bowls with crunchy vegetables.'],
]
const guest = {
  name: 'Test Guest',
  phone: '00000000000',
  area: 'Test City',
  address: '1 Sample Street',
  payment: 'offline',
}
function isolated() {
  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV === 'production' ||
    process.env.DATABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.RICE_VIEW_URL ||
    process.argv.length !== 3
  )
    throw Error('Requires an isolated, local shell without database or deployment configuration.')
}
async function prepare(db) {
  await initialize(db)
  await db.exec(`reset role; insert into rice.admin_user(user_id) values('${uid}');
 create schema demo_only;
 create table demo_only.owned(sku text primary key);
 create table demo_only.guests(id text primary key);
 create function demo_only.remember() returns trigger language plpgsql as $$begin
 if current_setting('demo_only.capture',true)='yes' then insert into demo_only.guests values(new.id); end if;
 return new;end$$;
 create trigger local_guests after insert on rice.guest for each row execute function demo_only.remember();`)
}
async function seed(db) {
  await db.transaction(async (tx) => {
    await tx.exec('select * from demo_only.owned')
    for (const [sku, name, pack, price, dish, description] of packs) {
      if (!(await tx.query('select 1 from demo_only.owned where sku=$1', [sku])).rows.length) {
        await tx.query('insert into rice.pool values($1,10)', ['pack/' + sku])
        await tx.query(
          'insert into rice.offer(sku,name,pack,pool,units,price,published) values($1,$2,$3,$4,1,$5,1)',
          [sku, name, pack, 'pack/' + sku, price]
        )
        await tx.query('insert into demo_only.owned values($1)', [sku])
      } else
        await tx.query('update rice.offer set name=$2,pack=$3,price=$4,published=1 where sku=$1', [
          sku,
          name,
          pack,
          price,
        ])
      await tx.query(
        "insert into rice.presentation(product,dish,description,tip) values($1,$2,$3,'') on conflict(product) do update set dish=excluded.dish,description=excluded.description",
        [sku, dish, description]
      )
    }
    await tx.exec(
      `update rice.web_settings set sandbox=true,info='{"area":"Test City","fee":"150","inbox":"open","delivery":"Test deliveries are simulated. No dispatch will take place.","returns":"For this test, use Order help and the test reference. No goods or funds will change hands."}'`
    )
  })
}
async function clean(db) {
  await db.transaction(async (tx) =>
    tx.exec(`
 delete from rice.allocation where ref in(select ref from rice.orders join rice.intent on intent=id where guest in(table demo_only.guests));
 delete from rice.orders where intent in(select id from rice.intent where guest in(table demo_only.guests));
 delete from rice.intent where guest in(table demo_only.guests);
 delete from rice.enquiry where guest in(table demo_only.guests);
 delete from rice.guest where id in(table demo_only.guests);
 delete from demo_only.guests;
 delete from storage.objects where bucket_id='rice-pack-images' and name in(select sku||'.webp' from demo_only.owned);
 delete from rice.presentation where product in(table demo_only.owned);
 delete from rice.product_pack where sku in(table demo_only.owned);
 delete from rice.movement where pool in(select 'pack/'||sku from demo_only.owned);
 delete from rice.offer where sku in(table demo_only.owned);
 delete from rice.pool where id in(select 'pack/'||sku from demo_only.owned);
 delete from demo_only.owned;
 update rice.web_settings set sandbox=false,info='{}';
 `)
  )
}
const call = async (db, c) =>
  db.transaction(async (tx) => {
    await tx.exec("set local demo_only.capture='yes'")
    return (await tx.query('select public.rice_guest($1) r', [JSON.stringify(c)])).rows[0].r
  })
async function test(db) {
  const rows = async (sql) => (await db.query(sql)).rows
  const lines = packs.map(([sku, name, pack, price]) => ({ sku, name, pack, price, qty: 1 }))
  const cart = [{ ...lines[0], qty: 2 }]
  const order = {
    guest: randomUUID(),
    attempt: randomUUID(),
    mode: 'order',
    details: guest,
    lines: cart,
    fee: 150,
    total: 4150,
    test: true,
  }
  assert.equal((await call(db, order)).error, 'closed')
  await db.exec(
    "insert into rice.pool values('unrelated',19); insert into rice.guest(id,expires) values('unrelated',1)"
  )
  await seed(db)
  await seed(db)
  const listing = await rows('select * from public.rice_catalogue()')
  assert.equal(listing.length, 4)
  assert.equal(listing.filter((p) => /basmati/i.test(p.name)).length, 2)
  assert.equal(lines[0].price / 5, 400)
  for (const [change, error] of [
    [{ test: false }, 'closed'],
    [{ total: 0 }, 'changed'],
    [{ fee: 0 }, 'changed'],
    [{ lines: [{ ...cart[0], price: 1 }] }, 'changed'],
    [{ details: { ...guest, area: 'Unknown' } }, 'invalid'],
    [{ details: { ...guest, address: '' } }, 'invalid'],
    [{ details: { ...guest, payment: 'card' } }, 'invalid'],
    [{ lines: [{ ...cart[0], qty: 11 }] }, 'stock'],
  ])
    assert.equal((await call(db, { ...order, ...change })).error, error)
  const first = await Promise.all([call(db, order), call(db, order)])
  assert.deepEqual(first[0], first[1])
  assert.equal(first[0].total, 4150)
  assert.deepEqual(first[0].lines, [{ ...cart[0], grams: 5000 }])
  assert.deepEqual(await call(db, { ...order, mode: 'lookup' }), first[0])
  assert.equal((await call(db, { ...order, mode: 'lookup', guest: randomUUID() })).error, 'missing')
  assert.equal(
    (await rows("select (on_hand-reserved)::int n from rice.balance where id='pack/DEMO-BIR-5'"))[0].n,
    8
  )
  assert.equal((await rows('select ref from rice.orders')).length, 1)
  console.log('2 packs · 10000 g · PKR 4000 + 150 = 4150 · 8 left · one saved reference')
  await clean(db)
  assert.equal((await rows('select * from rice.pool'))[0].id, 'unrelated')
  await seed(db)
  const all = await call(db, { ...order, lines, total: 3700 })
  assert.deepEqual(
    all.lines,
    lines.map((l) => ({ ...l, grams: parseInt(l.pack) * 1000 })).sort((a, b) => a.sku.localeCompare(b.sku))
  )
  assert.deepEqual([all.grams, all.subtotal, all.total], [9000, 3550, 3700])
  console.log('4 packs · 9000 g · PKR 3550 + 150 = 3700 · lines verified')
  const buy = (qty) =>
    call(db, {
      ...order,
      attempt: randomUUID(),
      guest: randomUUID(),
      lines: [{ ...cart[0], qty }],
      total: qty * 2000 + 150,
    })
  await buy(8)
  assert.deepEqual((await Promise.all([buy(1), buy(1)])).map((r) => r.error || 'ok').sort(), ['ok', 'stock'])
  await clean(db)
  assert.deepEqual(await rows('select id from rice.guest'), [{ id: 'unrelated' }])
  assert.equal((await rows('select * from rice.offer')).length, 0)
  console.log(
    'Seed, isolation, cleanup, closed mode, invalid address/payment, stale price, shortage and final pack checks passed'
  )
}
async function main() {
  isolated()
  const action = process.argv[2]
  if (!['run', 'test', 'seed', 'clean', 'browser', 'lab', 'stop', 'check'].includes(action))
    throw Error('Unknown action')
  const temp = ['test', 'browser', 'lab'].includes(action)
  const folder = path.resolve('.review/shop-v3')
  if (
    !temp &&
    [path.resolve('.review'), folder].some((d) => fs.existsSync(d) && fs.lstatSync(d).isSymbolicLink())
  )
    throw Error('Unsafe directory')
  if (action === 'stop') {
    const file = path.resolve('.review/shop.stop')
    if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw Error('Invalid preview signal file')
    fs.appendFileSync(file, '\n')
    console.log('Sent a stop request to the local preview.')
    return
  }
  const previewPort = 5392
  if (!temp) {
    // Do not rebuild or open a second file-backed database over a running preview.
    const probe = require('node:net').createServer()
    await new Promise((resolve, reject) => {
      probe.on('error', () =>
        reject(
          Error(
            'Preview port is busy. Stop this review with npm run shop:stop before seeding, rebuilding or cleaning.'
          )
        )
      )
      probe.listen(previewPort, '127.0.0.1', () => probe.close(resolve))
    })
    if (action === 'check') return
  }
  const fresh = temp || !fs.existsSync(folder)
  if (!fresh && !fs.existsSync(path.join(folder, 'PG_VERSION')))
    throw Error('Unidentified local data directory')
  if (fresh && !temp && action !== 'seed') throw Error('Run npm run shop:seed first')
  const db = new PGlite(temp ? undefined : folder)
  try {
    if (fresh) await prepare(db)
    await db.exec('select * from demo_only.owned')
    if (!fresh) await require('./photos.cjs').upgrade(db)
    if (action === 'test') return await test(db)
    if (action === 'clean') {
      await clean(db)
      console.log('Local fixtures cleared')
      return
    }
    if (action !== 'run') await seed(db)
    else if (!(await db.query('select sandbox from rice.web_settings')).rows[0]?.sandbox)
      throw Error('Run npm run shop:seed first')
    if (action === 'seed') {
      console.log('Four local packs ready')
      return
    }
    await require('./local-shop.cjs')(db, action, guest, previewPort)
  } finally {
    await db.close()
  }
}
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e.message, e.stack?.slice(0, 900))
    process.exit(1)
  }
)
