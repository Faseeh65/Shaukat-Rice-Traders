import {
  amount,
  day,
  decimal,
  journal,
  kg,
  local,
  lowStock,
  money,
  outstanding,
  partyLedger,
  sum,
  methods,
  type Document,
  type Office,
  type Party,
} from '../../../web/office/books'
import { Icon, Table, type SymbolName } from './controls'
import type { Sheet } from './documents'

export function range(data: Office, from: string, to: string) {
  const docs = data.docs.filter((d) => (!from || day(d.issued) >= from) && (!to || day(d.issued) <= to))
  const ids = new Set(docs.map((d) => d.ref))
  const entries = data.entries.filter((e) => ids.has(e.ref))
  return { docs, entries, ...journal(entries) }
}

export function statement(data: Office, party: Party, from: string, to: string): Sheet {
  const ledger = partyLedger(data, party)
  const opening = from ? (ledger.filter((r) => day(r.doc.issued) < from).at(-1)?.balance ?? 0n) : 0n
  const posted = ledger.filter((r) => (!from || day(r.doc.issued) >= from) && (!to || day(r.doc.issued) <= to))
  const total = posted.at(-1)?.balance ?? opening
  return {
    title: party.kind + ' account statement',
    ref: 'KHATA-' + party.id.slice(0, 8),
    company: data.config.business,
    subtitle: [party.name, party.phone, (from || 'Opening') + ' – ' + (to || 'Today')].filter(Boolean),
    columns: ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
    rows: posted.map((r) => [
      day(r.doc.issued),
      r.doc.ref,
      r.doc.kind,
      amount(r.debit),
      amount(r.credit),
      amount(r.balance),
    ]),
    totals: [
      ['Opening', amount(opening)],
      ['Debits', amount(sum(posted, (r) => r.debit))],
      ['Credits', amount(sum(posted, (r) => r.credit))],
      ['Closing', amount(total)],
    ],
    notes: ['PKR · Debit balances are positive. Credit balances are negative.'],
  }
}
export function openItems(data: Office, kind: string) {
  return data.docs.filter((d) => d.kind === kind && outstanding(d, data.docs) > 0n)
}
export function report(data: Office, name: string, from: string, to: string): Sheet {
  const period = range(data, from, to)
  const books = range(data, '', to)
  const { docs, entries } = period
  const sheet: Sheet = {
    ref: 'REPORT-' + day(),
    title: name,
    company: data.config.business,
    subtitle: [(from || 'Opening') + ' – ' + (to || 'Today') + ' · PKR'],
    columns: [],
    rows: [],
    totals: [],
    notes: [],
  }
  const totals = (label: string, n: bigint) => sheet.totals.push([label, amount(n)])
  const byRef = new Map(docs.map((d) => [d.ref, d]))
  if (['General ledger', 'Cashbook', 'Bank accounts', 'Cash flow'].includes(name)) {
    const accounts = name === 'Cashbook' ? ['Cash'] : name === 'Bank accounts' ? methods.slice(1) : methods
    const all = name === 'General ledger'
    sheet.columns = ['Date', 'Reference', 'Debit', 'Credit', 'Amount']
    const rows = entries.filter((e) => all || accounts.includes(e.debit) || accounts.includes(e.credit))
    sheet.rows = rows.map((e) => [day(byRef.get(e.ref)!.issued), e.ref, e.debit, e.credit, amount(e.amount)])
    if (all)
      totals(
        'Turnover per side',
        sum(rows, (e) => BigInt(e.amount))
      )
    else {
      const delta = sum(accounts, (a) => period.bal(a))
      const close = sum(accounts, (a) => books.bal(a))
      totals('Opening', close - delta)
      totals(
        'Inflows',
        sum(
          rows.filter((e) => accounts.includes(e.debit)),
          (e) => BigInt(e.amount)
        )
      )
      totals(
        'Outflows',
        sum(
          rows.filter((e) => accounts.includes(e.credit)),
          (e) => BigInt(e.amount)
        )
      )
      totals('Closing', close)
    }
  } else if (name === 'Profit and loss') {
    sheet.columns = ['Account', 'Amount']
    sheet.rows = [
      ['Net sales', amount(period.revenue)],
      ['Cost of goods sold', amount(period.bal('Cost of goods sold'))],
      ['Gross profit', amount(period.gross)],
      ['Expenses and stock losses', amount(period.expenses)],
      ['Purchase variance', amount(period.bal('Purchase variance'))],
    ]
    totals('Net profit', period.net)
  } else if (name === 'Trial balance' || name === 'Balance sheet') {
    sheet.subtitle = ['As of ' + (to || day()) + ' · PKR']
    const sheetOnly = name === 'Balance sheet'
    const accounts = Array.from(books.balances).filter(
      ([a]) =>
        !sheetOnly ||
        ![
          'Sales',
          'Sales returns',
          'Cost of goods sold',
          'Expenses',
          'Stock loss',
          'Purchase variance',
        ].includes(a)
    )
    if (sheetOnly) accounts.push(['Accumulated profit', -books.net])
    sheet.columns = ['Account', 'Debit', 'Credit']
    sheet.rows = accounts.map(([a, b]) => [a, b > 0n ? amount(b) : '—', b < 0n ? amount(-b) : '—'])
    totals(
      'Total debit',
      sum(accounts, ([, b]) => (b > 0n ? b : 0n))
    )
    totals(
      'Total credit',
      sum(accounts, ([, b]) => (b < 0n ? -b : 0n))
    )
  } else if (['Receivables', 'Payables', 'Overdue invoices'].includes(name)) {
    const kind = name === 'Payables' ? 'Purchase' : 'Sale'
    const end = to || day()
    const open = books.docs.filter(
      (d) =>
        d.kind === kind &&
        outstanding(d, books.docs) > 0n &&
        (name !== 'Overdue invoices' || (d.due && d.due < end))
    )
    sheet.subtitle = ['Open invoices as of ' + end + ' · Unallocated advances appear in the Khata.']
    sheet.columns = ['Invoice', 'Party', 'Due', 'Days late', 'Open PKR']
    sheet.rows = open.map((d) => [
      d.ref,
      d.snapshot.party.name,
      d.due || '—',
      d.due ? String(Math.max(0, (Date.parse(end) - Date.parse(d.due)) / 86400000)) : '—',
      amount(outstanding(d, books.docs)),
    ])
    totals(
      'Open invoices',
      sum(open, (d) => outstanding(d, books.docs))
    )
  } else if (name === 'Stock movements') {
    sheet.columns = ['Document', 'Product', 'Site', 'Batch', 'Weight', 'Cost']
    sheet.rows = data.moves
      .filter((m) => byRef.has(m.ref))
      .map((m) => [m.ref, m.sku, m.site, m.batch, kg(m.grams), m.value === null ? '—' : amount(m.value)])
  } else if (name === 'Stock valuation') {
    sheet.subtitle = ['Current inventory · Weighted average by lot']
    sheet.columns = ['SKU', 'Site', 'Batch', 'Weight', 'Value']
    sheet.rows = data.stock.map((s) => [s.sku, s.site, s.batch, kg(s.grams), amount(s.value!)])
    totals(
      'Inventory',
      sum(data.stock, (s) => BigInt(s.value!))
    )
  } else if (name === 'Daily closing') {
    sheet.columns = ['Metric', 'PKR']
    sheet.rows = [
      ['Revenue', amount(period.revenue)],
      ['Expenses', amount(period.expenses)],
      ['Net profit', amount(period.net)],
      ...methods.map((m) => [m + ' net movement', amount(period.bal(m))]),
    ]
  } else if (
    ['Monthly sales', 'Customer sales', 'Salespeople', 'Supplier purchases', 'Expense breakdown'].includes(name)
  ) {
    const buy = name === 'Supplier purchases',
      expense = name === 'Expense breakdown'
    const groups = new Map<string, { label: string; count: number; posted: bigint; credits: bigint }>()
    const source = new Map(data.docs.map((d) => [d.ref, d]))
    for (const d of docs) {
      if (expense && d.kind === 'Loss') {
        const g = groups.get('Stock loss') ?? { label: 'Stock loss', count: 0, posted: 0n, credits: 0n }
        g.count++
        g.posted += BigInt(d.total)
        groups.set('Stock loss', g)
        continue
      }
      const orig = d.source ? source.get(d.source) : undefined
      if (
        expense
          ? !(d.kind === 'Expense' || (d.kind === 'Reverse' && orig?.kind === 'Expense'))
          : !(buy ? ['Purchase', 'Purchase return'] : ['Sale', 'Sale return']).includes(d.kind)
      )
        continue
      const parent = orig && ['Reverse', 'Sale return', 'Purchase return'].includes(d.kind) ? orig : d
      const label = expense
        ? parent.snapshot.category || 'Other'
        : name === 'Monthly sales'
          ? day(d.issued).slice(0, 7)
          : name === 'Salespeople'
            ? parent.snapshot.seller
            : parent.snapshot.party.name || 'Walk-in'
      const key = ['Supplier purchases', 'Customer sales'].includes(name) ? d.party || 'walk-in' : label
      const g = groups.get(key) ?? { label, count: 0, posted: 0n, credits: 0n }
      const value = BigInt(d.total) - BigInt(d.snapshot.tax)
      if (parent === d) {
        g.posted += value
        g.count++
      } else g.credits += value
      groups.set(key, g)
    }
    const rows = [...groups.values()]
    sheet.columns = [
      expense
        ? 'Category'
        : name === 'Monthly sales'
          ? 'Month'
          : name === 'Salespeople'
            ? 'Seller'
            : buy
              ? 'Supplier'
              : 'Customer',
      'Count',
      'Posted',
      'Credits',
      'Net',
    ]
    sheet.rows = rows.map((r) => [
      r.label,
      String(r.count),
      amount(r.posted),
      amount(r.credits),
      amount(r.posted - r.credits),
    ])
    totals(
      'Net excluding tax',
      sum(rows, (r) => r.posted - r.credits)
    )
  } else if (name === 'Product sales') {
    const sales = docs.filter((d) => ['Sale', 'Sale return'].includes(d.kind))
    sheet.columns = ['SKU', 'Product', 'Net kg', 'Line sales', 'Cost']
    sheet.rows = data.items.map((i) => {
      const lines = sales.flatMap((d) =>
        d.snapshot.lines.filter((l) => l.sku === i.sku).map((l) => ({ l, n: d.kind === 'Sale' ? 1n : -1n }))
      )
      return [
        i.sku,
        i.name,
        decimal(
          sum(lines, (x) => BigInt(x.l.grams) * x.n),
          3
        ),
        amount(sum(lines, (x) => BigInt(x.l.net) * x.n)),
        amount(sum(lines, (x) => BigInt(x.l.cost!) * x.n)),
      ]
    })
    sheet.notes = ['Line sales before invoice-level discounts, charges and tax.']
  } else {
    const type: Record<string, string> = {
      'Sales report': 'Sale',
      Purchases: 'Purchase',
      'Sales returns': 'Sale return',
      'Purchase returns': 'Purchase return',
      Collections: 'Collection',
      'Tax summary': 'Sale',
      Expenses: 'Expense',
    }
    const rows = docs.filter(
      (d) =>
        d.kind === type[name] &&
        !(name === 'Collections' && books.docs.some((x) => x.kind === 'Reverse' && x.source === d.ref))
    )
    sheet.columns = ['Issued', 'Reference', 'Party', 'Salesperson', 'Paid', 'Total']
    sheet.rows = rows.map((d) => [
      local(d.issued),
      d.ref,
      d.snapshot.party.name || d.snapshot.category || 'Walk-in',
      d.snapshot.seller,
      amount(d.paid),
      amount(d.total),
    ])
    totals(
      name === 'Tax summary' ? 'Sales tax' : 'Total',
      sum(rows, (d) => BigInt(name === 'Tax summary' ? d.snapshot.tax : d.total))
    )
  }
  return sheet
}

