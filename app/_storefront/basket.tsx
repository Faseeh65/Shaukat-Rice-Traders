'use client'
import { useState, useEffect, useRef, type FormEvent } from 'react'
import {
  type Item,
  type Line,
  type Receipt,
  type Info,
  type Pack,
  money,
  grams,
  delivery,
} from '../../web/shop'

const key = 'rice.bag.v1'
export function read(): Item[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    if (
      Array.isArray(data) &&
      data.length <= 50 &&
      data.every((i) => typeof i?.sku === 'string' && Number.isInteger(i.qty) && i.qty > 0 && i.qty <= 99)
    )
      return data
  } catch {}
  return []
}
function count(items: Item[]) {
  const b = document.querySelector('.bag b')
  if (b) b.textContent = String(items.reduce((n, i) => n + i.qty, 0))
}
export function write(items: Item[]) {
  localStorage.setItem(key, JSON.stringify(items))
  count(items)
  window.dispatchEvent(new Event('bag'))
}
export function BagSync() {
  useEffect(() => {
    function refresh() {
      count(read())
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  return null
}
export function Add({ pack, qty }: { pack: Pack; qty: number }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, say] = useState('')
  function add() {
    try {
      const items = read()
      const found = items.find((i) => i.sku === pack.sku)
      if (!Number.isInteger(qty) || qty < 1 || qty + (found?.qty || 0) > 99 || (!found && items.length >= 50)) {
        say('Choose 1–99 packs per size, up to 50 sizes.')
        return
      }
      if (qty + (found?.qty || 0) > (pack.capacity ?? 99)) {
        say('There aren’t enough packs for that quantity. Check your cart or request supply.')
        return
      }
      if (found) found.qty += qty
      else items.push({ sku: pack.sku, qty })
      write(items)
      say('')
      dialog.current?.showModal()
    } catch {
      say('Enable browser storage to keep your cart.')
    }
  }
  return (
    <>
      <button type="button" className="button" onClick={add}>
        Add to cart
      </button>
      {message && <p role="alert">{message}</p>}
      <dialog className="panel" ref={dialog} aria-label="Added to cart">
        <h2>Added to cart</h2>
        <p role="status">
          Added subtotal · {qty} × {pack.name} · {pack.pack} · {money(qty * pack.price)}
        </p>
        <div className="cluster">
          <a className="button" href="/checkout">
            Checkout
          </a>
          <a href="/cart">View cart</a>
          <button onClick={() => dialog.current?.close()}>Continue shopping</button>
        </div>
      </dialog>
    </>
  )
}
export function useDraft(id: string) {
  const [messages, mark] = useState<Info>({})
  function validate(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
    mark((prev) => ({ ...prev, [el.name]: el.validationMessage }))
  }
  function feedback(name: string) {
    return messages[name] ? (
      <span className="field-error" id={name + '-error'} role="alert">
        {messages[name]}
      </span>
    ) : null
  }
  const [values, set] = useState<Info>({})
  useEffect(() => {
    try {
      set(JSON.parse(sessionStorage.getItem(id) || '{}'))
    } catch {}
  }, [id])
  function update(next: Info) {
    set(next)
    try {
      sessionStorage.setItem(id, JSON.stringify(next))
    } catch {}
  }
  function field(name: string) {
    return {
      name,
      value: values[name] || '',
      'aria-invalid': messages[name] ? true : undefined,
      'aria-describedby': messages[name] ? name + '-error' : undefined,
      onInvalid: (e: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        validate(e.currentTarget),
      onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        validate(e.currentTarget),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        if (messages[name]) validate(e.currentTarget)
        update({ ...values, [name]: e.target.value })
      },
    }
  }
  return { values, update, field, feedback }
}
export async function send(body: object) {
  try {
    const res = await fetch('/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(11000),
    })
    const data = await res.json()
    return res.ok && data.ref ? data : { error: data.error || 'retry' }
  } catch {
    return { error: 'retry' }
  }
}
export const errors: Info = {
  invalid: 'Check the entered details and try again.',
  expired: 'Your session expired. Reload this page before trying again.',
  limit: 'Too many messages. Please wait before retrying.',
  closed: 'This service is currently closed.',
  stock: 'The requested stock is no longer available. Update your cart.',
  changed: 'A pack or delivery cost changed. Reload and review the latest totals.',
  retry: 'Receipt could not be verified. Retry to check the original request.',
}
function Totals({ lines, fee }: { lines: Line[]; fee: number | null }) {
  const count = lines.reduce((n, l) => n + l.qty, 0)
  const subtotal = lines.reduce((n, l) => n + l.price * l.qty, 0)
  return (
    <div className="totals">
      <p>
        {count} {count === 1 ? 'pack' : 'packs'} · {lines.reduce((n, l) => n + grams(l.pack) * l.qty, 0) / 1000}{' '}
        kg
      </p>
      <p>
        Subtotal <b>{money(subtotal)}</b>
      </p>
      <p>
        Delivery <b>{fee === null ? 'Check area at checkout' : money(fee)}</b>
      </p>
      <p>
        Total <b>{fee === null ? 'Pending delivery' : money(subtotal + fee)}</b>
      </p>
    </div>
  )
}
export function Confirmation() {
  const [receipt, show] = useState<Receipt>()
  const [status, say] = useState('Checking your order…')
  useEffect(() => {
    let attempt: string | null
    try {
      attempt = sessionStorage.getItem('lastOrder')
    } catch {
      say('Enable session storage to view this order.')
      return
    }
    if (!attempt) {
      say('No recent order in this browser.')
      return
    }
    void send({ mode: 'lookup', attempt }).then((r) =>
      r.ref ? show(r) : say('Order details unavailable. Reload to check again or contact us.')
    )
  }, [])
  return (
    <>
      <h1>Order confirmation</h1>
      {receipt ? (
        <div className="sheet">
          <h2>Order saved</h2>
          <p>Reference {receipt.ref}</p>
          <p>{receipt.status}</p>
          {receipt.lines.map((l) => (
            <p key={l.sku}>
              {l.qty} × {l.name} · {l.pack} · {money(l.qty * l.price)}
            </p>
          ))}
          <Totals lines={receipt.lines} fee={receipt.fee} />
          <p>
            {receipt.details.area} · {receipt.details.address}
          </p>
          <p>This test is complete. No payment or delivery will take place.</p>
        </div>
      ) : (
        <p role="status">{status}</p>
      )}
      <a href="/contact">Order help</a>
    </>
  )
}
export function Area({ info, weight = 0 }: { info: Info; weight?: number }) {
  const [area, change] = useState('')
  const fee = delivery(info, area, weight)
  if (!info.area) return <a href="/delivery">View delivery information</a>
  return (
    <div>
      <label>
        Check area
        <input value={area} onChange={(e) => change(e.target.value)} autoComplete="address-level2" />
      </label>
      <p role="status">
        {area
          ? fee === null
            ? 'Delivery unavailable for this area or weight.'
            : money(fee) + ' delivery'
          : 'Service area · ' + info.area}
      </p>
    </div>
  )
}
export function Basket({ packs, info, checkout }: { packs: Pack[]; info: Info; checkout: boolean }) {
  const [items, set] = useState<Item[]>()
  const { field, values, feedback } = useDraft('guestDraft')
  const [issue, fail] = useState('')
  const [busy, wait] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    function refresh() {
      set(read())
    }
    refresh()
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  const lines: Line[] = []
  const rows = items?.map((i) => {
    const pack = packs.find((p) => p.sku === i.sku)
    if (pack?.available) lines.push({ ...i, price: pack.price, pack: pack.pack, name: pack.name })
    return { i, pack }
  })
  function change(sku: string, qty: number) {
    const next = items!.map((i) => (i.sku === sku ? { sku, qty } : i)).filter((i) => i.qty)
    write(next)
    set(next)
    fail('')
  }
  const weight = lines.reduce((n, l) => n + l.qty * grams(l.pack), 0)
  const fee = delivery(info, values.area || '', weight)
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0) + (fee || 0)
  const ready = items && lines.length === items.length
  async function place(e: FormEvent) {
    e.preventDefault()
    if (lock.current || fee === null || !ready) return
    lock.current = true
    wait(true)
    fail('')
    try {
      const pending = sessionStorage.getItem('pendingOrder')
      const attempt = pending || crypto.randomUUID()
      sessionStorage.setItem('pendingOrder', attempt)
      let result = pending ? await send({ mode: 'lookup', attempt }) : { error: 'missing' }
      if (result.error === 'missing') {
        if (JSON.stringify(items) !== JSON.stringify(read())) {
          set(read())
          fail('Cart changed. Review the new total.')
          return
        }
        result = await send({
          mode: 'order',
          attempt,
          details: { ...values, payment: 'offline' },
          lines,
          total,
          fee,
        })
        if (result.error === 'retry') {
          const found = await send({ mode: 'lookup', attempt })
          if (found.ref) result = found
        }
      }
      if (!result.ref) {
        fail(errors[result.error] || errors.retry)
        return
      }
      sessionStorage.setItem('lastOrder', attempt)
      sessionStorage.removeItem('pendingOrder')
      sessionStorage.removeItem('guestDraft')
      const bought: Line[] = result.lines
      write(
        read()
          .map((i) => ({ ...i, qty: i.qty - (bought.find((l) => l.sku === i.sku)?.qty || 0) }))
          .filter((i) => i.qty > 0)
      )
      location.replace('/confirmation')
    } catch {
      fail(errors.retry)
    } finally {
      wait(false)
      lock.current = false
    }
  }
  return (
    <>
      <h1>{checkout ? 'Guest checkout' : 'Your cart'}</h1>
      {!items ? (
        <p>Loading your cart…</p>
      ) : !items.length ? (
        <>
          <p>Your cart is empty.</p>
          <a className="button" href="/shop">
            Shop rice
          </a>
        </>
      ) : (
        <div className="spread">
          <div className="sheet">
            {rows?.map(({ i, pack }) => (
              <div className="cart-line" key={i.sku}>
                <img src="/static/rice-580.webp" alt="Rice in a bowl" width="76" height="76" />
                <div>
                  <strong>{pack?.name || i.sku}</strong> · {pack?.pack}
                  <p>
                    {pack?.available
                      ? i.qty + ' × ' + money(pack.price) + ' · ' + money(pack.price * i.qty)
                      : 'Pack unavailable. Remove it to continue.'}
                  </p>
                  {!checkout && (
                    <div className="cluster">
                      <button
                        aria-label={'Decrease ' + i.sku}
                        disabled={i.qty <= 1}
                        onClick={() => change(i.sku, i.qty - 1)}
                      >
                        −
                      </button>
                      {i.qty}
                      <button
                        aria-label={'Increase ' + i.sku}
                        disabled={i.qty >= Math.min(99, pack?.capacity ?? 99)}
                        onClick={() => change(i.sku, i.qty + 1)}
                      >
                        +
                      </button>
                      <button onClick={() => change(i.sku, 0)}>Remove</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {checkout ? <a href="/cart">Edit cart</a> : <a href="/shop">Continue shopping</a>}
          </div>
          {ready ? (
            <div className="sheet">
              {checkout ? (
                <form method="post" action="/guest" onSubmit={place}>
                  <h2>Guest details</h2>
                  <label>
                    Service area
                    <input {...field('area')} required autoComplete="address-level2" placeholder={info.area} />
                    {feedback('area')}
                  </label>
                  {values.area && fee === null && (
                    <p role="alert">
                      Delivery unavailable for this area or weight.{' '}
                      <a href="/wholesale">Ask about trade supply</a>
                    </p>
                  )}
                  <label>
                    Full name
                    <input {...field('name')} required minLength={2} maxLength={100} autoComplete="name" />
                    {feedback('name')}
                  </label>
                  <label>
                    Phone
                    <input
                      {...field('phone')}
                      type="tel"
                      required
                      autoComplete="tel"
                      pattern="[+]?[0-9]{7,15}"
                      title="7 to 15 digits"
                    />
                    {feedback('phone')}
                  </label>

                  <label>
                    Delivery address
                    <textarea
                      {...field('address')}
                      required
                      minLength={6}
                      maxLength={300}
                      autoComplete="street-address"
                    />
                    {feedback('address')}
                  </label>
                  <p>Offline test payment · No charge</p>
                  <p>Other charges · PKR 0</p>
                  <Totals lines={lines} fee={fee} />
                  <p>
                    Review <a href="/terms">terms</a>, <a href="/returns">returns</a> and{' '}
                    <a href="/privacy">privacy</a> before ordering.
                  </p>
                  {issue && (
                    <p role="alert">
                      {issue} <a href="/checkout">Reload checkout</a>
                    </p>
                  )}
                  <button className="button" disabled={busy || fee === null}>
                    {busy
                      ? 'Checking order…'
                      : fee === null
                        ? 'Check delivery first'
                        : 'Place order · ' + money(total)}
                  </button>
                </form>
              ) : (
                <div aria-live="polite">
                  <Totals lines={lines} fee={fee} />
                  <a href="/checkout" className="button">
                    Checkout
                  </a>
                </div>
              )}
            </div>
          ) : (
            <a href="/cart">Review unavailable packs</a>
          )}
        </div>
      )}
    </>
  )
}
