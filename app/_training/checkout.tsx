import type { View } from '../model'
import { Hidden, Icon } from '../shell'
import { Place } from './place'
type Props = { v: View }
function Cart({ v }: Props) {
  const { currency, rows, areas, destination, selected_area } = v
  const missing = !!selected_area && !areas.some((r) => r.area === selected_area)
  return (
    <>
      {v.message && (
        <p className="checkout-error" role="alert" tabIndex={-1}>
          {v.message}
        </p>
      )}
      {rows.length ? (
        <div className="checkout">
          <section className="basket">
            <h2 className="eyeline">
              <span />
              Selected packs
            </h2>
            {rows.map((r) => (
              <form key={r.sku} method="post" action="/cart/set" className="cart-line">
                <Hidden fields={{ csrf: v.csrf, sku: r.sku, revision: v.revision }} />
                <div className="pack-info">
                  {r.asset && <img src={'/photo/' + r.asset + '?size=card'} alt="" width="78" height="78" />}
                  {r.name ? (
                    <>
                      <div>
                        <a href={'/rice/' + r.product + '?option=' + r.sku}>{r.name}</a>
                        <span>{r.pack + ' · ' + currency + ' ' + r.price + ' each'}</span>
                        {v.previous[r.sku] !== undefined && v.previous[r.sku] !== r.price && (
                          <span className="price-change">
                            {'Previously ' + currency + ' ' + v.previous[r.sku] + ' each'}
                          </span>
                        )}
                      </div>
                      <strong>{currency + ' ' + r.price * r.qty}</strong>
                    </>
                  ) : (
                    <strong>Unavailable · Remove to continue</strong>
                  )}
                </div>
                {r.name ? (
                  <>
                    <label>
                      Quantity{' '}
                      <input type="number" name="qty" defaultValue={r.qty} min="0" max="99" required />
                    </label>
                    <button>Update cart</button>
                    <small>Set to 0 to remove</small>
                  </>
                ) : (
                  <>
                    <Hidden fields={{ qty: 0 }} />
                    <button>Remove item</button>
                  </>
                )}
              </form>
            ))}
            <strong className="subtotal">
              <span>Subtotal before delivery</span>
              {currency + ' ' + v.subtotal}
            </strong>
            <a href="/shop">Continue shopping</a>
          </section>
          <section className="payment">
            <h2>Delivery details</h2>
            {!v.complete ? (
              <p>Remove unavailable items to review delivery.</p>
            ) : areas.length ? (
              <>
                <p>Use sample details only. No order will be shipped.</p>
                <form method="post" action="/review" autoComplete="off">
                  <Hidden fields={{ csrf: v.csrf, revision: v.revision }} />
                  {v.samples && (
                    <>
                      <label>
                        Sample name
                        <input
                          name="name"
                          required
                          maxLength={60}
                          defaultValue={destination?.name ?? 'Demo buyer'}
                        />
                      </label>
                      <label>
                        Sample address
                        <input
                          name="address"
                          required
                          minLength={3}
                          maxLength={180}
                          defaultValue={destination?.address ?? 'Demo Street 12'}
                        />
                      </label>
                      <label>
                        Sample phone
                        <input
                          name="phone"
                          inputMode="numeric"
                          maxLength={13}
                          required
                          pattern="[0-9]{10,13}"
                          defaultValue={destination?.phone ?? '00000000000'}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    Delivery area and fee
                    <select
                      name="area"
                      required
                      defaultValue={missing ? '' : (selected_area ?? areas[0].area)}
                    >
                      {missing && <option value="">Choose another area</option>}
                      {areas.map((r) => (
                        <option key={r.area} value={r.area}>
                          {r.area + ' · ' + currency + ' ' + r.fee}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button>
                    Review COD order <Icon />
                  </button>
                </form>
              </>
            ) : (
              <p>No confirmed delivery areas are available.</p>
            )}
          </section>
        </div>
      ) : (
        <>
          <p>Your cart is empty.</p>
          <a href="/shop" className="button">
            Shop rice <Icon />
          </a>
        </>
      )}
    </>
  )
}
function Summary({ v }: Props) {
  const { data, ref } = v
  const { destination, currency } = data
  return (
    <>
      {ref && (
        <p className="receipt-ref">
          Reference <strong>{ref}</strong>
        </p>
      )}
      <div className="checkout">
        <section className="basket">
          <h2 className="eyeline">
            <span />
            Order summary
          </h2>
          {data.lines.map((line, i) => (
            <div key={i} className="pack-info">
              <div>
                <b>{line.name}</b>
                <span>{line.pack + ' · ' + line.qty + ' × ' + currency + ' ' + line.price}</span>
              </div>
              <strong>{currency + ' ' + line.qty * line.price}</strong>
            </div>
          ))}
          <dl className="charges">
            <dt>Subtotal</dt>
            <dd>{currency + ' ' + (data.total - data.fee)}</dd>
            <dt>Delivery</dt>
            <dd>{currency + ' ' + data.fee}</dd>
          </dl>
          <strong className="subtotal">
            <span>Cash on delivery</span>
            {currency + ' ' + data.total}
          </strong>
        </section>
        <section className="payment">
          <h2>Delivery details</h2>
          {destination && (
            <p>
              {destination.name}
              <br />
              {destination.address}
              <br />
              {destination.phone}
            </p>
          )}
          <p>
            <strong>{data.area}</strong>
            <br />
            {data.terms}
          </p>
          {v.mode === 'review' ? (
            <Place arrow={<Icon />}>
              <Hidden fields={{ csrf: v.csrf, intent: v.intent, attempt: v.attempt }} />
            </Place>
          ) : (
            <>
              <p>Test order recorded. No payment or dispatch will take place.</p>
              <a href="/shop">Continue shopping</a>
            </>
          )}
        </section>
      </div>
    </>
  )
}
export function Checkout({ v }: Props) {
  return (
    <>
      <h1>{v.title}</h1>
      {v.mode === 'cart' ? <Cart v={v} /> : <Summary v={v} />}
    </>
  )
}
