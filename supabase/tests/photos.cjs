// Local Storage transport. The migrated SQL policies still decide access.
const fs = require('node:fs')
const path = require('node:path')
const schema = `
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),bucket_id text references storage.buckets,
   name text,updated_at timestamptz default now(),payload bytea,primary key(bucket_id,name));
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated,anon;
 grant select,insert,delete,update on storage.objects to authenticated,anon;`
async function upgrade(db) {
  if (!(await db.query("select to_regclass('storage.objects') ready")).rows[0].ready) {
    await db.exec(schema)
    const dir = path.join(__dirname, '../migrations')
    const migration = fs.readdirSync(dir).find((f) => f.endsWith('_rice_pack_images.sql'))
    await db.exec(fs.readFileSync(path.join(dir, migration), 'utf8'))
  }
}
async function storage(db, req, auth) {
  const url = new URL(req.url).pathname
  const owner = req.headers.get('authorization') === 'Bearer ' + auth
  const key = url.split('/').pop()
  const bucket = 'rice-pack-images'
  try {
    return await db.transaction(async (tx) => {
      await tx.exec(owner ? 'set local role authenticated' : 'set local role anon')
      if (url === '/rest/v1/rpc/rice_pack_images')
        return Response.json((await tx.query('select * from public.rice_pack_images()')).rows)
      if (req.method === 'GET' && url === '/storage/v1/object/authenticated/' + bucket + '/' + key) {
        const row = (
          await tx.query('select payload from storage.objects where bucket_id=$1 and name=$2', [bucket, key])
        ).rows[0]
        return row
          ? new Response(row.payload, { headers: { 'Content-Type': 'image/webp' } })
          : new Response(null, { status: 404 })
      }
      if (
        req.method === 'POST' &&
        url === '/storage/v1/object/' + bucket + '/' + key &&
        req.headers.get('x-upsert') === 'true' &&
        req.headers.get('content-type') === 'image/webp'
      ) {
        await tx.query(
          'insert into storage.objects(bucket_id,name,payload) values($1,$2,$3) on conflict(bucket_id,name) do update set payload=excluded.payload,updated_at=now()',
          [bucket, key, new Uint8Array(await req.arrayBuffer())]
        )
        return Response.json({ Key: key })
      }
      if (req.method === 'DELETE' && url === '/storage/v1/object/' + bucket) {
        const { prefixes } = await req.json()
        return Response.json(
          (
            await tx.query('delete from storage.objects where bucket_id=$1 and name=$2 returning name', [
              bucket,
              prefixes[0],
            ])
          ).rows
        )
      }
      throw Error('Unexpected storage call')
    })
  } catch {
    return new Response(null, { status: 403 })
  }
}
module.exports = { schema, upgrade, storage }
