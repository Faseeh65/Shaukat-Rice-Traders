import { headers } from 'next/headers'
import { cache } from 'react'
import { publicView } from './public-site'
import { readCatalogue } from '../web/supabase'
import type { Pack } from '../web/catalog.mts'

export type Row = Record<string, string | number | null>
export type Offer = Pack & { description?: string; tip?: string }
type Destination = { name: string; address: string; phone: string }
type Order = {
  currency: string
  area: string
  fee: number
  total: number
  terms: string
  method: string
  destination?: Destination
  lines: Array<{ name: string; pack: string; qty: number; price: number }>
}
export type View = {
  publicOnly?: false
  indexable?: boolean
  mode: string
  title: string
  path: string
  csrf: string
  count: number
  currency: string
  demo: boolean
  samples: boolean
  display: Record<string, string> | null
  dishes: string[]
  q: string
  stock: string
  dish: string
  page: number
  more: boolean
  offers: Offer[]
  item: Offer
  options: Offer[]
  copy: string
  key: string
  areas: { area: string; fee: number }[]
  rows: Array<Offer & { qty: number }>
  revision: number
  message: string
  subtotal: number
  complete: boolean
  previous: Record<string, number>
  selected_area: string
  destination?: Destination
  data: Order
  ref: string
  intent: string
  attempt: string
  training: boolean
  columns: string[]
  records: (string | number | null)[][]
  sections: Record<string, string>
  section: string
  edit: string
  summary: Row
  volume: Row[]
  pools: Row[]
  total: number
  day: string
  status: string
  keyword: string
  phases: Record<string, string>
  orders: {
    ref: string
    phase: string
    placed: string
    data: Order
    events: Row[]
    actions: string[]
    outstanding: number | null
  }[]
  leads: Row[]
  postings: Row[]
  members: Row[]
  assignees: Row[]
  team_roles: string[]
  issued: string
  alerts: Row[]
  audit: Row[]
  preview: { changes: Row[]; reason: string; batch: string; digest: string }
  profiles: Record<string, Row>
  items: Row[]
  rules: Row[]
  suppliers: Row[]
  purchases: Row[]
  receipts: Row[]
  collector: Row[]
  bills: Row[]
  reversible: Row[]
  balances: Row[]
  expenses: Row[]
  stages: Row[]
  decisions: Row[]
  activity: Row[]
  history: Row[]
  today: string
  through: string
  products: Row[]
  trial: Row[]
  entries: Row[]
  closed: string
  sales: Row[] | number
}

export const view = cache(async (): Promise<View | ReturnType<typeof publicView>> => {
  const h = await headers()
  if (process.env.VERCEL || !process.env.RICE_VIEW_URL) {
    const page = publicView(h.get('x-store-path') ?? '/missing')
    if (page.mode === 'shop') page.catalogue = await readCatalogue()
    return page
  }
  const id = h.get('x-view')
  if (!id || !process.env.RICE_VIEW_URL) throw Error('Missing local request context')
  const result = await fetch(process.env.RICE_VIEW_URL, { headers: { 'x-view': id }, cache: 'no-store' })
  if (!result.ok) throw Error('Expired local request context')
  return result.json()
})
