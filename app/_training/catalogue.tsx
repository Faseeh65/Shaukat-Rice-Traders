import { Fragment } from 'react'
import type { Row, View } from '../model'
import { Hidden } from '../shell'
import { Field, Form, Pools, Select } from './forms'

function Profile({ v, item }: { v: View; item: Row }) {
  const profile = v.profiles[String(item.product)]
  return (
    <>
      <div className="catalogue-heading">
        {profile?.asset && <img src={'/photo/' + profile.asset} width="64" height="64" alt="" />}
        <h3>{item.name}</h3>
      </div>
      <details>
        <summary>Product photo &amp; cooking guide</summary>
        <form action="/admin/profile" method="post" encType="multipart/form-data" className="settings">
          <Hidden fields={{ csrf: v.csrf, product: item.product, revision: profile?.revision ?? 0 }} />
          <label>
            Product description
            <textarea
              name="description"
              maxLength={450}
              rows={3}
              required
              defaultValue={profile?.description ?? ''}
            />
          </label>
          <label>
            Cooking tip
            <textarea name="tip" maxLength={300} rows={3} required defaultValue={profile?.tip ?? ''} />
          </label>
          <Select name="dish" label="Best for" values={v.dishes} value={profile?.dish} />
          <label>
            Photo
            <select name="action">
              <option value="keep">Keep</option>
              <option value="replace">Replace</option>
              <option value="remove">Remove</option>
            </select>
          </label>
          <label>
            Approved demo photo (JPEG, PNG, WebP under 4 MB)
            <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
          </label>
          <button>Save product presentation</button>
        </form>
      </details>
    </>
  )
}
function PackEditor({ v, item: i }: { v: View; item: Row }) {
  const fields = { sku: i.sku, revision: i.revision }
  return (
    <details className="offer-editor" id={'offer-' + i.sku} open={v.edit === i.sku}>
      <summary>
        {i.name} · {i.pack || 'Pack needed'} · {i.published ? 'Listed' : 'Draft'} ·{' '}
        {i.price ? v.currency + ' ' + i.price : 'No price'}
      </summary>
      <p>
        SKU {i.sku}
        {!!i.units && ' · ' + i.units + ' units from pool ' + i.pool}
      </p>
      {i.published ? (
        <a href={'/rice/' + i.product + '?option=' + i.sku}>View selected pack</a>
      ) : (
        <Form v={v} fields={fields} action="configure" label="Save pack">
          <Field name="name" label="Name" value={i.name} />
          <Field name="pack" label="Pack label" value={i.pack} />
          <Pools v={v} value={i.pool} />
          <Field name="units" label="Units per pack" type="number" value={i.units} />
        </Form>
      )}
      <Form
        v={v}
        fields={fields}
        action="/admin/price?view=catalogue"
        label="Save price"
        reason="Price reason"
      >
        <Field name="value" type="number" max={100000000} label={'Unit price in ' + v.currency} />
      </Form>
      {!!i.price && !!i.pack && (
        <Form
          v={v}
          fields={{ ...fields, value: i.published ? 0 : 1 }}
          action="/admin/publish?view=catalogue"
          label={i.published ? 'Withdraw pack' : 'Publish pack in test store'}
          reason="Reason"
        />
      )}
      {!!i.pack && (
        <Form v={v} action="variant" label="Create pack draft" fields={fields}>
          <Field name="pack" label="Additional pack label" />
          <Pools v={v} />
          <Field name="units" type="number" label="Units per pack" />
        </Form>
      )}
      <Form v={v} fields={fields} action="archive" label="Archive pack" reason="Archive reason" />
    </details>
  )
}
export function Catalogue({ v }: { v: View }) {
  return (
    <>
      <form>
        <label>
          Find an offer
          <input name="q" type="search" defaultValue={v.q} />
        </label>
        <button>Search</button>
        <a href="/admin/catalogue">Clear</a>
      </form>
      <Form v={v} action="draft" label="Create draft">
        <Field name="name" label="Test product name" />
      </Form>
      <p>
        Set the pack and stock units, then enter one price for retail and wholesale. Publish each pack
        separately.
      </p>
      {v.items.map((i, index) => (
        <Fragment key={i.sku}>
          {v.items.findIndex((p) => p.product === i.product) === index && <Profile v={v} item={i} />}
          <PackEditor v={v} item={i} />
        </Fragment>
      ))}
      {!v.items.length && <p>No matching offers.</p>}
      <details>
        <summary>Bulk price update</summary>
        <p>
          Paste up to 50 CSV rows with the header <code>sku,price</code>. Use whole {v.currency} amounts. A
          preview expires after ten minutes.
        </p>
        <Form v={v} action="/admin/prices/preview" label="Review prices" reason="Reason">
          <label>
            Price CSV
            <textarea name="prices" required maxLength={4096} rows={5} />
          </label>
        </Form>
      </details>
      <h2 id="delivery">Delivery rules</h2>
      {[...v.rules, null].map((r, index) => (
        <Form
          v={v}
          key={index}
          action="coverage"
          label={r ? 'Update rule' : 'Add test area'}
          fields={{ revision: r?.revision ?? 0 }}
        >
          {r ? (
            <>
              <strong>{r.area}</strong>
              <Hidden fields={{ area: r.area }} />
            </>
          ) : (
            <Field name="area" label="New test area" />
          )}
          <Field name="fee" label="Fee" type="number" value={r?.fee} min={0} />
          <Field name="terms" label="Test terms" value={r?.terms} />
          <label>
            COD
            <select name="enabled" defaultValue={r?.enabled ?? 0}>
              <option value="0">Disabled</option>
              <option value="1">Enabled</option>
            </select>
          </label>
        </Form>
      ))}
    </>
  )
}
