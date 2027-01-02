import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Grain } from '../../shell'

const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  cart: 'M2 4h3l3 12h11l3-9H6 M10 20h.1 M18 20h.1',
  bag: 'M4 7h16v14H4z M8 9V6a4 4 0 0 1 8 0v3',
  box: 'm12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  people:
    'M3 21v-3a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v3 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4q6 3 0 6 M18 14q4 1 3 7',
  bank: 'M2 9h20L12 3z M5 12v6 M12 12v6 M19 12v6 M2 21h20',
  chart: 'M4 21V11h3v10z M11 21V4h3v17z M18 21V8h3v13z',
  web: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20M12 2q9 10 0 20-9-10 0-20',
  settings: 'M3 6h9m4 0h5M3 18h3m4 0h11M14 3v6M8 15v6M3 12h13m4 0h1M18 10v4',
  menu: 'M3 5h18M3 12h18M3 19h18',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  bell: 'M4 18h16l-2-4V9a6 6 0 0 0-12 0v5z M10 21h4M12 3V2',
  plus: 'M12 4v16 M4 12h16',
  cross: 'm5 5 14 14M19 5 5 19',
  down: 'm6 9 6 6 6-6',
  up: 'M5 18 18 5M7 5h11v11',
  receipt: 'M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h4',
  wallet: 'M3 6h18v14H3z M3 6l14-4v4M21 11h-6v4h6',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
}
export type SymbolName = keyof typeof paths
export function Icon({ name }: { name: SymbolName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Brand() {
  return (
    <a className="business-logo" href="/admin/dashboard">
      <Grain />
      <span>
        Shaukat<small>Rice Traders</small>
      </span>
    </a>
  )
}
export function Modal({
  title,
  close,
  children,
  large = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  large?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog className={large ? 'wide' : ''} ref={ref} aria-label={title} onCancel={close}>
      <div className="modal-title">
        <h2>{title}</h2>
        <button className="plain" aria-label="Close" onClick={close}>
          <Icon name="cross" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export type Cell = string | number | ReactNode
export type TableData = { columns: string[]; rows: Cell[][]; empty?: string }
function cell(v: Cell) {
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}
export function download(data: Blob, name: string) {
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function Table({
  columns,
  rows,
  renderFirst,
  empty = 'No records found.',
  exportable = false,
  compact = false,
}: { exportable?: boolean; compact?: boolean; renderFirst?: (value: string) => ReactNode } & TableData) {
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState(-1)
  const [descending, setDescending] = useState(false)
  const [filter, setFilter] = useState('')
  const list = rows.filter((row) => row.some((v) => cell(v).toLowerCase().includes(filter.toLowerCase())))
  if (sort >= 0)
    list.sort((a, b) => {
      const x = cell(a[sort]),
        y = cell(b[sort])
      return (
        (descending ? -1 : 1) *
        x.replaceAll(',', '').localeCompare(y.replaceAll(',', ''), 'en', { numeric: true })
      )
    })
  const max = Math.max(0, Math.ceil(list.length / 12) - 1),
    index = Math.min(page, max)
  function csv() {
    const quote = (v: Cell) => {
      const s = cell(v)
      return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
    }
    download(
      new Blob(['\uFEFF' + [columns, ...list].map((row) => row.map(quote).join(',')).join('\r\n')], {
        type: 'text/csv',
      }),
      'shaukat-report.csv'
    )
  }
  return (
    <div className="table-block">
      {!compact && (
        <div className="table-actions">
          <input
            type="search"
            aria-label="Filter rows"
            value={filter}
            placeholder="Filter records"
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
          />
          {exportable && <button onClick={csv}>Export CSV</button>}
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((col, i) => (
                <th key={i} aria-sort={sort === i ? (descending ? 'descending' : 'ascending') : 'none'}>
                  {col && rows.some((r) => cell(r[i])) ? (
                    <button
                      className="plain"
                      onClick={() => {
                        setSort(i)
                        setDescending(sort === i && !descending)
                        setPage(0)
                      }}
                    >
                      {col}
                      {sort === i ? (descending ? ' ↓' : ' ↑') : ''}
                    </button>
                  ) : (
                    col
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(index * 12, index * 12 + 12).map((row, i) => (
              <tr key={i}>
                {row.map((v, k) => (
                  <td key={k}>{k === 0 && renderFirst ? renderFirst(cell(v)) : v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && (
        <p className="empty-text">{filter ? 'No matches. Clear the filter to see all records.' : empty}</p>
      )}
      {max > 0 && (
        <div className="spread">
          <button disabled={!index} onClick={() => setPage(index - 1)}>
            Previous
          </button>
          <span>
            {index + 1} of {max + 1}
          </span>
          <button disabled={index === max} onClick={() => setPage(index + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  )
}
export function Field({
  label,
  name,
  value,
  type = 'text',
  required = false,
  options,
  step,
  min,
}: {
  label: string
  name: string
  value?: string
  type?: string
  required?: boolean
  options?: string[]
  step?: string
  min?: string
}) {
  return (
    <label>
      {label}
      {required ? ' *' : ''}
      {options ? (
        <select name={name} defaultValue={value} required={required}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          name={name}
          type={type}
          required={required}
          defaultValue={value}
          step={step}
          min={min}
          autoComplete="off"
        />
      )}
    </label>
  )
}
export type Command = Record<string, unknown> & { kind: string }
export type Submit = (data: Command) => Promise<void>
