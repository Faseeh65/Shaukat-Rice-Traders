'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  day,
  dates,
  kg,
  labels,
  local,
  lowStock,
  money,
  outstanding,
  partyLedger,
  periods,
  stages,
  sum,
  type Document,
  type Office,
  type Party,
  type Cart,
} from '../../../web/office/books'
import { useRouter } from 'next/navigation'
import { imageUrl } from '../../../web/shop'
import { ProductPhoto, updatePhoto } from './product-photo'
import {ShopManager} from './shop-manager'
import { Brand, Icon, Modal, Table, type SymbolName, type Command } from './controls'
import { EditorForm, type Editor } from './editor'
import { WorkspaceLinks, WorkspaceSettings } from './setup'
import { invoice, Preview, type Sheet } from './documents'
import { Overview, range, report, ReportView, statement } from './reports'

type Group = [string, SymbolName, string[]]
const docs: Record<string, string> = {
  'Sales invoices': 'Sale',
  'Sales orders': 'Order',
  Quotations: 'Quote',
  'Sales returns': 'Sale return',
  'Purchase orders': 'PO',
  'Goods received': 'Receipt',
  'Purchase invoices': 'Purchase',
  'Purchase returns': 'Purchase return',
  'Delivery challans': 'Challan',
  'Payments received': 'Collection',
  'Supplier payments': 'Payment',
  Expenses: 'Expense',
  'Stock transfers': 'Transfer',
  'Stock losses': 'Loss',
  'Stock adjustments': 'Adjustment',
  Refunds: 'Refund',
  'Supplier recoveries': 'Recovery',
}
const direct: Record<string, string> = {
  Customers: 'Customer',
  Suppliers: 'Supplier',
  Leads: 'Lead',
  Products: 'Item',
  'Point of sale': 'Sale',
  Employees: 'Member',
  'Business settings': 'Settings',
  'Financial periods': 'Close',
}
const titles: Record<string, string> = {
  Sale: 'New sale',
  PO: 'New purchase order',
  Purchase: 'New purchase',
  Payment: 'Pay supplier',
  Adjustment: 'Add stock',
  Collection: 'Receive payment',
  Customer: 'New customer',
  Supplier: 'New supplier',
  Item: 'Add product',
  Lead: 'New lead',
  Member: 'Employee permissions',
  Settings: 'Edit business settings',
  Close: 'Close a period',
  Expense: 'Record expense',
  Activity: 'Record activity',
  Convert: 'Convert to customer',
  Stage: 'Change stage',
}
function groups(data: Office) {
  const can = (r: string) => data.rights.includes(r)
  const g: Group[] = []
  if (can('sales'))
    g.push([
      'Sales',
      'cart',
      [
        'Point of sale',
        'Held sales',
        'Quotations',
        'Sales orders',
        'Sales invoices',
        'Delivery challans',
        'Sales returns',
      ],
    ])
  if (can('purchase'))
    g.push([
      'Purchasing',
      'bag',
      ['Suppliers', 'Purchase orders', 'Goods received', 'Purchase invoices', 'Purchase returns'],
    ])
  g.push([
    'Inventory',
    'box',
    [
      'Products',
      ...(can('stock')
        ? ['Warehouses', 'Stock movements', 'Stock transfers', 'Stock adjustments', 'Stock losses', 'Low stock']
        : []),
    ],
  ])
  if (can('crm')) g.push(['CRM', 'people', ['Customers', 'Leads', 'Pipeline', 'Follow-ups', 'Activities']])
  if (can('finance')) {
    g.push([
      'Finance',
      'bank',
      [
        'Payments received',
        'Supplier payments',
        'Expenses',
        'Cashbook',
        'Bank accounts',
        'General ledger',
        'Customer Khata',
        'Supplier Khata',
        'Receivables',
        'Payables',
        'Overdue invoices',
        'Refunds',
        'Supplier recoveries',
      ],
    ])
    g.push([
      'Reports',
      'chart',
      [
        'Sales report',
        'Monthly sales',
        'Product sales',
        'Customer sales',
        'Salespeople',
        'Purchases',
        'Supplier purchases',
        'Expense breakdown',
        'Stock valuation',
        'Collections',
        'Tax summary',
        'Trial balance',
        'Cash flow',
        ...(can('profit') ? ['Profit and loss', 'Balance sheet', 'Daily closing'] : []),
      ],
    ])
  }
  if (can('owner')) g.push(['Website', 'web', ['Storefront orders', 'Product catalogue', 'Shop settings','Contact & policies','Enquiry inbox','Pack guidance']])
  g.push([
    'Administration',
    'settings',
    [
      ...(can('owner') ? ['Employees', 'Activity log', 'Business settings', 'Financial periods'] : []),
      'SOPs',
      'My account',
    ],
  ])
  return g
}

