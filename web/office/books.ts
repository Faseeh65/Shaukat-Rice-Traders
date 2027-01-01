export type Profile = Record<string, string>
export type Sheet = {
  title: string
  ref: string
  company: Profile
  subtitle: string[]
  columns: string[]
  rows: string[][]
  totals: string[][]
  notes: string[]
}
export type Party = {
  revision: number
  id: string
  name: string
  kind: string
  phone: string
  profile: Profile
  created: string
}
export type Item = {
  listed: boolean
  revision: number
  sku: string
  name: string
  barcode: string | null
  bag: number
  retail: string
  wholesale: string
  minimum: number
  profile: Profile
}
export type Stock = { sku: string; site: string; batch: string; grams: string; value: string | null }
export type Line = {
  sku: string
  name: string
  variety: string
  unit: string
  qty: string
  grams: string
  site: string
  batch: string
  rate: string
  discount: string
  net: string
  cost?: string
}
export type Payment = { method: string; amount: string }
export type Snapshot = {
  business: Profile
  party: Profile
  seller: string
  previous: string
  lines: Line[]
  payments: Payment[]
  memo: string
  subtotal: string
  charges: string
  discount: string
  tax: string
  category?: string
  destination?: string
}
export type Document = {
  ref: string
  kind: string
  party: string | null
  source: string | null
  issued: string
  due: string | null
  total: string
  cost: string | null
  paid: string
  snapshot: Snapshot
}
export type Entry = { ref: string; debit: string; credit: string; amount: string; id: number }
export type CartRow = {
  sku: string
  unit: string
  qty: string
  rate: string
  discount: string
  site: string
  batch: string
}
export type Cart = {
  party: string
  lines: CartRow[]
  charges: string
  discount: string
  tax: boolean
  memo: string
  due: string
  payments: Payment[]
}
export type Office = {
  web?: {revision:number;info:Record<string,string>;products:Record<string,Record<string,string>>;sandbox:boolean}
  inbox?: {id:string;created:number;message:Record<string,string>}[]
  purchases?:import('../shop').Receipt[]
  uid: string
  rights: string[]
  config: {
    business: Profile
    closed_through: string | null
    posting: boolean
    shop: Profile
    procedures: Profile
    shop_revision: number
    sop_revision: number
  }
  members: { uid: string; name: string; permissions: string[]; active: boolean }[]
  items: Item[]
  stock: Stock[]
  parties: Party[]
  docs: Document[]
  entries: Entry[]
  holds: { id: string; cart: Cart; created: string }[]
  moves: (Stock & { ref: string; id: number })[]
  audit: { seq: number; actor: string; kind: string; ref: string; created: string }[]
  activities: { party: string; note: string; created: string; actor: string }[]
}

export const methods = ['Cash', 'Bank', 'Easypaisa', 'JazzCash']
export const stages = ['New', 'Contacted', 'Qualified', 'Quotation Sent', 'Negotiation', 'Won', 'Lost']
export const labels: Profile = {
  PO: 'Purchase order',
  Quote: 'Quotation',
  Sale: 'Sales invoice',
  Purchase: 'Purchase invoice',
  Receipt: 'Goods receipt',
  Challan: 'Delivery challan',
  Collection: 'Payment receipt',
  Payment: 'Supplier payment',
  Loss: 'Stock loss',
  Adjustment: 'Stock adjustment',
  Order: 'Sales order',
  Recovery: 'Supplier refund',
  Refund: 'Customer refund',
  Reverse: 'Reversal',
  Cancel: 'Cancellation',
  Opening: 'Opening balance',
  Expense: 'Expense voucher',
}
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export const day = (date: Date | string = new Date()) => dateFormat.format(new Date(date))
export const local = (date: string) =>
  new Date(date).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export const periods = [
  'Today',
  'Yesterday',
  'This week',
  'This month',
  'Last month',
  'This year',
  'All dates',
  'Custom',
]
export function dates(period: string, today = day()) {
  const d = new Date(today + 'T00:00:00Z')
  const iso = (x: Date) => x.toISOString().slice(0, 10)
  const offset = (n: number) => iso(new Date(d.getTime() + n * 86400000))
  if (period === 'Yesterday') return [offset(-1), offset(-1)]
  if (period === 'This week') return [offset(-((d.getUTCDay() + 6) % 7)), today]
  if (period === 'This month') return [today.slice(0, 8) + '01', today]
  if (period === 'Last month') {
    d.setUTCDate(0)
    return [iso(d).slice(0, 8) + '01', iso(d)]
  }
  if (period === 'This year') return [today.slice(0, 4) + '-01-01', today]
  return period === 'Today' ? [today, today] : ['', '']
}

