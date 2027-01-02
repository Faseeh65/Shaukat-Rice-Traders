import { hostedKey, hostedUrl, projectUrl } from './project'
const bucket = 'rice-pack-images'
export const skuPattern = /^[A-Za-z0-9_-]{1,48}$/

async function call(path: string, token?: string, init: RequestInit = {}) {
  if (!hostedKey?.startsWith('sb_publishable_') || hostedUrl?.replace(/\/$/, '') !== projectUrl)
    throw Error('Photo storage unavailable')
  const response = await fetch(projectUrl + path, {
    ...init,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { apikey: hostedKey, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...init.headers },
  })
  if (!response.ok) throw Error('Photo request failed')
  return response
}

export async function imageVersions(token?: string): Promise<Record<string, string>> {
  try {
    const data: unknown = await (await call('/rest/v1/rpc/rice_pack_images', token)).json()
    if (!Array.isArray(data)) return {}
    return Object.fromEntries(
      data
        .filter(
          (row) =>
            typeof row?.sku === 'string' &&
            skuPattern.test(row.sku) &&
            typeof row.revision === 'string' &&
            /^[a-z0-9-]{1,100}$/i.test(row.revision)
        )
        .map((row) => [row.sku, row.revision])
    )
  } catch {
    return {}
  }
}

export async function readImage(sku: string, token?: string, revision?: string | null) {
  if (!skuPattern.test(sku)) throw Error('Invalid SKU')
  const query = revision && /^[a-z0-9-]{1,100}$/i.test(revision) ? '?cacheNonce=' + revision : ''
  return call('/storage/v1/object/authenticated/' + bucket + '/' + sku + '.webp' + query, token)
}
export async function writeImage(sku: string, token: string, content: Uint8Array<ArrayBuffer> | null) {
  if (!skuPattern.test(sku)) throw Error('Invalid SKU')
  const target = '/storage/v1/object/' + bucket
  if (content) {
    await call(target + '/' + sku + '.webp', token, {
      method: 'POST',
      body: content,
      headers: { 'Content-Type': 'image/webp', 'x-upsert': 'true', 'cache-control': 'max-age=0' },
    })
  } else {
    await call(target, token, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [sku + '.webp'] }),
    })
  }
}