async function officeRequest(payload: Command | null) {
  const response = await fetch('/admin/office', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  })
  if (!response.ok) {
    if (response.status === 401) location.assign('/admin?notice=expired')
    throw Error(
      response.status === 403
        ? 'Access denied or session expired. Sign in again.'
        : response.status >= 500
          ? 'Could not verify the save. Retry the same request to avoid a duplicate.'
          : 'Unable to save. Check the quantities, payment, source document and duplicate entries.'
    )
  }
  return response.json()
}

export function OfficeApp({
  images,
  initial,
  website,
  account,
  notice,
}: {
  images:Record<string,string>
  initial: Office
  website: ReactNode
  account: ReactNode
  notice?: string
}) {
  const [data, setData] = useState(initial)
  const router = useRouter()
  const [photoSku, setPhotoSku] = useState('')
  const photoRevision = (sku: string) => Object.hasOwn(images, sku) ? images[sku] : undefined
  const [screen, setScreen] = useState(
    notice === 'password'
      ? 'My account'
      : notice === 'saved' || notice === 'conflict'||notice==='badPhoto'||notice==='photoRetry'
        ? 'Product catalogue'
        : 'Dashboard'
  )
  const [expanded, expand] = useState('Sales')
  const [collapsed, collapse] = useState(false)
  const [mobile, drawer] = useState(false)
  const [query, search] = useState('')
  const [period, setPeriod] = useState('Today')
  const [[from, to], bounds] = useState(dates('Today'))
  const [editor, edit] = useState<Editor>()
  const [selected, select] = useState<Party>()
  const [sheet, preview] = useState<Sheet>()
  const [toast, tell] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [quickCart, stash] = useState<Cart>()
  const [menu, setMenu] = useState('')
  const request = useRef({ body: '', key: '' })
  const pending = useRef(false)
  const [savedSettings, markSettings] = useState(0)
  const lookup = useRef<HTMLInputElement>(null)
  const can = (name: string) => data.rights.includes(name)
  const nav = groups(data),
    links = ['Dashboard', ...nav.flatMap((g) => g[2])]
  const section = nav.find((g) => g[2].includes(screen))?.[0]
  const mayPrint = can('print'),
    mayExport = can('export')
  const current = range(data, from, to)
  const alerts = lowStock(data)
  const overdue = data.parties.filter((p) => p.profile.follow && p.profile.follow <= day())
  const needs = Number(can('stock')) * alerts.length + Number(can('crm')) * overdue.length
  const available = data.config.posting
  const hasDocuments = ['Point of sale', 'Held sales', ...Object.keys(docs)]
  const action = direct[screen] || docs[screen]
  const forms = [
    'Customer',
    'Supplier',
    'Lead',
    'Settings',
    'Member',
    'Item',
    'Stage',
    'Activity',
    'Convert',
    'Close',
  ]
  const posting = action && !forms.includes(action)
  const noDirect = ['Sale return', 'Purchase return', 'Challan', 'Receipt']
  const canAdd =
    action &&
    !noDirect.includes(action) &&
    (action !== 'Item' || can('stock')) &&
    (!['Refund', 'Recovery'].includes(action) || can('refund'))
  const editDoc = (d: Document) => preview(invoice(d))
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        search('')
        drawer(false)
        setMenu('')
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        lookup.current?.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => tell(''), 4500)
      return () => clearTimeout(timer)
    }
  }, [toast])
  useEffect(() => {
    let stale = false
    const refresh = async () => {
      if (document.hidden || pending.current || editor || sheet) return
      try {
        const updated = await officeRequest(null)
        if (stale || pending.current) return
        if (updated.uid !== initial.uid || updated.rights.join() !== initial.rights.join()) location.reload()
        else setData(updated)
      } catch {
        fail('Refresh failed. Check your connection or sign in again.')
      }
    }
    const timer = setInterval(refresh, 60000)
    return () => {
      stale = true
      clearInterval(timer)
    }
  }, [editor, sheet, initial])
  function go(name: string, date?: string) {
    if (!links.includes(name)) return
    setScreen(name)
    expand(nav.find((g) => g[2].includes(name))?.[0] || '')
    search('')
    drawer(false)
    setMenu('')
    select(undefined)
    fail('')
    if (date) {
      setPeriod('Custom')
      bounds([date, date])
    } else if (name === 'Dashboard') {
      setPeriod('Today')
      bounds(dates('Today'))
    } else if (
      screen !== 'Dashboard' ||
      !['Sales report', 'Purchases', 'Expense breakdown', 'Profit and loss'].includes(name)
    ) {
      setPeriod('All dates')
      bounds(['', ''])
    }
    window.scrollTo(0, 0)
  }
  function start(kind: string, options: Partial<Editor> = {}) {
    request.current = { body: '', key: '' }
    fail('')
    edit({ kind, ...options })
    setMenu('')
    search('')
  }
  function close() {
    if (!busy) {
      edit(undefined)
      fail('')
      stash(undefined)
    }
  }
  async function save(command: Command, photo?: File) {
    if (pending.current) return
    pending.current = true
    wait(true)
    fail('')
    const body = JSON.stringify(command)
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() }
    try {
      const { ref } = await officeRequest({ ...command, request: request.current.key })
      // Storage requires a saved SKU. Never retry a successful stock edit to fix a photo.
      let photoError = ''
      if (command.kind === 'Item' && can('owner') && photo) {
        try {
          await updatePhoto(ref, photo, true)
          router.refresh()
        } catch (err) {
          photoError = err instanceof Error ? err.message : 'Could not update the photo.'
        }
      }
      const next: Office = await officeRequest(null)
      setData(next)
      if (command.kind === 'ShopSettings' || command.kind === 'Procedures' || command.kind === 'WebSettings' || command.kind === 'WebProduct') markSettings((n) => n + 1)
      edit(undefined)
      select(undefined)
      if (photoError) {
        fail('Product ' + ref + ' saved. ' + photoError + ' Use the photo button next to the SKU to retry.')
        return
      }
      tell(
        next.docs.some((d) => d.ref === ref)
          ? 'Saved · ' + ref
          : command.kind === 'Hold'
            ? 'Sale held'
            : 'Changes saved'
      )
      if (quickCart && command.kind === 'Customer') {
        start('Sale', { held: { cart: { ...quickCart, party: ref }, id: '', created: '' } })
        stash(undefined)
      } else {
        const issued = next.docs.find((d) => d.ref === ref)
        if (issued && command.kind === 'Sale') editDoc(issued)
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save.')
    } finally {
      pending.current = false
      wait(false)
    }
  }
  function contactTable(list: Party[]) {
    return (
      <Table
        exportable={mayExport}
        columns={['Name', 'Phone', 'City', 'Category', 'Assigned', 'Follow-up', 'Balance', '']}
        rows={list.map((p) => {
          const balance = partyLedger(data, p).at(-1)?.balance ?? 0n
          return [
            p.name,
            p.phone || '—',
            p.profile.city || '—',
            p.kind === 'Lead' ? p.profile.stage : p.profile.tier || p.kind,
            p.profile.assignee || '—',
            p.profile.follow || '—',
            can('finance') ? money(p.kind === 'Supplier' ? -balance : balance) : '—',
            <button onClick={() => select(p)}>Open</button>,
          ]
        })}
      />
    )
  }
  function showDocs(list: Document[]) {
    const nextActions: Record<string, string[]> = {
      Sale: ['Collection', 'Challan', 'Sale return'],
      Purchase: ['Payment', 'Purchase return'],
      PO: ['Receipt', 'Cancel'],
      Receipt: ['Purchase'],
      Order: ['Sale', 'Cancel'],
      Quote: ['Order', 'Sale', 'Cancel'],
      Payment: ['Reverse'],
      Collection: ['Reverse'],
      Refund: ['Reverse'],
      Recovery: ['Reverse'],
      Expense: ['Reverse'],
    }
    return (
      <Table
        exportable={mayExport}
        columns={['Reference', 'Date', 'Party', 'Total', 'Unallocated due', 'Actions']}
        empty={
          noDirect.includes(action)
            ? 'Open the original order or invoice to create a linked document.'
            : 'No documents in this period.'
        }
        rows={list.map((d) => {
          const linked = data.docs.filter((x) => x.source === d.ref)
          const stopped = linked.some((x) => ['Cancel', 'Reverse'].includes(x.kind))
          return [
            d.ref,
            local(d.issued),
            d.snapshot.party.name || 'Walk-in',
            money(d.total),
            ['Sale', 'Purchase'].includes(d.kind) ? money(outstanding(d, data.docs)) : '—',
            <div className="inline">
              <button onClick={() => editDoc(d)}>View</button>
              {stopped ? (
                <span className="badge">Closed</span>
              ) : (
                available &&
                (nextActions[d.kind] || [])
                  .filter((k) => {
                    if (['Payment', 'Collection'].includes(k))
                      return can('finance') && outstanding(d, data.docs) > 0n
                    if (['Cancel', 'Reverse', 'Sale return', 'Purchase return'].includes(k))
                      return can('refund') && can('finance') && (k !== 'Cancel' || !linked.length)
                    if (k === 'Receipt') return can('purchase')
                    if (k === 'Purchase') return can('purchase') && !linked.length
                    return can('sales') && !linked.some((x) => ['Sale', 'Order', 'Challan'].includes(x.kind))
                  })
                  .map((k) => (
                    <button key={k} onClick={() => start(k, { source: d })}>
                      {labels[k] || k}
                    </button>
                  ))
              )}
            </div>,
          ]
        })}
      />
    )
  }
  function content() {
    if (['Contact & policies','Enquiry inbox','Pack guidance'].includes(screen))
      return <ShopManager key={screen+savedSettings} screen={screen} data={data} save={save} busy={busy}/>
    if (screen === 'Shop settings' || screen === 'SOPs')
      return (
        <WorkspaceSettings
          key={screen + savedSettings}
          shop={screen === 'Shop settings'}
          data={data}
          save={save}
          busy={busy}
        />
      )
    if (screen === 'Dashboard') return <Overview data={data} go={go} from={from} to={to} show={editDoc} />
    if (screen === 'Product catalogue' || screen === 'Storefront orders')
      return (
        <>
          {screen === 'Product catalogue' && (
            <>
              <h2>Inventory listings</h2>
              <p>
                Publish a whole bag at its retail price in whole rupees. Availability follows warehouse stock.
                Use a different SKU from existing website packs.
              </p>
              <Table
                columns={['SKU', 'Name', 'Bag', 'Retail', 'Status','Photo', '']}
                rows={data.items.map((i) => [
                  i.sku,
                  i.name,
                  kg(i.bag),
                  money(i.retail),
                  i.listed ? 'Published' : 'Private',
                  <details key={i.sku}>
                    <summary>Product photo</summary>
                    <ProductPhoto sku={i.sku} revision={photoRevision(i.sku)} inventory />
                  </details>,
                  <button
                    disabled={busy || (!i.listed && BigInt(i.retail) % 100n !== 0n)}
                    onClick={() => {
                      if (
                        window.confirm(
                          (i.listed ? 'Remove from website' : 'Publish to website') +
                            ' · ' +
                            i.name +
                            ' · ' +
                            kg(i.bag) +
                            ' · ' +
                            money(i.retail) +
                            '?'
                        )
                      )
                        void save({ kind: 'Listing', sku: i.sku, revision: i.revision, listed: !i.listed })
                    }}
                  >
                    {i.listed ? 'Unpublish' : 'Publish'}
                  </button>,
                ])}
              />
            </>
          )}
          {screen==='Storefront orders'&&<ShopManager screen={screen} data={data} save={save} busy={busy}/>}
          <div className={screen === 'Storefront orders' ? 'website orders-only' : 'website products-only'}>
            {website}
          </div>
        </>
      )
    if (screen === 'My account') return account
    if (screen === 'Held sales')
      return (
        <Table
          columns={['Held at', 'Products', 'Actions']}
          rows={data.holds.map((h) => [
            local(h.created),
            h.cart.lines.map((l) => l.sku).join(', '),
            <div className="inline">
              <button onClick={() => start('Sale', { held: h })}>Resume</button>
              <button
                onClick={() => {
                  if (window.confirm('Discard this held sale?')) void save({ kind: 'Discard', hold: h.id })
                }}
              >
                Discard
              </button>
            </div>,
          ])}
        />
      )
    if (screen === 'Point of sale')
      return (
        <>
          <p>Start a counter sale or resume a held cart. The most recent invoices appear below.</p>
          <button onClick={() => go('Held sales')}>Held sales ({data.holds.length})</button>
          {showDocs(current.docs.filter((d) => d.kind === 'Sale'))}
        </>
      )
    if (docs[screen]) return showDocs(current.docs.filter((d) => d.kind === docs[screen]))
    if (screen === 'Products' || screen === 'Low stock')
      return (
        <Table
          exportable={mayExport}
          renderFirst={can('owner') ? (sku) => {
            const revision = photoRevision(sku)
            return (
              <div className="inventory-sku">
                {sku}
                <button type="button" onClick={() => setPhotoSku(sku)}>
                  {revision && <img src={imageUrl(sku, revision, true)} alt="" width={36} height={36} loading="lazy" />}
                  {revision ? 'Edit photo' : 'Add photo'}
                </button>
              </div>
            )
          } : undefined}
          columns={[
            'SKU',
            'Rice',
            'Variety',
            'Grade',
            'Brand',
            'Bag',
            'In stock',
            'Reorder',
            'Retail',
            'Wholesale',
            '',
          ]}
          rows={(screen === 'Low stock' ? alerts : data.items).map((i) => [
            i.sku,
            i.name,
            i.profile.variety,
            i.profile.grade,
            i.profile.brand,
            kg(i.bag),
            kg(
              sum(
                data.stock.filter((s) => s.sku === i.sku),
                (s) => BigInt(s.grams)
              )
            ),
            kg(i.minimum),
            money(i.retail),
            money(i.wholesale),
            can('stock') && can('price') && (!i.listed || can('owner')) ? (
              <button onClick={() => start('Item', { product: i })}>Edit</button>
            ) : null,
          ])}
        />
      )
    if (screen === 'Warehouses')
      return (
        <Table
          columns={['Warehouse', 'Batch', 'SKU', 'Weight', 'Value']}
          rows={data.stock.map((s) => [s.site, s.batch, s.sku, kg(s.grams), s.value ? money(s.value) : '—'])}
        />
      )
    if (screen === 'Follow-ups')
      return contactTable(
        data.parties
          .filter((p) => p.profile.follow)
          .sort((a, b) => a.profile.follow.localeCompare(b.profile.follow))
      )
    if (screen === 'Activities')
      return (
        <Table
          columns={['Date', 'Contact', 'Note']}
          rows={data.activities.map((a) => [
            local(a.created),
            data.parties.find((p) => p.id === a.party)?.name,
            a.note,
          ])}
        />
      )
    if (screen === 'Pipeline')
      return (
        <div className="pipeline">
          {stages.map((s) => {
            const leads = data.parties.filter((p) => p.kind === 'Lead' && p.profile.stage === s)
            return (
              <div key={s}>
                <h3>
                  {s} · {leads.length}
                </h3>
                {leads.map((p) => (
                  <button key={p.id} onClick={() => select(p)}>
                    {p.name}
                    <small>{money(p.profile.expected || '0')}</small>
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )
    if (['Customers', 'Suppliers', 'Leads', 'Customer Khata', 'Supplier Khata'].includes(screen))
      return contactTable(data.parties.filter((p) => p.kind === (direct[screen] || screen.split(' ')[0])))
    if (screen === 'Employees')
      return (
        <Table
          columns={['Employee', 'Permissions', 'Status', '']}
          rows={data.members.map((m) => [
            m.name,
            m.permissions.join(', '),
            m.active ? 'Active' : 'Disabled',
            <button onClick={() => start('Member', { member: m })}>Edit</button>,
          ])}
        />
      )
    if (screen === 'Activity log')
      return (
        <Table
          exportable={mayExport}
          columns={['Time', 'Action', 'Reference', 'User']}
          rows={data.audit.map((a) => [local(a.created), a.kind, a.ref, a.actor])}
        />
      )
    if (screen === 'Business settings')
      return (
        <>
          <p>Currency PKR · Time zone Asia/Karachi · Payments recorded manually · Messaging disconnected</p>
          <Table
            compact
            columns={['Setting', 'Value']}
            rows={Object.entries(data.config.business).map(([k, v]) => [
              k,
              k === 'maund' ? kg(v) : k === 'taxBps' ? String(v) + ' basis points' : v || '—',
            ])}
          />
        </>
      )
    if (screen === 'Financial periods')
      return (
        <p>
          Locked through {data.config.closed_through || 'no date'}. Closing a period prevents future postings
          through that date.
        </p>
      )
    return <ReportView data={data} sheet={report(data, screen, from, to)} preview={preview} />
  }
  if (sheet)
    return <Preview sheet={sheet} back={() => preview(undefined)} printable={mayPrint} exportable={mayExport} />
  const quick = (
    available
      ? [
          ['Sale', 'sales'],
          ['Purchase', 'purchase'],
          ['Customer', 'crm'],
          ['Collection', 'finance'],
          ['Expense', 'finance'],
          ['Adjustment', 'stock'],
        ]
      : [
          ['Item', 'stock'],
          ['Supplier', 'purchase'],
          ['Customer', 'crm'],
          ['Lead', 'crm'],
          ['Settings', 'owner'],
        ]
  ).filter(([, r]) => can(r))
  const match = (s: string) => s.toLowerCase().includes(query.toLowerCase())
  return (
    <div className={'office ' + (collapsed ? 'collapsed ' : '') + (mobile ? 'mobile' : '')}>
      {mobile && <button className="scrim" aria-label="Close menu" onClick={() => drawer(false)} />}
      <aside className="rail">
        <Brand />
        <div className="rail-scroll">
          <button
            className={screen === 'Dashboard' ? 'active' : ''}
            onClick={() => go('Dashboard')}
            title="Dashboard"
          >
            <Icon name="grid" />
            <span>Dashboard</span>
          </button>
          {nav.map(([name, icon, items]) => (
            <div key={name}>
              <button
                className={section === name ? 'active' : ''}
                title={name}
                aria-expanded={expanded === name}
                onClick={() => {
                  collapse(false)
                  expand(expanded === name ? '' : name)
                }}
              >
                <Icon name={icon} />
                <span>{name}</span>
                <Icon name="down" />
              </button>
              {expanded === name && (
                <div className="subnav">
                  {items.map((i) => (
                    <button key={i} aria-current={screen === i ? 'page' : undefined} onClick={() => go(i)}>
                      {i}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <a className="shop-link" href="/">
          <Icon name="web" />
          <span>View website ↗</span>
        </a>
      </aside>
      <div className="desktop">
        <header className="top">
          <button
            aria-label="Toggle menu"
            className="plain"
            onClick={() => {
              if (window.innerWidth < 900) {
                drawer(!mobile)
                collapse(false)
              } else collapse(!collapsed)
            }}
          >
            <Icon name="menu" />
          </button>
          <div className="lookup">
            <Icon name="search" />
            <input
              ref={lookup}
              type="search"
              placeholder="Search records and tools"
              aria-label="Global search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <kbd>Ctrl K</kbd>
            {query && (
              <div className="popup">
                {links.filter(match).map((l) => (
                  <button key={l} onClick={() => go(l)}>
                    {l}
                  </button>
                ))}
                {data.parties
                  .filter((p) => match(p.name + ' ' + p.phone))
                  .slice(0, 6)
                  .map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        select(p)
                        search('')
                      }}
                    >
                      {p.name} · {p.kind}
                    </button>
                  ))}
                {data.docs
                  .filter((d) => match(d.ref + ' ' + d.kind))
                  .slice(0, 6)
                  .map((d) => (
                    <button
                      key={d.ref}
                      onClick={() => {
                        editDoc(d)
                        search('')
                      }}
                    >
                      {d.ref} · {d.kind}
                    </button>
                  ))}
                {data.items
                  .filter((i) => match(i.name + ' ' + i.sku))
                  .slice(0, 5)
                  .map((i) => (
                    <button key={i.sku} onClick={() => go('Products')}>
                      {i.name} · {i.sku}
                    </button>
                  ))}
                <small>Press Escape to close</small>
              </div>
            )}
          </div>
          <div className="pop-anchor">
            <button
              className="plain alert"
              aria-label="Notifications"
              onClick={() => setMenu(menu === 'alerts' ? '' : 'alerts')}
            >
              <Icon name="bell" />
              {needs > 0 && <b>{needs}</b>}
            </button>
            {menu === 'alerts' && (
              <div className="popup">
                <h3>Notifications</h3>
                {!needs && <p>You’re up to date.</p>}
                {can('stock') &&
                  alerts.map((i) => (
                    <button key={i.sku} onClick={() => go('Low stock')}>
                      {i.name} · Low stock
                    </button>
                  ))}
                {can('crm') &&
                  overdue.map((p) => (
                    <button key={p.id} onClick={() => go('Follow-ups')}>
                      {p.name} · Follow-up due
                    </button>
                  ))}
              </div>
            )}
          </div>
          <div className="pop-anchor">
            <button
              className="plain profile"
              aria-label="Profile"
              onClick={() => setMenu(menu === 'me' ? '' : 'me')}
            >
              <b>SR</b>
              <span>{can('owner') ? 'Owner' : 'Employee'}</span>
              <Icon name="down" />
            </button>
            {menu === 'me' && (
              <div className="popup">
                <button onClick={() => go('My account')}>My account</button>
                <form method="post" action="/admin/action">
                  <button name="action" value="logout">
                    Sign out
                  </button>
                </form>
              </div>
            )}
          </div>
        </header>
        <main id="main" className="content">
          <div className="spread">
            <div>
              <small>Shaukat Rice Traders / {section || 'Overview'}</small>
              <h1>{screen}</h1>
            </div>
            {canAdd && (
              <button className="primary" disabled={!!posting && !available} onClick={() => start(action)}>
                <Icon name="plus" />
                {titles[action] || labels[action] || action}
              </button>
            )}
            {(screen === 'Dashboard' ||
              hasDocuments.includes(screen) ||
              section === 'Reports' ||
              section === 'Finance' ||
              screen === 'Stock movements') && (
              <div className="inline">
                <Icon name="calendar" />
                <select
                  aria-label="Date range"
                  value={period}
                  onChange={(e) => {
                    setPeriod(e.target.value)
                    bounds(dates(e.target.value))
                  }}
                >
                  {periods.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                {period === 'Custom' && (
                  <>
                    <input
                      type="date"
                      aria-label="From"
                      value={from}
                      max={to}
                      onChange={(e) => bounds([e.target.value, to])}
                    />
                    <input
                      type="date"
                      aria-label="To"
                      min={from}
                      value={to}
                      onChange={(e) => bounds([from, e.target.value])}
                    />
                  </>
                )}
              </div>
            )}
          </div>
          {screen === 'Dashboard' && can('owner') && (!available || !data.docs.length) && (
            <WorkspaceLinks go={go} />
          )}
          {!available && (screen === 'Dashboard' || posting || hasDocuments.includes(screen)) && (
            <p className="lock">
              Transaction posting is locked. An authorized operator must approve the opening balances and
              business settings before trading.
            </p>
          )}
          {screen === 'Dashboard' && quick.length > 0 && (
            <div className="inline quick">
              {quick.map(([k], i) => (
                <button className={!i ? 'primary' : ''} key={k} onClick={() => start(k)}>
                  <Icon name="plus" />
                  {titles[k]}
                </button>
              ))}
            </div>
          )}
          {error && !editor && <p role="alert">{error}</p>}
          {screen === 'Dashboard' ? content() : <section className="panel">{content()}</section>}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {photoSku && can('owner') && (
        <Modal title={'Product photo · ' + photoSku} close={() => setPhotoSku('')}>
          <ProductPhoto sku={photoSku} revision={photoRevision(photoSku)} inventory />
        </Modal>
      )}
      {selected && !editor && (
        <Modal large title={selected.name} close={() => select(undefined)}>
          <p>
            {[selected.kind, selected.phone, selected.profile.city, selected.profile.business]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p>
            {selected.profile.address} {selected.profile.email}
          </p>
          <p>{selected.profile.notes}</p>
          <div className="inline">
            {can(selected.kind === 'Supplier' ? 'purchase' : 'crm') && (
              <button onClick={() => start(selected.kind, { party: selected })}>Edit contact</button>
            )}
            {can('crm') && selected.kind !== 'Supplier' && (
              <button onClick={() => start('Activity', { party: selected })}>Log activity</button>
            )}
            {selected.kind === 'Lead' && can('crm') && (
              <>
                <button onClick={() => start('Stage', { party: selected })}>Change stage</button>
                <button onClick={() => start('Convert', { party: selected })}>Convert to customer</button>
              </>
            )}
            {selected.kind === 'Customer' && can('sales') && available && (
              <button onClick={() => start('Quote', { party: selected })}>Quotation</button>
            )}
            {selected.kind !== 'Lead' && can('finance') && (
              <>
                <button onClick={() => preview(statement(data, selected, from, to))}>Account statement</button>
                {available && (
                  <>
                    <button
                      onClick={() =>
                        start(selected.kind === 'Supplier' ? 'Payment' : 'Collection', { party: selected })
                      }
                    >
                      Record payment
                    </button>
                    {!data.docs.some((d) => d.party === selected.id) && (
                      <button onClick={() => start('Opening', { party: selected })}>Opening balance</button>
                    )}
                  </>
                )}
              </>
            )}
            {selected.profile.consent === 'on' && selected.profile.whatsapp && (
              <a
                target="_blank"
                rel="noreferrer"
                href={'https://wa.me/' + selected.profile.whatsapp.replace(/\D/g, '')}
              >
                WhatsApp ↗
              </a>
            )}
          </div>
          <details open>
            <summary>Documents</summary>
            {showDocs(data.docs.filter((d) => d.party === selected.id))}
          </details>
          <details>
            <summary>Profile &amp; activities</summary>
            {Object.entries(selected.profile)
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <p key={k}>
                  {k.startsWith('price/') ? k.slice(6) + ' per bag' : k} ·{' '}
                  {['limit', 'expected'].includes(k) || k.startsWith('price/') ? money(v) : v}
                </p>
              ))}
            {data.activities
              .filter((a) => a.party === selected.id)
              .map((a, i) => (
                <p key={i}>
                  {local(a.created)} · {a.note}
                </p>
              ))}
          </details>
        </Modal>
      )}
      {editor && (
        <Modal
          large={
            hasDocuments.includes(screen) ||
            ['Sale', 'Purchase', 'Quote', 'PO', 'Order', 'Receipt', 'Transfer', 'Adjustment'].includes(
              editor.kind
            )
          }
          title={
            editor.product || editor.party?.kind === editor.kind
              ? 'Edit ' + editor.kind.toLowerCase()
              : titles[editor.kind] || labels[editor.kind] || editor.kind
          }
          close={close}
        >
          {error && <p role="alert">{error}</p>}
          <EditorForm
            key={editor.kind}
            photoRevision={editor.product && photoRevision(editor.product.sku)}
            editor={editor}
            data={data}
            submit={save}
            busy={busy}
            quick={(cart) => {
              stash(cart)
              start('Customer')
            }}
          />
        </Modal>
      )}
    </div>
  )
}
