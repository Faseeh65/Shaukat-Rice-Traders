import test from 'node:test'
import assert from 'node:assert/strict'
import { readCatalogue } from './supabase/catalogue.ts'

const url = 'https://example.supabase.co'
const key = 'sb_publishable_test'

test('reads only the catalogue RPC with the publishable key', async () => {
  const pack = {sku:'ABC',name:'Rice',pack:'5 kg',price:2000,available:true,dish:null,description:null}
  const rows = await readCatalogue(url, key, async (input, init) => {
    assert.equal(String(input), url + '/rest/v1/rpc/rice_catalogue')
    assert.deepEqual(init?.headers, {apikey:key})
    return Response.json([pack])
  })
  assert.deepEqual(rows, [pack])
})

test('keeps the guide available on missing configuration, invalid records or outages', async () => {
  assert.deepEqual(await readCatalogue(url, ''), [])
  assert.deepEqual(await readCatalogue(url, key, async () => Response.json([{price:-1}])), [])
  assert.deepEqual(await readCatalogue(url, key, async () => new Response(null,{status:503})), [])
})
