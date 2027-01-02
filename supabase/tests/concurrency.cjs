// Optional two-session test. Windows only. Never accepts a connection string.
const { strict: assert } = require('node:assert')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const { once } = require('node:events')
const { Client } = require('../../.review/concurrency/node_modules/pg')
const { initialize, uid } = require('./fresh.cjs')

const root = fs.realpathSync(path.join(__dirname, '../../.review'))
const bin = path.join(root, 'concurrency/node_modules/@embedded-postgres/windows-x64/native/bin')
const host = '127.0.0.1'

async function run() {
  const socket = net.createServer()
  socket.listen(0, host)
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  const password = randomUUID()
  const client = () =>
    new Client({
      host,
      port,
      user: 'tester',
      password,
      database: 'postgres',
      ssl: false,
      connectionTimeoutMillis: 5000,
      statement_timeout: 12000,
    })
  const a = client(),
    b = client()
  const dir = fs.mkdtempSync(path.join(root, 'test-pg-'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)))
  const exec = (program, args) =>
    execFileSync(path.join(bin, program + '.exe'), args, {
      cwd: dir,
      env,
      encoding: 'utf8',
      windowsHide: true,
      // A server started by pg_ctl on Windows can retain inherited pipes.
      stdio: program === 'pg_ctl' ? 'ignore' : 'pipe',
      timeout: 45000,
    })
  const data = path.join(dir, 'data')
  const ctl = (...args) => exec('pg_ctl', ['-D', data, '-w', ...args])
  let started = false
  try {
    const temporary = path.join(dir, 'initial')
    fs.writeFileSync(temporary, password + '\n', { mode: 0o600, flag: 'wx' })
    exec('initdb', [
      '-D',
      data,
      '--no-locale',
      '-E',
      'UTF8',
      '-U',
      'tester',
      '--auth=scram-sha-256',
      '--pwfile=' + temporary,
    ])
    fs.unlinkSync(temporary)
    ctl(
      '-l',
      path.join(dir, 'postgres.log'),
      '-o',
      '-h ' + host + ' -p ' + port + ' -c shared_buffers=16MB -c max_connections=10',
      'start'
    )
    started = true
    await a.connect()
    await b.connect()
    assert.notEqual(a.processID, b.processID)
    await initialize({ exec: (sql) => a.query(sql) })
    await a.query(
      `reset role;insert into rice.admin_user(user_id) values('${uid}');update rice.erp_config set posting=true;set role authenticated`
    )
    await b.query('set role authenticated')
    const rpc = async (db, c) => (await db.query('select public.rice_office($1) result', [c])).rows[0].result
    const post = (kind, fields) => rpc(a, { kind, request: randomUUID(), ...fields })
    const { ref: party } = await post('Supplier', { name: 'Mill' })
    await post('Item', {
      sku: 'B',
      name: 'Basmati',
      bag: '25000',
      minimum: '0',
      retail: '600000',
      wholesale: '600000',
    })
    const line = (rate) => [{ sku: 'B', unit: 'bag', qty: '1', rate }]
    await post('Purchase', { party, lines: line('500000') })
    const sale = {
      kind: 'Sale',
      lines: line('600000'),
      request: randomUUID(),
      payments: [{ method: 'Cash', amount: '600000' }],
    }
    await a.query('begin')
    const invoice = await rpc(a, sale)
    const competing = assert.rejects(rpc(b, { ...sale, request: randomUUID() }), /Insufficient stock/)
    // Demand proof the second backend actually waited for the first writer.
    async function waiting() {
      let blocked = false
      for (let n = 0; n < 50 && !blocked; n++) {
        blocked = (
          await a.query('select $1::int=any(pg_blocking_pids($2::int)) blocked', [a.processID, b.processID])
        ).rows[0].blocked
        if (!blocked) await new Promise((r) => setTimeout(r, 20))
      }
      return blocked
    }
    const blocked = await waiting()
    await a.query('commit')
    await competing
    assert.ok(blocked)
    assert.deepEqual(await rpc(b, sale), invoice)
    const result = await rpc(b, null)
    assert.equal(result.stock[0].grams, '0')
    assert.equal(result.docs.filter((d) => d.kind === 'Sale').length, 1)
    assert.equal(result.moves.length, 2)
    assert.equal(result.entries.filter((e) => e.credit === 'Sales').length, 1)
    console.log(
      'Two PostgreSQL sessions verified. Second writer waited, oversell rejected, replay created no duplicate.'
    )
    await a.query(`reset role;
      insert into rice.pool values ('pack/LAST',1);
      insert into rice.offer(sku,name,pack,pool,units,price,published) values ('LAST','Last pack','1 kg','pack/LAST',1,300,1);
      update rice.web_settings set sandbox=true,info='{"fee":"150","area":"Test City"}';
      set role service_role`)
    await b.query('reset role;set role service_role')
    const order = {
      mode: 'order',
      attempt: randomUUID(),
      guest: randomUUID(),
      test: true,
      details: {
        payment: 'offline',
        name: 'Guest A',
        phone: '00000000000',
        address: 'Sample Street',
        area: 'Test City',
      },
      lines: [{ sku: 'LAST', name: 'Last pack', pack: '1 kg', price: 300, qty: 1 }],
      fee: 150,
      total: 450,
    }
    const buy = async (client, body) => (await client.query('select public.rice_guest($1) r', [body])).rows[0].r
    await a.query('begin')
    const receipt = await buy(a, order)
    assert.ok(receipt.ref)
    const other = buy(b, { ...order, guest: randomUUID(), attempt: randomUUID() })
    const queued = await waiting()
    await a.query('commit')
    assert.equal((await other).error, 'stock')
    assert.ok(queued)
    assert.deepEqual(await buy(b, order), receipt)
    await a.query('reset role')
    assert.equal(
      (await a.query('select count(*)::int n from rice.orders where web_order is not null')).rows[0].n,
      1
    )
    console.log(
      'Two guest sessions competed for the final pack. One receipt, one stock rejection and a safe retry.'
    )
  } finally {
    await Promise.allSettled([a.end(), b.end()])
    if (started || fs.existsSync(path.join(data, 'postmaster.pid'))) ctl('-m', 'fast', 'stop')
    if (
      path.dirname(fs.realpathSync(dir)) === root &&
      path.basename(dir).startsWith('test-pg-') &&
      !fs.existsSync(path.join(data, 'postmaster.pid'))
    )
      fs.rmSync(dir, { recursive: true, force: true })
  }
}
run().catch((e) => {
  console.error(e.message, e.where || '')
  process.exitCode = 1
})
