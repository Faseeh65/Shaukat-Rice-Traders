import { useState } from 'react'
import {
  amount,
  decimal,
  factor,
  fixed,
  kg,
  labels,
  lineValues,
  methods,
  money,
  rounded,
  stages,
  sum,
  type Cart,
  type CartRow,
  type Office,
  type Document,
  type Party,
} from '../../../web/office/books'
import { Field, type Command } from './controls'
import { ProductPhoto } from './product-photo'

const expenses = [
  'Salaries',
  'Transportation',
  'Fuel',
  'Electricity',
  'Rent',
  'Loading',
  'Unloading',
  'Packaging',
  'Maintenance',
  'Office expenses',
  'Miscellaneous',
]
const blank: CartRow = {
  sku: '',
  unit: 'bag',
  rate: '',
  qty: '1',
  discount: '0',
  site: 'Main',
  batch: 'General',
}
const base: Cart = {
  party: '',
  lines: [blank],
  discount: '0',
  charges: '0',
  memo: '',
  due: '',
  payments: [{ method: 'Cash', amount: '' }],
  tax: false,
}
export type Editor = {
  kind: string
  source?: Document
  party?: Party
  product?: Office['items'][number]
  held?: Office['holds'][number]
  member?: Office['members'][number]
}
export function EditorForm({
  photoRevision,
  data,
  editor,
  submit,
  busy,
  quick,
}: {
  data: Office
  editor: Editor
  photoRevision?: string
  submit: (command: Command, photo?: File) => Promise<void>
  busy: boolean
  quick: (cart: Cart) => void
}) {
  const { kind, source, party, held, member, product } = editor
  const existing = product ?? (party?.kind === kind ? party : undefined)
  const details = existing?.profile
  const asMoney = (n?: string) => (n ? decimal(BigInt(n)) : undefined)
  const business = data.config.business,
    can = (s: string) => data.rights.includes(s)
  const initial = source?.snapshot.lines.map((l) => ({
    sku: l.sku,
    unit: l.unit,
    qty: l.qty,
    rate: decimal(BigInt(l.rate)),
    discount: decimal(BigInt(l.discount)),
    site: l.site,
    batch: l.batch,
  }))
  const [cart, set] = useState<Cart>(
    held?.cart ?? { ...base, party: party?.id ?? source?.party ?? '', lines: initial ?? base.lines }
  )
  const [error, setError] = useState('')
  const [search, find] = useState('')
  const isSale = ['Sale', 'Quote', 'Order'].includes(kind)
  const hasLines =
    isSale ||
    ['PO', 'Receipt', 'Transfer', 'Loss', 'Adjustment', 'Sale return', 'Purchase return'].includes(kind) ||
    (kind === 'Purchase' && !source)
  const needsAmount = ['Collection', 'Payment', 'Refund', 'Recovery', 'Opening', 'Expense'].includes(kind)
  const [single, setSingle] = useState('')
  const pay = [
    'Expense',
    'Payment',
    'Collection',
    'Refund',
    'Recovery',
    'Sale',
    'Purchase',
    'Sale return',
    'Purchase return',
  ].includes(kind)
  const isSupplier = ['PO', 'Purchase', 'Payment', 'Recovery'].includes(kind)
  const people = data.parties.filter((p) => p.kind === (isSupplier ? 'Supplier' : 'Customer'))
  const contact = people.find((p) => p.id === cart.party)
  const priceLocked = isSale && !can('price')
  const isReturn = kind.endsWith(' return')
  const settings = kind === 'Settings'
  const manual = needsAmount || hasLines || !!source
  const canHold = kind === 'Sale' && !source && !held
  const [confirm, setConfirm] = useState(false)
  function change(values: Partial<Cart>) {
    set({ ...cart, ...values })
    setConfirm(false)
  }
  function price(r: CartRow, id = cart.party) {
    const p = data.items.find((i) => i.sku === r.sku)
    if (!p || !isSale) return r.rate
    const party = people.find((x) => x.id === id)
    const rate =
      party?.profile['price/' + r.sku] ?? (party?.profile.tier === 'Wholesale' ? p.wholesale : p.retail)
    return decimal(rounded(BigInt(rate) * factor(r.unit, p, business), BigInt(p.bag)))
  }
  function edit(i: number, values: Partial<CartRow>) {
    const rows = [...cart.lines],
      r = { ...rows[i], ...values }
    if (values.sku || values.unit) r.rate = price(r)
    rows[i] = r
    change({ lines: rows })
  }
  function add(sku: string) {
    const item = data.items.find((p) => p.sku === sku)
    if (!item) return
    const old = cart.lines.findIndex((l) => l.sku === sku)
    if (old >= 0) {
      edit(old, { qty: decimal(fixed(cart.lines[old].qty, 6) + 1000000n, 6) })
      find('')
      return
    }
    const stock = data.stock.find((s) => s.sku === sku && BigInt(s.grams) > 0n)
    const r = { ...blank, sku, site: stock?.site || 'Main', batch: stock?.batch || 'General', rate: '0' }
    r.rate = price(r)
    change({ lines: [...cart.lines.filter((l) => l.sku), r] })
    find('')
  }
  function lineTotal(r: CartRow) {
    const item = data.items.find((i) => i.sku === r.sku)
    if (!item) throw Error('Choose a product.')
    const partial = source && (isReturn || kind === 'Receipt')
    const value = lineValues(partial ? { ...r, discount: '0' } : r, item, business)
    if (!partial) return value.total
    const original = source.snapshot.lines.find((l) => l.sku === r.sku)!
    const previous = data.docs.filter((d) => d.source === source.ref && d.kind === kind)
    const used = sum(previous, (d) => BigInt(d.snapshot.lines.find((l) => l.sku === r.sku)?.grams ?? 0))
    if (used + value.grams > BigInt(original.grams)) throw Error('Quantity exceeds the unprocessed balance.')
    const allocated = (g: bigint) => rounded(BigInt(original.net) * g, BigInt(original.grams))
    return allocated(used + value.grams) - allocated(used)
  }
  function totals() {
    const sub = sum(hasLines ? cart.lines : [], lineTotal)
    const net = sub - fixed(cart.discount || '0')
    const tax = cart.tax ? rounded(net * BigInt(business.taxBps), 10000n) : 0n
    const total = needsAmount
      ? fixed(single || '0')
      : hasLines
        ? net + fixed(cart.charges || '0') + tax
        : BigInt(source?.total || 0)
    return { total, sub, tax, paid: sum(cart.payments, (p) => fixed(p.amount || '0')) }
  }
  let calc
  try {
    calc = totals()
  } catch {
    calc = null
  }
  const choices = data.items.filter((p) =>
    [p.name, p.sku, p.barcode, p.profile.variety].join(' ').toLowerCase().includes(search.toLowerCase())
  )
  const contactKind = ['Customer', 'Supplier', 'Lead'].includes(kind)
  const record = contactKind || settings || kind === 'Item'
  const fields =
    kind === 'Item'
      ? ['variety', 'brand', 'grade', 'category', 'location']
      : settings
        ? ['address', 'phone', 'ntn', 'strn', 'prefix', 'terms', 'footer', 'financialYear']
        : ['business', 'email', 'city', 'address', 'assignee', 'notes', 'tags', 'terms']
  function prepare(form: FormData): Command {
    const text = (name: string) => String(form.get(name) ?? '').trim()
    const paisa = (s: string) => fixed(s || '0').toString()
    const cmd: Command = {
      kind,
      party: cart.party,
      source: source?.ref,
      hold: held?.id,
      memo: text('memo'),
      due: text('due'),
    }
    if (record) {
      if (existing) cmd.revision = existing.revision
      cmd.name = text('name')
      const profile: Record<string, string> = Object.fromEntries(fields.map((f) => [f, text(f)]))
      if (contactKind) {
        cmd.phone = text('phone')
        Object.assign(profile, {
          tier: text('tier'),
          whatsapp: text('whatsapp'),
          consent: text('consent'),
          stage: details?.stage ?? 'New',
          source: text('origin') || details?.source || '',
          expected: kind === 'Lead' ? paisa(text('expected')) : details?.expected || '0',
          follow: text('follow'),
          limit: text('limit') ? paisa(text('limit')) : '',
        })
        if (kind === 'Customer' && can('price'))
          for (const item of data.items) {
            const key = 'price/' + item.sku
            if (text(key)) profile[key] = paisa(text(key))
          }
      }
      if (settings)
        Object.assign(profile, {
          name: text('name'),
          maund: fixed(text('maund'), 3).toString(),
          taxBps: paisa(text('tax')),
        })
      if (kind === 'Item')
        Object.assign(cmd, {
          sku: text('sku'),
          barcode: text('barcode'),
          bag: fixed(text('bag'), 3).toString(),
          minimum: fixed(text('minimum') || '0', 3).toString(),
          retail: paisa(text('retail')),
          wholesale: paisa(text('wholesale')),
        })
      cmd.profile = profile
    }
    if (kind === 'Member')
      Object.assign(cmd, {
        uid: text('uid'),
        name: text('name'),
        active: form.has('active'),
        rights: form.getAll('rights'),
      })
    if (kind === 'Stage') cmd.stage = text('stage')
    if (kind === 'Close') cmd.date = text('date')
    if (manual) {
      if (
        isReturn &&
        source &&
        [source.snapshot.charges, source.snapshot.tax, source.snapshot.discount].some((v) => BigInt(v) > 0n)
      )
        throw Error('This return requires manual review of tax, charges or invoice discounts.')
      const { total, paid } = totals()
      if (hasLines && (!cart.lines.length || new Set(cart.lines.map((r) => r.sku)).size !== cart.lines.length))
        throw Error('Use one line per product.')
      if (hasLines)
        cmd.lines = cart.lines.map((r) => ({
          ...r,
          rate: paisa(r.rate),
          discount: isReturn || kind === 'Receipt' ? '0' : paisa(r.discount),
        }))
      if (pay) {
        const payments = cart.payments.map((p) => ({ method: p.method, amount: fixed(p.amount || '0') }))
        let excess = paid - total
        if (excess > 0n) {
          if (kind !== 'Sale') throw Error('Payment exceeds the document amount.')
          for (const p of payments)
            if (p.method === 'Cash' && excess > 0n) {
              const take = p.amount > excess ? excess : p.amount
              p.amount -= take
              excess -= take
            }
          if (excess > 0n) throw Error('Change can only be given against cash.')
        }
        if (kind === 'Sale' && !cart.party && paid < total) throw Error('Choose a customer for credit sales.')
        if (needsAmount && paid !== total) throw Error('Payment splits must equal the voucher total.')
        cmd.payments = payments.filter((p) => p.amount > 0n).map((p) => ({ ...p, amount: p.amount.toString() }))
      }
      Object.assign(cmd, {
        amount: total.toString(),
        charges: paisa(cart.charges),
        discount: paisa(cart.discount),
        taxBps: cart.tax ? business.taxBps : '0',
        destination: text('destination'),
        category: text('category'),
      })
      if (['Sale', 'Purchase', 'Order', 'Quote', 'PO'].includes(kind) && total <= 0n)
        throw Error('Enter a positive total.')
    }
    return cmd
  }
  return (
    <form
      className="editor"
      onChange={() => setConfirm(false)}
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const form = new FormData(e.currentTarget)
          const command = prepare(form)
          setError('')
          if ((manual || kind === 'Close' || kind === 'Member') && !confirm) {
            setConfirm(true)
            return
          }
          const photo = kind === 'Item' && can('owner') ? form.get('photo') : null
          void submit(command, photo instanceof File && photo.size ? photo : undefined)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Check the entered values.')
        }
      }}
    >
      {source && (
        <p className="hint">
          Linked to {source.ref} · {source.snapshot.party.name || 'Walk-in'}
        </p>
      )}
      {kind === 'Item' && can('owner') && (
        <ProductPhoto sku={product?.sku} revision={photoRevision} inventory withProduct />
      )}
      <div className="fields">
        {record && (
          <>
            <Field
              label={settings ? 'Business name' : kind + ' name'}
              name="name"
              required
              value={settings ? business.name : existing?.name}
            />
            {fields.map((f) => (
              <Field
                key={f}
                label={['ntn', 'strn', 'sku'].includes(f) ? f.toUpperCase() : f[0].toUpperCase() + f.slice(1)}
                name={f}
                required={f === 'prefix'}
                value={settings ? business[f] : details?.[f]}
                type={f === 'email' ? 'email' : 'text'}
              />
            ))}
          </>
        )}
        {settings && (
          <>
            <Field
              label="Maund weight (kg)"
              name="maund"
              type="number"
              value={decimal(BigInt(business.maund), 3)}
              min="0.001"
              step=".001"
              required
            />
            <Field
              label="Configured sales tax (%)"
              name="tax"
              type="number"
              value={decimal(BigInt(business.taxBps || 0))}
              min="0"
              step=".01"
            />
          </>
        )}
        {kind === 'Item' && (
          <>
            {product ? (
              <>
                <label>
                  SKU
                  <input name="sku" readOnly value={product.sku} />
                </label>
                <label>
                  Bag weight (kg)
                  <input name="bag" readOnly value={decimal(BigInt(product.bag), 3)} />
                </label>
              </>
            ) : (
              <>
                <Field label="SKU" name="sku" required />
                <Field
                  label="Bag / sack weight (kg)"
                  name="bag"
                  type="number"
                  min="0.001"
                  step=".001"
                  required
                />
              </>
            )}
            <Field label="Barcode" name="barcode" value={product?.barcode ?? undefined} />
            <Field
              label="Reorder level (kg)"
              name="minimum"
              type="number"
              min="0"
              step=".001"
              value={product ? decimal(BigInt(product.minimum), 3) : undefined}
            />
            {['Retail', 'Wholesale'].map((x) => (
              <Field
                key={x}
                label={x + ' per bag (PKR)'}
                name={x.toLowerCase()}
                type="number"
                min=".01"
                step=".01"
                required
                value={asMoney(x === 'Retail' ? product?.retail : product?.wholesale)}
              />
            ))}
          </>
        )}
        {contactKind && (
          <>
            <Field label="Phone" name="phone" type="tel" value={party?.phone} />
            <Field label="WhatsApp (international)" name="whatsapp" value={details?.whatsapp} />
            <label>
              <input type="checkbox" name="consent" defaultChecked={details?.consent === 'on'} /> WhatsApp
              consent recorded
            </label>
            <Field label="Category" name="tier" options={['Retail', 'Wholesale']} value={details?.tier} />
            <Field label="Next follow-up" name="follow" type="date" value={details?.follow} />
            {kind === 'Customer' && can('price') && data.items.length > 0 && (
              <details>
                <summary>Agreed prices per bag</summary>
                <small>Leave blank to use the customer’s price tier.</small>
                {data.items.map((i) => (
                  <Field
                    key={i.sku}
                    label={i.sku + ' (PKR)'}
                    name={'price/' + i.sku}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={asMoney(details?.['price/' + i.sku])}
                  />
                ))}
              </details>
            )}
            <Field
              label="Credit limit (PKR)"
              name="limit"
              min="0"
              step=".01"
              type="number"
              value={asMoney(details?.limit)}
            />
            {kind === 'Lead' && (
              <>
                <Field label="Lead source" name="origin" value={details?.source} />
                <Field
                  label="Expected deal (PKR)"
                  name="expected"
                  type="number"
                  step=".01"
                  min="0"
                  value={asMoney(details?.expected)}
                />
              </>
            )}
          </>
        )}
        {kind === 'Stage' && (
          <Field label="Sales stage" name="stage" options={stages} value={party?.profile.stage} />
        )}
        {kind === 'Close' && <Field label="Lock posting through" name="date" type="date" required />}
        {kind === 'Member' && (
          <>
            <Field label="Employee name" name="name" required value={member?.name} />
            <Field label="Supabase user UID" name="uid" required value={member?.uid} />
            {[
              'active',
              'sales',
              'purchase',
              'stock',
              'crm',
              'finance',
              'price',
              'discount',
              'refund',
              'cost',
              'profit',
              'print',
              'export',
            ].map((key) => (
              <label key={key}>
                <input
                  name={key === 'active' ? key : 'rights'}
                  type="checkbox"
                  value={key}
                  defaultChecked={
                    key === 'active' ? (member?.active ?? true) : member?.permissions.includes(key)
                  }
                />{' '}
                {key}
              </label>
            ))}
          </>
        )}
        {!source && !party && (isSale || isSupplier || ['Collection', 'Refund'].includes(kind)) && (
          <label>
            {isSupplier ? 'Supplier' : 'Customer'}
            <select
              required={isSupplier || !isSale}
              value={cart.party}
              onChange={(e) =>
                change({
                  party: e.target.value,
                  lines: cart.lines.map((r) => ({ ...r, rate: price(r, e.target.value) })),
                })
              }
            >
              <option value="">{isSale ? 'Walk-in customer' : 'Choose contact'}</option>
              {people.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                  {p.phone ? ' · ' + p.phone : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {canHold && can('crm') && (
          <button type="button" onClick={() => quick(cart)}>
            + New customer
          </button>
        )}
        {isSale && contact && (
          <span className="hint">
            {contact.profile.tier} pricing
            {cart.lines.some((line) => contact.profile['price/' + line.sku]) ? ' · Agreed rate applied' : ''}
          </span>
        )}
        {kind === 'Transfer' && <Field name="destination" label="Destination warehouse" required />}
        {kind === 'Expense' && <Field name="category" label="Expense category" options={expenses} />}
        {needsAmount && (
          <label>
            Amount (PKR)
            <input
              type="number"
              step=".01"
              min=".01"
              required
              value={single}
              onChange={(e) => setSingle(e.target.value)}
            />
          </label>
        )}
      </div>
      {hasLines && (
        <>
          {!source && (
            <div className="picker">
              <input
                placeholder="Find rice by name, variety, SKU or barcode"
                aria-label="Product search"
                value={search}
                onChange={(e) => find(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    const first = choices.find((i) => i.sku === search || i.barcode === search) ?? choices[0]
                    if (first) add(first.sku)
                  }
                }}
              />
              <div className="inline">
                {choices.slice(0, 5).map((i) => (
                  <button key={i.sku} type="button" onClick={() => add(i.sku)}>
                    {i.name} · {kg(i.bag)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {cart.lines.map((r, i) => {
            const item = data.items.find((p) => p.sku === r.sku)
            const stock = data.stock.find((s) => s.sku === r.sku && s.batch === r.batch && s.site === r.site)
            let net = '—'
            try {
              if (item) net = money(lineTotal(r))
            } catch {
              net = 'Check line'
            }
            return (
              <div className="line" key={i}>
                <label>
                  Product
                  <select
                    disabled={!!source}
                    required
                    value={r.sku}
                    onChange={(e) => edit(i, { sku: e.target.value })}
                  >
                    <option value="">Choose rice</option>
                    {data.items.map((p) => (
                      <option key={p.sku} value={p.sku}>
                        {p.name} · {p.sku}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity
                  <input
                    type="number"
                    min=".000001"
                    step=".000001"
                    required
                    value={r.qty}
                    onChange={(e) => edit(i, { qty: e.target.value })}
                  />
                </label>
                <label>
                  Unit
                  <select
                    disabled={!!source}
                    value={r.unit}
                    onChange={(e) => edit(i, { unit: e.target.value })}
                  >
                    {['bag', 'sack', 'kg', 'g', 'ton', 'maund'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                {!['Loss', 'Transfer'].includes(kind) && (
                  <label>
                    Rate (PKR)
                    <input
                      type="number"
                      required
                      readOnly={priceLocked || isReturn || kind === 'Receipt'}
                      step=".01"
                      min="0"
                      value={r.rate}
                      onChange={(e) => edit(i, { rate: e.target.value })}
                    />
                  </label>
                )}
                {can('discount') && !source && (isSale || kind === 'Purchase') && (
                  <label>
                    Discount
                    <input
                      type="number"
                      min="0"
                      step=".01"
                      value={r.discount}
                      onChange={(e) => edit(i, { discount: e.target.value })}
                    />
                  </label>
                )}
                <strong>{net}</strong>
                <label>
                  Warehouse
                  <input
                    required
                    readOnly={isReturn}
                    value={r.site}
                    list="sites"
                    onChange={(e) => edit(i, { site: e.target.value })}
                  />
                </label>
                <label>
                  Batch
                  <input
                    required
                    readOnly={isReturn}
                    list="lots"
                    value={r.batch}
                    onChange={(e) => edit(i, { batch: e.target.value })}
                  />
                </label>
                <small>{kg(stock?.grams ?? 0)} on hand</small>
                <button
                  type="button"
                  disabled={cart.lines.length === 1}
                  onClick={() => change({ lines: cart.lines.filter((_, n) => n !== i) })}
                >
                  Remove
                </button>
              </div>
            )
          })}
          <datalist id="sites">
            {[...new Set(data.stock.map((s) => s.site))].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
          <datalist id="lots">
            {[...new Set(data.stock.map((s) => s.batch))].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
          {(isSale || kind === 'Purchase') && (
            <div className="fields">
              {isSale && can('discount') && (
                <label>
                  Invoice discount
                  <input
                    type="number"
                    step=".01"
                    min="0"
                    value={cart.discount}
                    onChange={(e) => change({ discount: e.target.value })}
                  />
                </label>
              )}
              <label>
                Delivery, loading &amp; extras
                <input
                  type="number"
                  step=".01"
                  min="0"
                  value={cart.charges}
                  onChange={(e) => change({ charges: e.target.value })}
                />
              </label>
              {isSale && BigInt(business.taxBps || 0) > 0n && (
                <label>
                  <input
                    type="checkbox"
                    checked={cart.tax}
                    onChange={(e) => change({ tax: e.target.checked })}
                  />{' '}
                  Apply {amount(business.taxBps)}% tax
                </label>
              )}
            </div>
          )}
        </>
      )}
      {pay && (
        <fieldset>
          <legend>Payment breakdown</legend>
          {cart.payments.map((p, i) => (
            <div className="inline" key={i}>
              <select
                aria-label="Payment method"
                value={p.method}
                onChange={(e) =>
                  change({
                    payments: cart.payments.map((v, j) => (j === i ? { ...p, method: e.target.value } : v)),
                  })
                }
              >
                {methods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <input
                aria-label="Paid amount"
                placeholder="0.00"
                type="number"
                step=".01"
                min="0"
                value={p.amount}
                onChange={(e) =>
                  change({
                    payments: cart.payments.map((v, j) => (j === i ? { ...p, amount: e.target.value } : v)),
                  })
                }
              />
              {i === 0 ? (
                <button
                  type="button"
                  disabled={!calc}
                  onClick={() => change({ payments: [{ method: p.method, amount: decimal(calc!.total) }] })}
                >
                  Pay in full
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => change({ payments: cart.payments.filter((_, j) => i !== j) })}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={cart.payments.length >= 4}
            onClick={() => change({ payments: [...cart.payments, { method: 'Bank', amount: '' }] })}
          >
            + Split payment
          </button>
          <small>Record funds already exchanged. No transfer will be sent.</small>
        </fieldset>
      )}
      {(manual || kind === 'Activity') && (
        <div className="fields">
          {['Sale', 'Order', 'Quote', 'Purchase', 'PO', 'Activity'].includes(kind) && (
            <label>
              {kind === 'Activity' ? 'Follow-up date' : 'Due date'}
              <input
                type="date"
                name="due"
                value={cart.due}
                onChange={(e) => change({ due: e.target.value })}
              />
            </label>
          )}
          <label>
            Notes
            <input
              name="memo"
              required={['Loss', 'Adjustment', 'Reverse', 'Cancel', 'Activity'].includes(kind)}
              value={cart.memo}
              onChange={(e) => change({ memo: e.target.value })}
            />
          </label>
        </div>
      )}
      {manual && calc && (
        <div className="totals">
          <strong>Total {money(calc.total)}</strong>
          {pay && (
            <>
              <span>Paid {money(calc.paid)}</span>
              <span>
                {calc.paid > calc.total
                  ? 'Change ' + money(calc.paid - calc.total)
                  : 'Remaining ' + money(calc.total - calc.paid)}
              </span>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirm && (
        <p className="hint">Confirm the details above. This action will be recorded in the audit log.</p>
      )}
      <div className="inline end">
        {canHold && (
          <button type="button" disabled={busy} onClick={() => submit({ kind: 'Hold', cart })}>
            Hold sale
          </button>
        )}
        <button className="primary" disabled={busy}>
          {busy
            ? 'Saving…'
            : confirm
              ? 'Confirm and save'
              : manual
                ? 'Review ' + (labels[kind] || kind).toLowerCase()
                : 'Save'}
        </button>
      </div>
    </form>
  )
}
