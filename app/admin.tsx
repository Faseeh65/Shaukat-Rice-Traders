import type { View } from './model'
import { Grain, Hidden, Icon } from './shell'
import { Workspace } from './workspace'
type Props = { v: View }

export function Navigation({ v }: Props) {
  return (
    <div className="desk-links" role="navigation" aria-label="Owner workspace">
      <div className="desk-logo">
        <Grain />
        <span>
          Shaukat<small>Owner workspace</small>
        </span>
      </div>
      <a href="/admin" aria-current={v.mode === 'admin' ? 'page' : undefined}>
        Operations
      </a>
      <a href="/admin#orders">Orders</a>
      {Object.entries(v.sections).map(([key, name]) => (
        <a key={key} href={'/admin/' + key} aria-current={key === v.section ? 'page' : undefined}>
          {name}
        </a>
      ))}
      <a href="/">
        View storefront <Icon name="diagonal" />
      </a>
      <form action="/admin/logout" method="post">
        <Hidden fields={{ csrf: v.csrf }} />
        <button>Sign out</button>
      </form>
    </div>
  )
}

export function Admin({ v }: Props) {
  if (v.mode === 'login')
    return (
      <div className="login-box">
        <Grain />
        <h1>{v.title}</h1>
        {v.message && <p role="alert">{v.message}</p>}
        {v.path === '/admin' && (v.training ? (
          <p>Use your approved Supabase email and password. This workspace uses local training data.</p>
        ) : (
          <>
            <p>
              Use the single-use code printed by this demo’s terminal at startup.
              It expires in 15 minutes.
            </p>
            <p>
              Have an owner account?{' '}
              <a className="training-link" href="http://127.0.0.1:5051/admin" rel="noreferrer">
                Open admin sign-in on port 5051
              </a>
            </p>
          </>
        ))}
        {!v.csrf ? (
          <a className="button" href={v.path}>Reload sign-in</a>
        ) : (
          <form method="post" action={v.path}>
            <Hidden fields={{ csrf: v.csrf }} />
            {v.training ? <>
              <label>Email
                <input type="email" name="email" autoComplete="username" required maxLength={320} />
              </label>
              <label>Password
                <input type="password" name="password" autoComplete="current-password" required />
              </label>
            </> : <label>
              Single-use code
              <input name="code" type="password" autoComplete="one-time-code" required />
            </label>}
            <button>Sign in</button>
          </form>
        )}
      </div>
    )
  if (v.mode === 'team')
    return (
      <>
        <h1>{v.title}</h1>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {v.columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {v.records.map((row, i) => (
                <tr key={i}>
                  {row.map((value, j) => (
                    <td key={j}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form method="post" action="/team">
          <Hidden fields={{ csrf: v.csrf }} />
          <button name="logout">Sign out</button>
        </form>
      </>
    )
  return (
    <>
      <h1>{v.title}</h1>
      {v.mode === 'workspace' ? <Workspace v={v} /> : <Dashboard v={v} />}
    </>
  )
}
function Dashboard({ v }: Props) {
  const { currency, summary, volume, page, total, phases, keyword, day, status } = v
  const pageLink = (n: number) =>
    '/admin?' + new URLSearchParams({ day, page: String(n), status, ref: keyword }) + '#orders'
  const cards = [
    ['catalogue', 'Listed offers', 'listed'],
    ['customers', 'Enquiries', 'enquiries'],
    ['accounts', 'Collector due · ' + currency, 'collecting'],
    ['accounts', 'Supplier due · ' + currency, 'unpaid'],
  ]
  return (
    <>
      {v.training && <>
        {v.message && <p role="alert">{v.message}</p>}
        <details className="owner-password">
          <summary>Change password</summary>
          <form method="post" action="/admin/password">
            <Hidden fields={{ csrf: v.csrf }} />
            <label>Email<input type="email" name="email" autoComplete="username" required /></label>
            <label>Current password<input type="password" name="current" autoComplete="current-password" required /></label>
            <label>New password (12+ characters)<input type="password" name="password" autoComplete="new-password" minLength={12} required /></label>
            <label>Repeat new password<input type="password" name="confirm" autoComplete="new-password" minLength={12} required /></label>
            <button>Save password and sign out</button>
          </form>
        </details>
      </>}
      <div className="overview">
        {cards.map(([url, label, key]) => (
          <a key={key} href={'/admin/' + url}>
            {label}
            <strong>{summary[key]}</strong>
          </a>
        ))}
      </div>
      <div className="dash-split">
        <div className="panel">
          <h2>Ordered packs</h2>
          {volume.length ? (
            volume.map((r, i) => (
              <div key={i}>
                <div className="bar-line">
                  {r.product} <b>{r.qty}</b>
                </div>
                <meter
                  min="0"
                  max={Number(volume[0].qty)}
                  value={Number(r.qty)}
                  aria-label={String(r.product)}
                />
              </div>
            ))
          ) : (
            <p>Orders will appear here after checkout.</p>
          )}
          <p>
            Gross sales · {currency} {Number(v.sales).toLocaleString('en-US')}
          </p>
        </div>
        <div className="panel">
          <h2>Stock</h2>
          {v.pools
            .filter((p) => p.label || !v.samples)
            .map((p) => (
              <p key={p.id}>
                {(p.label || p.id) +
                  ' · On hand ' +
                  p.on_hand +
                  ' · Reserved ' +
                  p.reserved +
                  (p.threshold != null && Number(p.on_hand) - Number(p.reserved) <= Number(p.threshold)
                    ? ' · Low stock'
                    : '')}
              </p>
            ))}
          <a href="/admin/stock">Check stock and alerts</a>
        </div>
      </div>
      <h2 id="orders">{'Orders (' + total + ')'}</h2>
      <form action="/admin#orders">
        <label>
          Order reference
          <input
            type="search"
            maxLength={32}
            name="ref"
            defaultValue={keyword}
            placeholder="Full or partial"
          />
        </label>
        <label>
          Stage
          <select name="status" defaultValue={status}>
            <option value="">All stages</option>
            {Object.entries(phases).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Placed on (UTC)
          <input type="date" name="day" defaultValue={day} />
        </label>
        <button>Filter orders</button>
        <a href="/admin#orders">Clear</a>
      </form>
      {page > 1 && <a href={pageLink(page - 1)}>Previous orders</a>}
      {total > page * 10 && <a href={pageLink(page + 1)}>Next orders</a>}
      {v.orders.map(({ ref, phase, placed, data, events, actions, outstanding }) => (
        <article className="order-record" key={ref}>
          <div className="order-top">
            <strong>{phase}</strong>
            <span>{placed} UTC</span>
            <b>
              {currency} {data.total}
            </b>
          </div>
          <p>Order {ref}</p>
          {data.lines.map((line, i) => (
            <div key={i}>
              {line.name} · {line.pack} · {line.qty} × {line.price} = {line.qty * line.price}
            </div>
          ))}
          {data.destination && (
            <p>
              {data.destination.name} · {data.destination.address} · {data.destination.phone}
            </p>
          )}
          <p>
            {data.area} · Delivery {data.fee} · {data.method}
          </p>
          <details>
            <summary>Order history ({events.length})</summary>
            <ol>
              {events.map((e, i) => (
                <li key={i}>
                  {e.created} UTC · {phases[String(e.action)]} · {e.actor}
                </li>
              ))}
            </ol>
          </details>
            {outstanding && (
            <a href="/admin/accounts">
              Settle remaining {currency} {outstanding} in Accounts
            </a>
            )}
            {actions.length > 0 && (
              <form method="post" action="/admin/order">
                <Hidden fields={{ csrf: v.csrf, ref }} />
                <label>
                  Action
                  <select name="action">
                    {actions.map((a) => (
                      <option key={a} value={a}>
                        {a[0].toUpperCase() + a.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Test evidence
                  <input name="evidence" required maxLength={120} />
                </label>
                <button>Record action</button>
              </form>
          )}
        </article>
      ))}
      {!v.orders.length && (
        <p>
          {keyword || day || status ? 'No orders match these filters.' : 'No orders have been placed yet.'}
        </p>
      )}
      <h2>Wholesale enquiries</h2>
      {v.leads.map((l, i) => (
        <div key={i}>
          <p>
            {l.topic} · Lead {l.id}
          </p>
          {l.linked ? (
            <p>
              Customer {l.customer} · Order {l.ref}
            </p>
          ) : (
            l.ref && (
              <form method="post" action="/admin/link">
                <Hidden fields={{ csrf: v.csrf, lead: l.id, ref: l.ref }} />
                <label>
                  <input required type="checkbox" /> I verified the test identity for order {l.ref}
                </label>
                <button>Link order to customer</button>
              </form>
            )
          )}
        </div>
      ))}
      {!v.leads.length && <p>No enquiries yet.</p>}
      <h2>Latest journal entries</h2>
      <a href="/admin/reports">Open reports</a>
      {v.postings.map((r, i) => (
        <p key={i}>
          {r.subject} · Debit {r.debit} · Credit {r.credit} · {currency} {r.amount}
        </p>
      ))}
      {!v.postings.length && <p>No entries yet.</p>}
    </>
  )
}
