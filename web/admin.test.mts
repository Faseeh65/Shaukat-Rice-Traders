import assert from 'node:assert/strict'
import test from 'node:test'

// Isolated process-local configuration. The stub owns every request in these tests.
process.env.SUPABASE_URL = 'https://zxneqfnbwnoidciiybqw.supabase.co'
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
const admin = await import('./supabase/admin.ts')

test('draft packs may have null pricing, size and stock', async t => {
  const draft = { sku:'D', name:'Draft', pack:null, price:null, stock:null, reserved:null,
    published:false, editable:null, revision:0 }
  const data = { packs:[draft], orders:[], total:0 }
  t.mock.method(globalThis, 'fetch', async () => Response.json(data))
  assert.deepEqual(await admin.dashboard('session'), data)
})

test('rejects malformed dashboard data and forbidden sessions', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({packs:[{}],orders:[],total:0}))
  await assert.rejects(admin.dashboard('session'), {status:503})
  request.mock.mockImplementation(async () => new Response(null, {status:403}))
  await assert.rejects(admin.dashboard('session'), {status:403})
})

test('auth requests and pack writes use the intended session, endpoint and body', async t => {
  const user = {id:'test-owner',email:'owner@example.test'}
  const auth = {access_token:'new-session',user}
  const calls: {url:string, init:RequestInit}[] = []
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit) => {
    calls.push({url,init})
    return Response.json(url.includes('/token?') ? auth : user)
  })
  await admin.signIn(user.email, ' test password ')
  assert.deepEqual(await admin.currentUser('original'), user)
  await admin.changePassword(auth.access_token,' test password ','different password')
  await admin.signOut(auth.access_token)
  const change = {sku:'D',name:'Draft',price:'2',stock:'10',previous:'0',pack:'1 kg',revision:'-1',published:0}
  await admin.savePack('original',change)
  assert.deepEqual(calls.map(c=>[c.init.method, new URL(c.url).pathname, new Headers(c.init.headers).get('Authorization')]),[
    ['POST','/auth/v1/token',null],
    ['GET','/auth/v1/user','Bearer original'],
    ['PUT','/auth/v1/user','Bearer new-session'],
    ['POST','/auth/v1/logout','Bearer new-session'],
    ['POST','/rest/v1/rpc/rice_dashboard','Bearer original'],
  ])
  assert.equal(calls.every(c=>c.init.redirect==='error' && c.init.cache==='no-store'),true)
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {email:user.email,password:' test password '})
  assert.deepEqual(JSON.parse(String(calls[4].init.body)), {change})
  assert.equal(new URL(calls[3].url).searchParams.get('scope'),'local')
})
