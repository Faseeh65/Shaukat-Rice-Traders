import { useState } from 'react'
import type { Office } from '../../../web/office/books'
import type { Submit } from './controls'
import { money } from '../../../web/shop'
import { guides } from '../../public-site'

const fields = [
  ['phone', 'Public phone (7–15 digits, optional +)'],
  ['email', 'Public email'],
  ['whatsapp', 'WhatsApp with country code (digits)'],
  ['hours', 'Opening hours'],
  ['location', 'Public location'],
  ['area', 'Service area'],
  ['fee', 'Flat fee per order (PKR)'],
  ['limitKg', 'Maximum weight (kg)'],
  ['delivery', 'Delivery notes, timing and pickup'],
  ['returns', 'Returns, eligibility and refund process'],
  ['terms', 'Approved terms and effective date'],
  ['privacy', 'Retention, data requests and effective date'],
]
export function ShopManager({
  screen,
  data,
  save,
  busy,
}: {
  screen: string
  data: Office
  save: Submit
  busy: boolean
}) {
  const [original] = useState(data.web)
  const [sku, select] = useState('')
  if (!original)
    return <p>Website controls require the new web migration. Existing shop settings are unchanged.</p>
  if (screen === 'Storefront orders')
    return (
      <div className="procedure-list">
        <p>
          {original.sandbox ? 'Local test orders only. No charge or delivery.' : 'Online checkout is closed.'}
        </p>
        {data.purchases?.map((order) => (
          <section key={order.ref}>
            <h2>{order.ref}</h2>
            <p>
              {order.details.name} · {order.details.phone} · {order.details.address} · {order.details.area}
            </p>
            {order.lines.map((i) => (
              <p key={i.sku}>
                {i.qty} × {i.sku} · {i.pack} · {money(i.qty * i.price)}
              </p>
            ))}
            <strong>
              {money(order.total)} incl. {money(order.fee)} delivery · {order.status}
            </strong>
          </section>
        ))}
      </div>
    )
  if (screen === 'Enquiry inbox')
    return (
      <div className="procedure-list">
        <p>Latest 200 messages · Owner access only. Enquiries do not create orders.</p>
        {!data.inbox?.length && <p>No website enquiries yet.</p>}
        {data.inbox?.map(({ message: m, id, created }) => (
          <section key={id}>
            <h2>
              {m.topic} · {m.name}
            </h2>
            <small>
              {new Date(created * 1000).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })} PKT · {id}
            </small>
            <p>{m.reply}</p>{m.reference&&<p>Order reference · {m.reference}</p>}
            <p>{[m.business, m.city, m.rice, m.quantity, m.frequency].filter(Boolean).join(' · ')}</p>
            <p>{m.message}</p>
          </section>
        ))}
      </div>
    )
  const product = screen === 'Pack guidance'
  const { info, products, revision } = original
  const stale = revision !== data.web?.revision
  return (
    <form
      method="post"
      action="/admin/office"
      className="workspace-settings"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const profile = Object.fromEntries([...form].map(([k, v]) => [k, String(v).trim()]))
        if (!product && !!profile.area !== !!profile.fee) {
          window.alert('Enter both area and fee, or clear both.')
          return
        }
        if (!window.confirm('Publish these public details?')) return
        void save({
          kind: product ? 'WebProduct' : 'WebSettings',
          revision,
          profile,
          ...(product ? { sku } : {}),
        })
      }}
    >
      {product ? (
        <>
          <h2>Match packs to dishes</h2>
          <p>
            Copy a SKU from Product catalogue. Give sizes of the same variety an identical group code. Leave it
            blank for an independent pack.
          </p>
          <label>
            Pack SKU
            <input required value={sku} list="skus" onChange={(e) => select(e.target.value)} maxLength={48} />
          </label>
          <datalist id="skus">
            {Array.from(new Set([...data.items.map((i) => i.sku), ...Object.keys(products)])).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
          <div key={sku}>
            <label>
              Best dish
              <select name="dish" defaultValue={products[sku]?.dish || ''}>
                <option value="">Use catalogue</option>
                {guides.map(([d]) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              Group code
              <input name="group" defaultValue={products[sku]?.group} maxLength={48} />
            </label>
            <label>
              Verified grain and cooking notes
              <textarea name="description" rows={4} defaultValue={products[sku]?.description} maxLength={700} />
            </label>
          </div>
        </>
      ) : (
        <>
          <h2>Public details and service area</h2>
          <p>
            Only publish verified information. Leave unknown fields blank. This does not enable live checkout.
          </p>
          {fields.map(([id, title], i) => (
            <label key={id}>
              {title}
              {i < 8 ? (
                <input
                  name={id}
                  defaultValue={info[id]}
                  type={id === 'email' ? 'email' : ['fee', 'limitKg'].includes(id) ? 'number' : 'text'}
                  min={id === 'limitKg' ? 1 : 0}
                  maxLength={150}
                />
              ) : (
                <textarea name={id} rows={5} defaultValue={info[id]} maxLength={3500} />
              )}
            </label>
          ))}
          <label>
            Enquiry forms
            <select name="inbox" defaultValue={info.inbox || ''}>
              <option value="">Closed</option>
              <option value="open">Accept into owner inbox</option>
            </select>
          </label>
          <p>Both forms require a configured private server connection. No email or message is sent.</p>
        </>
      )}
      {stale && <p role="alert">Settings changed. Save your draft separately and reload.</p>}
      <button className="primary" disabled={stale || busy}>
        Publish details
      </button>
    </form>
  )
}
