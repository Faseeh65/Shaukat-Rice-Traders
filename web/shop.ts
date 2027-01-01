import type { CataloguePack } from './supabase/catalogue'
export type Pack = CataloguePack & { group?: string }
export type Info = Record<string, string>
export type Site = { info: Info; products: Record<string, Info>; sandbox: boolean; inbox: boolean }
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
export const blankSite: Site = { info: {}, products: {}, sandbox: false, inbox: false }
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
    [p.name, p.sku, p.description, p.dish, aliases[p.dish || '']]
      .join(' ')
      .toLowerCase()
      .includes(q.toLowerCase())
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
