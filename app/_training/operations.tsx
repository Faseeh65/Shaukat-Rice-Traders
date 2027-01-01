import { Fragment } from 'react'
import type { View } from '../model'
import { Field, Form, Grid, Pools, Select } from './forms'
type Props = { v: View }
export function Stock({ v }: Props) {
  const offers = v.items.filter((i) => i.published)
  return (
    <>
      <Grid
        title="Physical units"
        head="Pool|On hand|Reserved|Transit|Quarantine|Damaged"
        rows={v.pools}
        cols="id on_hand reserved transit quarantine damaged"
      />
      {v.pools.map((p) => {
        const available = Number(p.on_hand) - Number(p.reserved)
        return (
          <Fragment key={p.id}>
            <Form v={v} action="/admin/alert" label="Set alert" fields={{ pool: p.id }}>
              <Field
                name="threshold"
                type="number"
                min={0}
                label={p.id + ' · Low stock threshold'}
                value={p.threshold}
              />
              {p.threshold == null ? <span>Threshold not configured</span> :
                available <= Number(p.threshold) && <strong>Low stock</strong>}
            </Form>
            <Form
              v={v}
              action="adjust"
              label="Record adjustment"
              fields={{ pool: p.id, expected: p.on_hand }}
              reason="Count reason"
            >
              <strong>
                Pool {p.id} · {available} available
              </strong>
              <Field name="document" label="Count reference" />
              <Select name="direction" label="Change" values={['loss', 'gain']} />
              <Field name="units" label="Units" type="number" />
            </Form>
          </Fragment>
        )
      })}
      <h2>Counter sales</h2>
      {offers.length ? (
        offers.map((i) => (
          <Form
            v={v}
            key={i.sku}
            action="counter"
            label="Record cash sale"
            fields={{ sku: i.sku, revision: i.revision }}
          >
            <strong>
              {i.name} · {i.pack} · {v.currency} {i.price}
            </strong>
            <Field name="document" label="Sale reference" />
            <Field name="units" label="Packs" type="number" value={1} />
          </Form>
        ))
      ) : (
        <p>No published offers.</p>
      )}
    </>
  )
}
export function Purchasing({ v }: Props) {
  return (
    <>
      <Form v={v} action="supplier" label="Add supplier" document="Supplier ID">
        <Field name="name" label="Test supplier" />
      </Form>
      {!!v.suppliers.length && (
        <Form v={v} action="purchase" label="Approve purchase" document="Purchase order">
          <label>
            Supplier
            <select name="supplier">
              {v.suppliers.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name} · {s.id}
                </option>
              ))}
            </select>
          </label>
          <Pools v={v} />
          <Field name="units" label="Units" type="number" />
          <Field name="cost" label="Unit cost" type="number" />
        </Form>
      )}
      <Grid
        title="Purchase orders"
        head="Reference|Supplier|Pool|Ordered|Unit cost|Remaining|Rejected"
        rows={v.purchases}
        cols="id name pool units cost remaining rejected"
      />
      {v.purchases
        .filter((r) => r.remaining)
        .map((r) => (
          <Form
            v={v}
            key={r.id}
            action="receive"
            label="Record receipt"
            fields={{ purchase: r.id }}
            document="Receipt reference"
          >
            <strong>
              {r.id} · {r.remaining} left
            </strong>
            <Field name="accepted" label="Accepted" type="number" min={0} />
            <Field name="rejected" label="Rejected" type="number" value={0} min={0} />
          </Form>
        ))}
      <h2>Match invoices</h2>
      {v.receipts.length ? (
        v.receipts.map((r) => (
          <Form
            v={v}
            key={r.source}
            action="invoice"
            label="Match invoice"
            fields={{ receipt: r.source }}
            document="Invoice number"
          >
            <strong>
              {r.purchase} · Receipt #{r.source} · {r.remaining} unbilled units at {r.cost} each
            </strong>
            <Field name="supplier" label="Supplier ID" value={r.supplier} />
            <Field name="amount" label="Invoice total for whole units" type="number" />
          </Form>
        ))
      ) : (
        <p>No unmatched receipts.</p>
      )}
      <a href="/admin/accounts">Supplier payments and returns →</a>
    </>
  )
}
export function Accounts({ v }: Props) {
  return (
    <>
      <p>
        All amounts are {v.currency} units. Collector fees need a statement and evidence. Any difference stays
        open.
      </p>
      <Grid
        title="Collector balances"
        head="Order|Collected|Outstanding"
        rows={v.collector}
        cols="ref gross due"
      />
      {v.collector
        .filter((r) => r.due)
        .map((r) => (
          <Form
            v={v}
            key={r.ref}
            action="settlement"
            label="Record settlement"
            fields={{ ref: r.ref }}
            document="Statement"
            reason="Evidence"
          >
            <strong>
              {r.ref} · Due {r.due}
            </strong>
            <Field name="cash" label="Received" type="number" min={0} />
            <Field name="fee" label="Withheld fee" type="number" value={0} min={0} />
          </Form>
        ))}
      <Grid
        title="Supplier khata"
        head="Invoice|Supplier|Invoiced|Returned units|Unpaid|Credit due back"
        rows={v.bills}
        cols="document supplier amount returned due credit"
      />
      {v.bills
        .filter((r) => r.due || r.credit || Number(r.returned) < Number(r.accepted))
        .map((r) => (
          <details key={r.bill}>
            <summary>
              {r.document} · {r.supplier} · {v.currency} {r.due} due
            </summary>
            {!!r.due && <Form
              v={v}
              action="pay"
              label="Record payment"
              fields={{ bill: r.bill }}
              document="Payment reference"
            >
              <Field name="amount" label="Cash paid" type="number" />
            </Form>}
            {Number(r.returned) < Number(r.accepted) && <Form
              v={v}
              action="return"
              label="Return and credit"
              fields={{ bill: r.bill }}
              document="Return reference"
            >
              <span>Up to {Number(r.accepted) - Number(r.returned)} units at {r.cost} each.
                Credit above the unpaid amount remains due from the supplier.</span>
              <Field name="units" label="Units returned" type="number" max={Number(r.accepted) - Number(r.returned)} />
            </Form>}
            {!!r.credit && <Form v={v} action="recover" fields={{bill:r.bill}} document="Receipt reference"
                reason="Receipt evidence" label="Record supplier refund">
              <Field name="amount" label={'Cash received · up to ' + r.credit} type="number" max={Number(r.credit)} />
            </Form>}
          </details>
        ))}
      <details>
        <summary>Correct a supplier payment or collector statement</summary>
        <p>Confirm the original amount including fees. This restores the balance and posts a linked reversal.
          Resolve dependent returns separately.</p>
        {!v.reversible.length && <p>No eligible payments.</p>}
        {v.reversible.map((r) => (
          <Form key={r.seq} v={v} action="unwind" fields={{source:r.seq}} reason="Correction evidence" label="Reverse payment">
            <strong>{r.subject} · {r.created} UTC · {v.currency} {r.amount}</strong>
            <span>{r.ref || 'Invoice #' + r.bill}</span>
            <Field name="amount" type="number" label="Confirm original amount" />
          </Form>
        ))}
      </details>
      <h2>Paid expenses</h2>
      <Form v={v} action="expense" label="Record expense" document="Voucher" reason="Evidence">
        <Select name="account" label="Paid from" values={['Cash', 'Bank']} />
        <Field name="amount" label="Amount" type="number" />
      </Form>
      <details>
        <summary>Reverse a paid expense</summary>
        <p>
          Confirm the full amount. The original voucher stays in the journal and a matching opposite entry
          posts today.
        </p>
        {v.expenses.length ? (
          v.expenses.map((r) => (
            <Form
              v={v}
              key={r.seq}
              action="reverse"
              label="Reverse expense"
              fields={{ source: r.seq }}
              reason="Correction evidence"
            >
              <strong>
                {r.subject} · {r.credit} · {v.currency} {r.amount}
              </strong>
              <Field name="amount" label="Confirm amount" type="number" />
            </Form>
          ))
        ) : (
          <p>No outstanding expense vouchers.</p>
        )}
      </details>
      <details>
        <summary>Cash and bank transfers</summary>
        <p>Practice entries only. No money moves outside this store.</p>
        <Form v={v} action="transfer" label="Record transfer" document="Transfer reference" reason="Evidence">
          <label>
            Direction
            <select name="account">
              <option value="Cash">Cash to bank</option>
              <option value="Bank">Bank to cash</option>
            </select>
          </label>
          <Field name="amount" label="Amount" type="number" />
        </Form>
      </details>
    </>
  )
}
export function Reports({ v }: Props) {
  const total = (field: string) => v.trial.reduce((sum, r) => sum + BigInt(String(r[field])), 0n).toString()
  return (
    <>
      <p>
        {v.currency} · UTC · Debit minus credit. Stock valuation and profit are withheld until cost rules are
        approved.
      </p>
      <form>
        <label>
          Through
          <input type="date" name="through" max={v.today} defaultValue={v.through} required />
        </label>
        <label>
          Journal reference
          <input name="q" type="search" defaultValue={v.q} />
        </label>
        <button>Apply</button>
        <a href={'/admin/trial.csv?through=' + v.through}>Export trial balance</a>
      </form>
      <Grid
        title="Sales · latest 90 active days"
        head="UTC|Gross sales|Entries"
        rows={Array.isArray(v.sales) ? v.sales : []}
        cols="day amount entries"
      />
      <Grid
        title="Online orders · all stages before returns"
        head="Product|Packs|Order value"
        rows={v.products}
        cols="product qty total"
      />
      <Grid
        title="Balances by invoice and order at cutoff"
        head="Party or order|Source|Supplier payable|Supplier credit|Customer due|Collector due"
        rows={v.balances}
        cols="party document payable credit receivable collector"
      />
      <Grid
        title="Trial balance"
        head="Account|Debit|Credit|Net"
        rows={v.trial}
        cols="account debit credit net"
      />
      <strong>
        Debits {total('debit')} · Credits {total('credit')}
      </strong>
      <Grid
        title="Journal · latest 200 matching entries"
        head="UTC|Reference|Debit|Credit|Amount"
        rows={v.entries}
        cols="created subject debit credit amount"
      />
      <details>
        <summary>Period lock · {v.closed || 'No lock set'}</summary>
        <p>This prevents further journal postings through the chosen day in this test store.</p>
        <Form v={v} action="close" label="Lock through date" reason="Review evidence">
          <Field name="through" label="Through" type="date" />
        </Form>
      </details>
    </>
  )
}
