// Loopback-only transport. The same Next production build calls the real migrated SQL.
const { once } = require('node:events')
const { uid } = require('./fresh.cjs')
const { randomUUID } = require('node:crypto')
const host = '127.0.0.1'
module.exports = async function serve(db, action, guest, previewPort) {
  const port = action === 'run' ? previewPort : 0
  const project = 'https://zxneqfnbwnoidciiybqw.supabase.co'
  const auth = randomUUID(),
    serverKey = randomUUID()
  const password = action === 'run' ? process.env.TEST_OWNER_PASSWORD : randomUUID()
  const server = require('node:http').createServer().listen(port, host)
  await once(server, 'listening')
  const address = server.address().port
  const base = 'http://' + host + ':' + address
  Object.assign(process.env, {
    NODE_ENV: 'production',
    SUPABASE_URL: project,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    RICE_LOCAL_STORE: base,
    RICE_INBOX_KEY: serverKey,
    RICE_VIEW_URL: '',
    VERCEL: '',
    VERCEL_ENV: 'development',
    ALLOW_INDEXING: 'false',
    SITE_ORIGIN: '',
  })
  const native = global.fetch
  global.fetch = async (input, init) => {
    const req = new Request(input, init),
      url = new URL(req.url)
    if (url.origin === base) return native(input, init)
    if (url.origin !== project) throw Error('External request blocked')
    const rpc = url.pathname.split('/').pop()
    if (rpc === 'rice_guest' && req.headers.get('apikey') === serverKey) {
      const body = await req.json()
      return Response.json(
        await db.transaction(async (tx) => {
          await tx.exec("set local demo_only.capture='yes'")
          return (await tx.query('select public.rice_guest($1) data', [JSON.stringify(body.command)])).rows[0]
            .data
        })
      )
    }
    if (req.headers.get('apikey') !== 'sb_publishable_test') throw Error('Unexpected key')
    if (rpc==='rice_pack_images'||url.pathname.startsWith('/storage/v1/object/'))return require('./photos.cjs').storage(db,req,auth)
    if (rpc === 'rice_catalogue')
      // The isolated adapter can quote a local stock ceiling without exposing live stock counts.
      return Response.json(
        (
          await db.query(`select c.*,floor((b.on_hand-b.reserved)/o.units)::integer as capacity
        from public.rice_catalogue() c join rice.offer o using(sku) join rice.balance b on b.id=o.pool order by c.name,c.sku`)
        ).rows
      )
    if (['rice_shop_copy', 'rice_site'].includes(rpc))
      return Response.json((await db.query('select public.' + rpc + '() data')).rows[0].data)
    if (rpc === 'token') {
      const body = await req.json()
      if (
        password &&
        password.length >= 12 &&
        body.email === 'owner@example.test' &&
        body.password === password
      ) {
        await db.query('update auth.sessions set created_at=now() where user_id=$1', [uid])
        return Response.json({ user: { id: uid }, access_token: auth })
      }
    }
    if (req.headers.get('authorization') !== 'Bearer ' + auth) return new Response(null, { status: 403 })
    if (rpc === 'logout') return new Response(null, { status: 204 })
    if (rpc === 'user') return Response.json({ id: uid, email: 'owner@example.test' })
    if (['rice_dashboard', 'rice_office'].includes(rpc)) {
      const { command, change } = await req.json()
      try {
        return Response.json(
          (await db.query('select public.' + rpc + '($1) data', [command || change || null])).rows[0].data
        )
      } catch (e) {
        console.error(e.message)
        return new Response(null, { status: 400 })
      }
    }
    throw Error('Unsupported endpoint')
  }
  const app = require('next')({ dev: false, hostname: host, port: address })
  await app.prepare()
  const handler = app.getRequestHandler()
  server.on('request', (req, res) => {
    if (req.headers.host !== host + ':' + address) {
      res.writeHead(403)
      res.end()
      return
    }
    return handler(req, res)
  })
  try {
    if (action === 'lab') return await require('./mobile-lab.cjs')(base)
    if (action === 'browser') return await require('./buyers.cjs')(base, db, guest, password)
    console.log('Isolated test store at ' + base + ' · synthetic data only')
    // A background review has no console for Ctrl+C. Only the local workspace can signal it.
    const fs = require('node:fs')
    await new Promise((resolve) => {
      const done = () => {
        process.off('SIGINT', done)
        fs.unwatchFile('.review/shop.stop', onSignal)
        resolve()
      }
      function onSignal(current, previous) {
        if (current.size > previous.size) done()
      }
      fs.watchFile('.review/shop.stop', { interval: 500 }, onSignal)
      process.once('SIGINT', done)
    })
  } finally {
    const stopped = once(server, 'close')
    server.close()
    await stopped
    await app.close()
    global.fetch = native
  }
}