export function ReportView({
  data,
  sheet,
  preview,
}: {
  data: Office
  sheet: Sheet
  preview: (sheet: Sheet) => void
}) {
  return (
    <section className="panel">
      <div className="spread">
        <h2>{sheet.title}</h2>
        {(data.rights.includes('print') || data.rights.includes('export')) && (
          <button onClick={() => preview(sheet)}>Preview &amp; print</button>
        )}
      </div>
      <p>{sheet.subtitle.join(' · ')}</p>
      <Table columns={sheet.columns} rows={sheet.rows} exportable={data.rights.includes('export')} />
      {sheet.totals.map(([a, b]) => (
        <div className="report-total" key={a}>
          <span>{a}</span>
          <strong>{b}</strong>
        </div>
      ))}
      {sheet.notes.map((s) => (
        <p key={s}>{s}</p>
      ))}
    </section>
  )
}

export function Overview({
  data,
  from,
  to,
  go,
  show,
}: {
  data: Office
  from: string
  to: string
  go: (v: string, date?: string) => void
  show: (d: Document) => void
}) {
  const p = range(data, from, to)
  const all = journal(data.entries)
  const due = data.parties.filter((x) => x.profile.follow && x.profile.follow <= day())
  const can = (name: string) => data.rights.includes(name)
  const stats: [string, string, string, SymbolName][] = []
  if (can('finance')) {
    stats.push(
      ['Net sales', money(p.revenue), 'Sales report', 'chart'],
      [
        'Purchases',
        money(
          sum(
            p.docs.filter((d) => d.kind === 'Purchase'),
            (d) => BigInt(d.total)
          )
        ),
        'Purchases',
        'bag',
      ],
      ['Expenses', money(p.expenses), 'Expense breakdown', 'receipt']
    )
    if (can('profit'))
      stats.push(
        ['Gross profit', money(p.gross), 'Profit and loss', 'up'],
        ['Net profit', money(p.net), 'Profit and loss', 'chart']
      )
    stats.push(
      ['Receivable', money(all.bal('Receivable')), 'Receivables', 'people'],
      ['Supplier payable', money(-all.bal('Payable')), 'Payables', 'bank'],
      ['Cash in hand', money(all.bal('Cash')), 'Cashbook', 'wallet'],
      ['Bank & wallets', money(sum(methods.slice(1), all.bal)), 'Bank accounts', 'bank'],
      ['Inventory value', money(all.bal('Inventory')), 'Stock valuation', 'box']
    )
  }
  if (can('stock')) stats.push(['Low stock', String(lowStock(data).length), 'Low stock', 'box'])
  if (can('crm')) stats.push(['Follow-ups due', String(due.length), 'Follow-ups', 'people'])
  if (can('sales'))
    stats.push([
      'Pending orders',
      String(data.docs.filter((d) => d.kind === 'Order' && !data.docs.some((x) => x.source === d.ref)).length),
      'Sales orders',
      'cart',
    ])
  const days = [...new Set(p.docs.map((d) => day(d.issued)))].sort().slice(-14)
  const trend = days.map((date) => {
    const t = range(data, date, date)
    return { date, sales: t.revenue, expense: t.expenses, profit: t.net }
  })
  const peak = trend.reduce((v, x) => [x.sales, x.expense].reduce((a, b) => (a > b ? a : b), v), 1n)
  return (
    <>
      <div className="metrics">
        {stats.map(([label, v, target, icon]) => (
          <button key={label} onClick={() => go(target)}>
            <span>
              {label}
              <Icon name={icon} />
            </span>
            <b>{v}</b>
          </button>
        ))}
      </div>
      <div className="overview-row">
        {can('finance') && (
          <section className="panel">
            <div className="spread">
              <h2>Trading activity</h2>
              <small>Last 14 active days</small>
            </div>
            <div className="legend">
              <i />
              Net sales
              <i />
              Expenses
            </div>
            {trend.length ? (
              <div className="trend">
                {trend.map((x) => (
                  <button
                    key={x.date}
                    onClick={() => go(can('profit') ? 'Daily closing' : 'General ledger', x.date)}
                    title={x.date + ' · ' + money(x.sales) + ' / ' + money(x.expense)}
                  >
                    <div>
                      <i style={{ height: Number((x.sales * 100n) / peak) + '%' }} />
                      <i style={{ height: Number((x.expense * 100n) / peak) + '%' }} />
                    </div>
                    <small>{x.date.slice(5)}</small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="blank">
                <Icon name="chart" />
                <strong>No trading activity</strong>
                <span>Posted transactions will appear here.</span>
              </div>
            )}
          </section>
        )}
        <section className="panel">
          <h2>Needs attention</h2>
          {can('stock') && (
            <button className="task" onClick={() => go('Low stock')}>
              Below reorder level <b>{lowStock(data).length}</b>
            </button>
          )}
          {can('finance') && (
            <button className="task" onClick={() => go('Overdue invoices')}>
              Overdue invoices <b>{openItems(data, 'Sale').filter((d) => d.due && d.due < day()).length}</b>
            </button>
          )}
          {can('crm') && (
            <button className="task" onClick={() => go('Follow-ups')}>
              Contact follow-ups <b>{due.length}</b>
            </button>
          )}
          {can('sales') && (
            <button className="task" onClick={() => go('Held sales')}>
              Held sales <b>{data.holds.length}</b>
            </button>
          )}
          <p>Balances and alerts reflect current records. Trading activity follows the date filter.</p>
        </section>
      </div>
      <section className="panel">
        <h2>Recent documents</h2>
        <Table
          compact
          columns={['Reference', 'Type', 'Party', 'Issued', 'Amount', '']}
          rows={p.docs
            .slice(0, 6)
            .map((d) => [
              d.ref,
              d.kind,
              d.snapshot.party.name || '—',
              local(d.issued),
              money(d.total),
              <button onClick={() => show(d)}>View</button>,
            ])}
          empty="No documents in this period."
        />
      </section>
    </>
  )
}