// Decimal input never passes through a floating point monetary calculation.
export function fixed(value: string, places = 2): bigint {
  const [whole, fraction = ''] = value.split('.')
  if (!/^\d{1,13}(\.\d*)?$/.test(value) || fraction.length > places) throw Error('Check decimal precision.')
  return BigInt(whole + fraction.padEnd(places, '0'))
}
export function decimal(value: bigint, places = 2) {
  const s = (value < 0n ? -value : value).toString().padStart(places + 1, '0')
  return (
    (value < 0n ? '-' : '') +
    s.slice(0, -places) +
    ('.' + s.slice(-places)).replace(/0+$/, '').replace(/\.$/, '')
  )
}
export function amount(value: bigint | string) {
  const [whole, frac] = decimal(BigInt(value)).split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? '.' + frac.padEnd(2, '0') : '')
}
export const money = (v: bigint | string) => 'Rs. ' + amount(v)
export const kg = (value: bigint | string | number) => decimal(BigInt(value), 3) + ' kg'
export const sum = <T>(rows: T[], get: (r: T) => bigint) => rows.reduce((s, r) => s + get(r), 0n)
export const rounded = (a: bigint, b: bigint) => (a + b / 2n) / b

export function factor(unit: string, item: Item, config: Profile) {
  switch (unit) {
    case 'g':
      return 1n
    case 'kg':
      return 1000n
    case 'ton':
      return 1000000n
    case 'maund':
      return BigInt(config.maund)
    case 'bag':
    case 'sack':
      return BigInt(item.bag)
    default:
      throw Error('Unknown unit.')
  }
}
export function lineValues(row: CartRow, item: Item, config: Profile) {
  const count = fixed(row.qty, 6)
  const grams = count * factor(row.unit, item, config)
  if (!count || grams % 1000000n || (['bag', 'sack'].includes(row.unit) && count % 1000000n))
    throw Error('Enter a whole bag or a weight in whole grams.')
  const total = rounded(count * fixed(row.rate), 1000000n) - fixed(row.discount || '0')
  if (total < 0n) throw Error('Discount exceeds the line amount.')
  return { grams: grams / 1000000n, total }
}
export function journal(entries: Entry[]) {
  const balances = new Map<string, bigint>()
  for (const e of entries) {
    balances.set(e.debit, (balances.get(e.debit) ?? 0n) + BigInt(e.amount))
    balances.set(e.credit, (balances.get(e.credit) ?? 0n) - BigInt(e.amount))
  }
  const bal = (a: string) => balances.get(a) ?? 0n
  const revenue = -bal('Sales') - bal('Sales returns')
  const expenses = bal('Expenses') + bal('Stock loss')
  const gross = revenue - bal('Cost of goods sold')
  return { balances, bal, revenue, gross, expenses, net: gross - expenses - bal('Purchase variance') }
}
export function partyLedger(data: Office, party: Party) {
  const docs = new Map(data.docs.filter((d) => d.party === party.id).map((d) => [d.ref, d]))
  const account = party.kind === 'Supplier' ? 'Payable' : 'Receivable'
  let balance = 0n
  return data.entries.flatMap((e) => {
    const d = docs.get(e.ref)
    if (!d || (e.debit !== account && e.credit !== account)) return []
    const debit = e.debit === account ? BigInt(e.amount) : 0n
    const credit = e.credit === account ? BigInt(e.amount) : 0n
    balance += debit - credit
    return [{ doc: d, debit, credit, balance }]
  })
}
export function outstanding(doc: Document, docs: Document[]) {
  const reversed = new Set(docs.filter((d) => d.kind === 'Reverse').map((d) => d.source))
  const allocated = docs.filter(
    (d) =>
      d.source === doc.ref &&
      ['Payment', 'Collection', 'Sale return', 'Purchase return'].includes(d.kind) &&
      !reversed.has(d.ref)
  )
  const due = BigInt(doc.total) - BigInt(doc.paid) - sum(allocated, (d) => BigInt(d.total))
  return due > 0n ? due : 0n
}
export function lowStock(data: Office) {
  return data.items.filter(
    (p) =>
      sum(
        data.stock.filter((s) => s.sku === p.sku),
        (s) => BigInt(s.grams)
      ) <= BigInt(p.minimum)
  )
}
