// In-memory PostgreSQL with just the Supabase Auth objects used by the migrations.
// No connection string, network access or production fixtures.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PGlite } = require('../../.review/pg/node_modules/@electric-sql/pglite')

const uid = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const sid = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'

async function initialize(db) {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    ${require('./photos.cjs').schema}
    CREATE SCHEMA auth;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email_confirmed_at timestamptz,
                            deleted_at timestamptz, banned_until timestamptz);
    CREATE TABLE auth.sessions(id uuid, user_id uuid, not_after timestamptz, created_at timestamptz);
    CREATE TABLE auth.mfa_factors(user_id uuid, status text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT '${uid}'::uuid$$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$
      SELECT '{"session_id":"${sid}","aal":"aal1"}'::jsonb
    $$;
  `)
  const dir = path.join(__dirname, '../migrations')
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.sql')).sort()
  for (const file of files) await db.exec(fs.readFileSync(path.join(dir, file), 'utf8'))
  await db.exec(fs.readFileSync(path.join(__dirname, 'verify.sql'), 'utf8'))
  await db.exec(`
    INSERT INTO auth.users VALUES('${uid}',now(),null,null);
    INSERT INTO auth.sessions VALUES('${sid}','${uid}',null,now());
    SET ROLE authenticated;
  `)
  return files
}

async function verify(db) {
  const files = await initialize(db)

  async function dashboard(change = null) {
    const result = await db.query('SELECT public.rice_dashboard($1) AS data',
      [change === null ? null : JSON.stringify(change)])
    return result.rows[0].data
  }
  const catalogue = async () => (await db.query('SELECT * FROM public.rice_catalogue()')).rows
  await assert.rejects(dashboard(), { code: '42501' })
  await db.exec(`RESET ROLE; INSERT INTO rice.admin_user(user_id) VALUES('${uid}'); SET ROLE authenticated`)
  assert.equal((await dashboard()).packs.length, 0)
  const draft = { sku:'TEST-1', price:150, stock:6, name:'Basmati', pack:'5 kg', revision:-1, published:0 }
  assert.equal(await dashboard(draft), true)
  assert.equal((await catalogue()).length, 0)
  const visibleImages = async () => (await db.query('select sku from public.rice_pack_images()')).rows
  const photo = "insert into storage.objects(bucket_id,name) values('rice-pack-images','TEST-1.webp')"
  await assert.rejects(db.exec(photo.replace('TEST-1','UNKNOWN')), {code:'42501'})
  await db.exec(photo)
  assert.deepEqual(await visibleImages(),[{sku:'TEST-1'}])
  await db.exec('set role anon')
  assert.deepEqual(await visibleImages(),[])
  await assert.rejects(db.exec(photo.replace('TEST-1','NEW')), {code:'42501'})
  await db.exec('set role authenticated')
  const edit = { ...draft, revision:0, previous:6, stock:4, published:1 }
  await dashboard(edit)
  assert.equal((await dashboard()).packs[0].stock, 4)
  await assert.rejects(dashboard(edit), { code:'P0002' })
  assert.equal((await catalogue()).length, 1)
  await db.exec('set role anon')
  assert.deepEqual(await visibleImages(),[{sku:'TEST-1'}])
  assert.equal((await db.query("delete from storage.objects returning name")).rows.length,0)
  await db.exec('set role authenticated')
  await db.exec('delete from storage.objects')
  assert.deepEqual(await visibleImages(),[])
  await require('./office.cjs')(db,uid)
  await db.exec('RESET ROLE; DELETE FROM auth.sessions; SET ROLE authenticated')
  await assert.rejects(dashboard(), { code:'42501' })
  await assert.rejects(db.exec(photo), { code:'42501' })
  console.log(`Verified ${files.length} migrations, permissions, accounting, catalogue, stock and revocation.`)
}

module.exports = { PGlite, initialize, uid }
if (require.main === module) {
  const db = new PGlite()
  verify(db).catch(error => {
    console.error(error.message, error.where, error.stack?.slice(0,400))
    process.exitCode = 1
  }).finally(() => db.close())
}
