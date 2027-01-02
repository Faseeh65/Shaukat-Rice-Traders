import { hostedKey, hostedUrl } from './project.ts'

export async function readShopCopy(
  base = hostedUrl,
  key = hostedKey,
  request = fetch
): Promise<Record<string, string> | null> {
  if (
    !base ||
    !key ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(base) ||
    !key.startsWith('sb_publishable_')
  )
    return null
  try {
    const response = await request(new URL('/rest/v1/rpc/rice_shop_copy', base), {
      headers: { apikey: key },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    })
    if (!response.ok) return null
    const copy = await response.json()
    const fields = ['headline', 'accent', 'intro', 'about', 'policies']
    return Object.fromEntries(
      fields.filter((f) => typeof copy?.[f] === 'string' && copy[f].trim()).map((f) => [f, copy[f]])
    )
  } catch {
    return null
  }
}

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
  return (
    typeof p.sku === 'string' &&
    typeof p.name === 'string' &&
    typeof p.pack === 'string' &&
    typeof p.price === 'number' &&
    Number.isSafeInteger(p.price) &&
    p.price > 0 &&
    typeof p.available === 'boolean' &&
    (p.dish === null || typeof p.dish === 'string') &&
    (p.description === null || typeof p.description === 'string')
  )
}

// Server-side only. Unconfigured previews and outages keep the existing dish guide.
export async function catalogueResult(
  base = hostedUrl,
  key = hostedKey,
  request = fetch
): Promise<CataloguePack[] | null | undefined> {
  if (!base || !key) return undefined
  try {
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(base) || !key.startsWith('sb_publishable_'))
      throw Error('Invalid catalogue configuration')
    const response = await request(new URL('/rest/v1/rpc/rice_catalogue', base), {
      headers: { apikey: key },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) throw Error('Catalogue unavailable')
    const rows: unknown = await response.json()
    if (!Array.isArray(rows) || !rows.every(isPack)) throw Error('Invalid catalogue data')
    return rows
  } catch {
    console.warn('Supabase catalogue unavailable. Showing the dish guide only.')
    return null
  }
}
export async function readCatalogue(...args: Parameters<typeof catalogueResult>) {
  return (await catalogueResult(...args)) ?? []
}
