import type { CataloguePack } from './supabase/catalogue'
export type Pack = CataloguePack & { group?: string; capacity?: number; imageRevision?: string }
export type Info = Record<string, string>
export type Site = {
  status: 'ready' | 'missing' | 'unavailable'
  info: Info
  products: Record<string, Info>
  sandbox: boolean
  inbox: boolean
}
export type Item = { sku: string; qty: number }
export type Line = Item & Pick<Pack, 'name' | 'price' | 'pack'>
export type Receipt = {
  ref: string
  lines: Line[]
  grams: number
  subtotal: number
  fee: number
  total: number
  details: Info
  status: string
}
export const blankSite: Site = { status: 'missing', info: {}, products: {}, sandbox: false, inbox: false }
export const label = (dish: string) => (dish === 'Everyday' ? 'Everyday meals' : dish)
export const money = (n: number) => 'PKR ' + n.toLocaleString('en-US', { maximumFractionDigits: 2 })
export const grams = (pack: string) =>
  /^\d{1,5}(\.\d{1,3})? kg$/.test(pack) ? Math.round(parseFloat(pack) * 1000) : 0
export function delivery(info: Info, area: string, weight: number) {
  if (
    !info.area ||
    info.fee == null ||
    info.fee === '' ||
    !area.trim() ||
    area.trim().toLowerCase() !== info.area.toLowerCase() ||
    (info.limitKg && weight > Number(info.limitKg) * 1000)
  )
    return null
  return Number(info.fee)
}
export function matches(p: Pack, q: string, dish: string) {
  const aliases: Info = {
    Biryani: 'biryani biriani',
    Pulao: 'pilaf pilau pulao',
    Everyday: 'everyday meals daily',
    'Rice bowls': 'rice bowl bowls',
  }
  return (
    (!dish || dish === p.dish) &&
    [p.name, p.sku, p.pack, p.pack.replace(/\s+/g, ''), p.description, p.dish, aliases[p.dish || '']]
      .join(' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .includes(q.toLowerCase().trim().replace(/\s+/g, ' '))
  )
}
export const productUrl = (sku: string) => '/rice/' + encodeURIComponent(sku)
export const groupKey = (p: Pack) => (p.group ? 'group:' + p.group : 'sku:' + p.sku)
export function groupPacks(packs: Pack[]) {
  const groups = new Map<string, Pack[]>()
  for (const p of packs) {
    const key = groupKey(p)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(p)
  }
  return Array.from(groups.values())
}
export const channels = (info: Info) =>
  [
    [info.phone, 'tel:' + info.phone],
    [info.email, 'mailto:' + info.email],
    [info.whatsapp ? 'WhatsApp' : '', 'https://wa.me/' + info.whatsapp],
  ].filter(([name]) => !!name)
export function rate(p: Pack) {
  const g = grams(p.pack)
  return g ? (1000 * p.price) / g : Infinity
}
export const canBuy = (p: Pack, site: Site) => site.sandbox && p.available && grams(p.pack) > 0
export function planSupply(kg: string, pack: Pack) {
  const requested = Number(kg) * 1000
  const weight = grams(pack.pack)
  if (!weight || !/^\d{1,6}(\.\d{1,3})?$/.test(kg) || requested <= 0) return
  const qty = Math.ceil(Math.round(requested) / weight)
  const total = qty * weight
  if (!Number.isSafeInteger(qty * pack.price)) return
  return { qty, total: total / 1000, extra: (total - Math.round(requested)) / 1000, cost: qty * pack.price }
}
export const filterKeys = ['q', 'dish', 'weight', 'variety', 'stock', 'sort'] as const
export type Filters = Record<(typeof filterKeys)[number], string>
export function filterQuery(filters: Partial<Filters>) {
  const params = new URLSearchParams()
  for (const k of filterKeys) if (filters[k]) params.set(k, filters[k]!)
  return params.size ? '?' + params : ''
}
export function filterPacks(packs: Pack[], f: Filters) {
  const rows = packs.filter(
    (p) =>
      matches(p, f.q, f.dish) &&
      (!f.weight || p.pack === f.weight) &&
      (!f.variety || p.name === f.variety) &&
      (!f.stock || p.available)
  )
  if (f.sort) rows.sort((a, b) => (rate(a) - rate(b)) * (f.sort === 'high' ? -1 : 1))
  return rows
}
export function imageUrl(sku: string, revision: string, preview = false) {
  return (
    '/pack-image/' +
    encodeURIComponent(sku) +
    '?v=' +
    encodeURIComponent(revision) +
    (preview ? '&preview=1' : '')
  )
}
