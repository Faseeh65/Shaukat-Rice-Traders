import type { ReactNode } from 'react'
import { Hidden } from '../shell'
import type { Row, View } from '../model'
type FieldValue = string | number | null
export function Field({
  name,
  label,
  type = 'text',
  value,
  min = 1,
  max = 9999999,
}: {
  name: string
  label: string
  type?: string
  value?: FieldValue
  min?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={value ?? ''}
        min={type === 'number' ? min : undefined}
        max={type === 'number' ? max : undefined}
        maxLength={type === 'text' ? 120 : undefined}
        required={name !== 'due'}
      />
    </label>
  )
}
export function Select({
  label,
  name,
  values,
  value,
}: {
  label: string
  name: string
  values: string[]
  value?: FieldValue
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value ?? undefined}>
        {values.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  )
}
export function Form({
  v,
  action,
  label,
  fields,
  children,
  document,
  reason,
}: {
  v: View
  action: string
  label: string
  fields?: Row
  children?: ReactNode
  document?: string
  reason?: string
}) {
  const url = action.startsWith('/') ? action : '/admin/work/' + v.section + '/' + action
  return (
    <form method="post" action={url}>
      <Hidden fields={{ csrf: v.csrf, ...fields }} />
      {document && <Field name="document" label={document} />}
      {children}
      {reason && <Field name="reason" label={reason} />}
      <button>{label}</button>
    </form>
  )
}
export function Grid({
  title,
  head,
  rows,
  cols,
}: {
  title: string
  head: string
  rows: Row[]
  cols: string
}) {
  const headers = head.split('|'),
    keys = cols.split(' ')
  return (
    <div className="scroll" role="region" aria-label={title} tabIndex={0}>
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            {headers.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row, i) => (
              <tr key={i}>
                {keys.map((k) => (
                  <td key={k}>{row[k] ?? '—'}</td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={headers.length}>No records yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
export function Pools({ v, value }: { v: View; value?: FieldValue }) {
  return <Select name="pool" label="Stock pool" value={value} values={v.pools.map((p) => String(p.id))} />
}
