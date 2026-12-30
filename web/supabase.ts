import { hostedKey, hostedUrl } from './project.ts'

export type CataloguePack = {
  sku: string
  name: string
  pack: string
  price: number
  available: boolean
  dish: string | null
  description: string | null
}

function isPack(value: unknown): value is CataloguePack {
  if (!value || typeof value !== 'object') return false
  const p = value as Record<string, unknown>
  return typeof p.sku === 'string' && typeof p.name === 'string' && typeof p.pack === 'string' &&
    typeof p.price === 'number' && Number.isSafeInteger(p.price) && p.price > 0 &&
    typeof p.available === 'boolean' && (p.dish === null || typeof p.dish === 'string') &&
    (p.description === null || typeof p.description === 'string')
}

// Server-side only. Unconfigured previews and outages keep the existing dish guide.
export async function readCatalogue(
  base = hostedUrl,
  key = hostedKey,
  request = fetch
): Promise<CataloguePack[]> {
  if (!base || !key) return []
  try {
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(base) || !key.startsWith('sb_publishable_'))
      throw Error('Invalid catalogue configuration')
    const response = await request(new URL('/rest/v1/rpc/rice_catalogue', base), {
      headers: { apikey: key }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000)
    })
    if (!response.ok) throw Error('Catalogue unavailable')
    const rows: unknown = await response.json()
    if (!Array.isArray(rows) || !rows.every(isPack)) throw Error('Invalid catalogue data')
    return rows
  } catch {
    console.warn('Supabase catalogue unavailable. Showing the dish guide only.')
    return []
  }
}
