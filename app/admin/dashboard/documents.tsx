import { useState, useLayoutEffect, useRef } from 'react'
import { amount, kg, local, labels, type Document, type Profile } from '../../../web/office/books'
import { Grain } from '../../shell'
import { download } from './controls'

import type { Sheet } from '../../../web/office/books'
export type { Sheet } from '../../../web/office/books'
export function invoice(d: Document): Sheet {
  const s = d.snapshot,
    kind = d.kind,
    party =
      s.party.name ||
      (['Sale', 'Quote', 'Order', 'Sale return', 'Challan'].includes(kind) ? 'Walk-in customer' : '')
  const sale = ['Sale', 'Purchase', 'Sale return', 'Purchase return'].includes(kind)
  const financial = sale || ['Collection', 'Payment', 'Refund', 'Recovery', 'Expense', 'Opening'].includes(kind)
  const previous = BigInt(s.previous)
  const sign = ['Sale', 'Purchase return', 'Payment', 'Refund'].includes(kind) ? 1n : -1n
  const change = sale ? sign * (BigInt(d.total) - BigInt(d.paid)) : sign * BigInt(d.total)
  const totals: string[][] = []
  const add = (title: string, n: string | bigint) => totals.push([title, amount(n)])
  if (s.lines.length && !['Challan', 'Transfer', 'Loss', 'Cancel'].includes(kind)) {
    add('Subtotal', s.subtotal)
    add('Discount', s.discount)
    add('Tax', s.tax)
    add('Charges', s.charges)
  }
  if (!['Challan', 'Transfer'].includes(kind)) add('Total PKR', d.total)
  if (sale) {
    add('Paid', d.paid)
    add('Remaining', BigInt(d.total) - BigInt(d.paid))
  }
  if (financial && d.party && kind !== 'Opening') {
    const direction = ['Purchase', 'Payment', 'Purchase return', 'Recovery'].includes(kind) ? -1n : 1n
    add('Previous balance', previous * direction)
    add('Updated balance', (previous + change) * direction)
  }
  const weightOnly = ['Challan', 'Transfer'].includes(kind)
  return {
    ref: d.ref,
    title: labels[d.kind] || d.kind,
    company: s.business,
    subtitle: [
      local(d.issued) + ' PKT',
      party,
      s.party.phone,
      s.party.address,
      'Issued by ' + s.seller,
      d.source ? 'Against ' + d.source : '',
      d.due ? 'Due ' + d.due : '',
    ].filter(Boolean),
    columns: s.lines.length
      ? ['Product', 'Quantity', 'Weight', ...(weightOnly ? [] : ['Rate', 'Discount', 'Net'])]
      : ['Description', 'PKR'],
    rows: s.lines.length
      ? s.lines.map((r) => [
          [r.name, r.variety, r.batch].filter(Boolean).join(' / '),
          r.qty + ' ' + r.unit,
          kg(r.grams),
          ...(weightOnly ? [] : [amount(r.rate), amount(r.discount), amount(r.net)]),
        ])
      : [[s.category || labels[kind] || kind, amount(d.total)]],
    totals,
    notes: [
      ...s.payments.map((p) => p.method + ' · PKR ' + amount(p.amount)),
      s.memo,
      s.destination ? 'To ' + s.destination : '',
      s.business.terms,
      s.business.footer,
    ].filter(Boolean),
  }
}
const info = (p: Profile) =>
  [p.address, p.phone, p.ntn ? 'NTN ' + p.ntn : '', p.strn ? 'STRN ' + p.strn : ''].filter(Boolean)

export function Preview({
  sheet,
  back,
  printable,
  exportable,
}: {
  sheet: Sheet
  back: () => void
  printable: boolean
  exportable: boolean
}) {
  const [width, setWidth] = useState('A4')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const small = width !== 'A4'
  const paper = useRef<HTMLElement>(null)
  const [length, setLength] = useState(297)
  useLayoutEffect(() => {
    if (!small || !paper.current) return
    const element = paper.current
    const measure = () => setLength(Math.min(297, Math.ceil((element.scrollHeight * 25.4) / 96) + 5))
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(element)
    return () => observer.disconnect()
  }, [width, small])
  const size = small ? width + 'mm' : '210mm'
  async function save() {
    setBusy(true)
    setError(false)
    try {
      const { renderPDF } = await import('./pdf')
      const bytes = await renderPDF(sheet, width, document.querySelector('.paper-logo svg'))
      download(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), sheet.ref + '-' + width + '.pdf')
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="preview" id="main">
      <style>
        {'@media print{@page{size:' +
          (small ? width + 'mm ' + length + 'mm' : 'A4') +
          ';margin:' +
          (small ? '2mm' : '12mm') +
          '}}'}
      </style>
      <div className="inline no-print">
        <button onClick={back}>Back</button>
        <select aria-label="Paper width" value={width} onChange={(e) => setWidth(e.target.value)}>
          <option>A4</option>
          <option value="80">80 mm</option>
          <option value="58">58 mm</option>
        </select>
        {printable && <button onClick={() => window.print()}>Print</button>}
        {exportable && (
          <button className="primary" onClick={save} disabled={busy}>
            {busy ? 'Preparing…' : 'Download PDF'}
          </button>
        )}
        {error && <span role="alert">Could not generate the PDF. Please try again.</span>}
      </div>
      <article ref={paper} className={'sheet ' + (small ? 'thermal' : '')} style={{ width: size }}>
        <div className="paper-logo">
          <Grain />
          <b>{sheet.company.name}</b>
        </div>
        {info(sheet.company).map((s, i) => (
          <div key={i}>{s}</div>
        ))}
        <h2>{sheet.title}</h2>
        <strong>{sheet.ref}</strong>
        {sheet.subtitle.map((s, i) => (
          <div key={i}>{s}</div>
        ))}
        {small ? (
          sheet.rows.map((row, i) => (
            <div className="print-line" key={i}>
              <b>{row[0]}</b>
              {row.slice(1).map((v, j) => (
                <div className="spread" key={j}>
                  <span>{sheet.columns[j + 1]}</span>
                  <span>{v}</span>
                </div>
              ))}
            </div>
          ))
        ) : (
          <table>
            <thead>
              <tr>
                {sheet.columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="paper-total">
          {sheet.totals.map(([a, b]) => (
            <div key={a} className="spread">
              <span>{a}</span>
              <b>{b}</b>
            </div>
          ))}
        </div>
        {sheet.notes.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
        <p className="signature">Authorized signature</p>
      </article>
    </main>
  )
}
