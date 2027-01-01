import { useState } from 'react'
import type { Office } from '../../../web/office/books'
import { Icon, type Submit, type SymbolName } from './controls'

const links: [string, string, string, SymbolName][] = [
  ['Sales', 'Point of sale', 'Invoices, quotations & returns', 'cart'],
  ['Purchasing', 'Suppliers', 'Suppliers & purchase orders', 'bag'],
  ['Inventory', 'Products', 'Rice, weights & stock levels', 'box'],
  ['CRM', 'Customers', 'Customers, leads & follow-ups', 'people'],
  ['Finance', 'General ledger', 'Khata, payments & expenses', 'bank'],
  ['Reports', 'Profit and loss', 'Profit, costs & cash flow', 'chart'],
  ['Website', 'Shop settings', 'Homepage, policies & catalogue', 'web'],
  ['Administration', 'Business settings', 'Company, invoices & tax', 'settings'],
  ['Administration', 'SOPs', 'Team operating procedures', 'receipt'],
]
export function WorkspaceLinks({ go }: { go: (screen: string) => void }) {
  return (
    <section className="workspace-start">
      <h2>Business workspace</h2>
      <div className="module-grid">
        {links.map(([group, screen, description, icon]) => (
          <button key={screen} onClick={() => go(screen)}>
            <Icon name={icon} />
            <span>
              <strong>{screen === 'SOPs' ? screen : group}</strong>
              <small>{description}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

const shopFields = [
  ['headline', 'Homepage headline', 24],
  ['accent', 'Second line', 26],
  ['intro', 'Introduction', 125],
  ['about', 'Our story', 650],
  ['policies', 'Order policies', 650],
] as const
const procedures = [
  ['sales', 'Sales & returns', 2000],
  ['purchasing', 'Purchasing & goods received', 2000],
  ['stock', 'Inventory & stock counts', 2000],
  ['finance', 'Payments & daily closing', 2000],
  ['crm', 'Customers & follow-ups', 2000],
] as const

export function WorkspaceSettings({
  shop,
  data,
  save,
  busy,
}: {
  shop: boolean
  data: Office
  save: Submit
  busy: boolean
}) {
  const { config } = data
  const fields = shop ? shopFields : procedures
  const values = shop ? config.shop : config.procedures
  const revision = shop ? config.shop_revision : config.sop_revision
  const [original, reset] = useState({ values, revision })
  const [dirty, change] = useState(false)
  const [message, error] = useState('')
  const stale = original.revision !== revision
  if (!data.rights.includes('owner'))
    return (
      <div className="procedure-list">
        {procedures.map(([id, label]) => (
          <section key={id}>
            <h2>{label}</h2>
            <p>{values[id] || 'No instructions published yet.'}</p>
          </section>
        ))}
      </div>
    )
  return (
    <form
      className="workspace-settings"
      key={original.revision}
      onChange={() => {
        change(true)
        error('')
      }}
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const profile = Object.fromEntries(fields.map(([id]) => [id, String(form.get(id) ?? '').trim()]))
        if (shop && !!profile.headline !== !!profile.accent) {
          error('Enter both headline lines or leave both blank.')
          return
        }
        if (
          !window.confirm(
            shop ? 'Publish these changes to the public website?' : 'Publish these instructions to your team?'
          )
        )
          return
        void save({ kind: shop ? 'ShopSettings' : 'Procedures', revision: original.revision, profile })
      }}
    >
      <h2>{shop ? 'Homepage and policies' : 'Standard operating procedures'}</h2>
      <p>
        {shop
          ? 'Only enter public text. Leave a field blank to use the original website copy.'
          : 'Write the instructions employees should follow. These are visible to signed-in staff only.'}
      </p>
      {fields.map(([id, label, max]) => (
        <label key={id}>
          {label}
          <textarea
            defaultValue={original.values[id] ?? ''}
            name={id}
            maxLength={max}
            rows={max < 200 ? 2 : 5}
          />
        </label>
      ))}
      {message && <p role="alert">{message}</p>}
      {stale ? (
        <div>
          <p>Another update was saved. Copy your edits before reloading.</p>
          <button
            type="button"
            onClick={() => {
              reset({ values, revision })
              change(false)
            }}
          >
            Load latest version
          </button>
        </div>
      ) : (
        <button className="primary" disabled={!dirty || busy}>
          {busy ? 'Saving…' : shop ? 'Publish shop settings' : 'Save SOPs'}
        </button>
      )}
      {shop && (
        <a href="/" target="_blank" rel="noreferrer">
          View website ↗
        </a>
      )}
    </form>
  )
}
