// Loopback-only transport. The same Next production build calls the real migrated SQL.
const { once } = require('node:events')
const { uid } = require('./fresh.cjs')
const { randomUUID } = require('node:crypto')
const host = '127.0.0.1'
module.exports = async function serve(db, action, guest) {
  const port = action === 'run' ? 5391 : 0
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
    if (rpc === 'rice_catalogue')
      return Response.json((await db.query('select * from public.rice_catalogue()')).rows)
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
    await once(process, 'SIGINT')
  } finally {
    server.close()
    await app.close()
    global.fetch = native
  }
}
