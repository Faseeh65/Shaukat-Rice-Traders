import type { View, Offer } from './model'
import { guides } from './public-site'
import { Grain, Hidden, Icon } from './shell'
type Props = { v: View | import('./public-site').PublicView }
const detail = (p: Offer) => '/rice/' + encodeURIComponent(p.product)
const dishUrl = (name: string) => '/shop?dish=' + encodeURIComponent(name)
const amount = (v: View, p: Offer) => v.currency + ' ' + p.price.toLocaleString('en-US')

export function Landing({ v }: Props) {
  const p = v.offers[0]
  return (
    <section
      className="hero"
      data-scene="impression"
      aria-label="Rice collection highlights"
      aria-roledescription="carousel"
    >
      <div className="landscape">
        <picture>
        <source media="(max-width: 740px)" srcSet="/static/impression-580.webp" />
        <img
          src="/static/impression-1024.webp"
          width="1024"
          height="1024"
          alt=""
          fetchPriority="high"
        />
        </picture>
      </div>
      <div className="study" aria-hidden="true">
        <span className="glass" />
      </div>
      <div className="hero-copy">
        <div className="eyeline">
          <span />
          <span id="chapter">{v.samples ? 'The rice collection' : 'Shaukat Rice Traders'}</span>
        </div>
        <h1 aria-live="polite">
          <span>{v.display?.headline ?? 'Rice for home'}</span>
          <em>{v.display?.accent ?? 'and trade.'}</em>
        </h1>
        <p>{v.display?.intro ?? 'The same price for households, restaurants and wholesale buyers.'}</p>
        <div className="choices">
          <a href="/shop" className="button">
            <span>Shop rice</span>
            <Icon />
          </a>
          <a className="finder" href="#guide" data-finder="">
            Find my rice <Icon name="diagonal" />
          </a>
        </div>
      </div>
      <div className="hero-foot">
        <div className="slider-controls" hidden>
          <button type="button" aria-label="Previous slide" data-step="-1">
            <Icon />
          </button>
          <button type="button" aria-label="Next slide" data-step="1">
            <Icon />
          </button>
          <span className="counter">01</span>
          <span className="track">
            <i />
          </span>
          <span>03</span>
        </div>
        <a className="explore" href="#collection">
          Explore collection <Icon name="down" />
        </a>
        {p?.asset && (
          <a href={detail(p)} className="spotlight">
            <img
              src={'/photo/' + p.asset + '?size=card'}
              loading="lazy"
              fetchPriority="low"
              alt=""
              width="64"
              height="64"
            />
            <span>
              <small>Featured rice</small>
              {p.name}
            </span>
            <Icon name="diagonal" />
          </a>
        )}
      </div>
    </section>
  )
}

function Dishes({ v }: Props) {
  return (
    <>
      {v.dishes.map((d, i) => (
        <a key={d} href={dishUrl(d)} data-dish="">
          <small>{'0' + (i + 1)}</small>
          {d === 'Everyday' ? 'Everyday meals' : d}
          <Icon name="diagonal" />
        </a>
      ))}
    </>
  )
}
export function Guide({ v }: Props) {
  return (
    <>
      <section className="guide" id="guide">
        <div className="food-photo">
          <img
            loading="lazy"
            width="1881"
            height="836"
            src="/static/biryani.webp"
            srcSet="/static/biryani-compact.webp 850w, /static/biryani.webp 1881w"
            sizes="(max-width: 740px) 100vw, 60vw"
            fetchPriority="low"
            alt="Biryani with long grains, fresh mint and saffron in a copper handi"
          />
        </div>
        <div className="guide-copy">
          <div className="eyeline">
            <span />
            Rice guide
          </div>
          <h2>
            What’s <em>cooking?</em>
          </h2>
          <p>Choose a dish to find a grain that suits it.</p>
          <Dishes v={v} />
        </div>
      </section>
      <section className="trade">
        <div className="eyeline">
          <span />
          Wholesale
        </div>
        <h2>
          For kitchens <em>of every size.</em>
        </h2>
        <p>Buying for a restaurant, a shop or your family? Every pack has one price, however you buy.</p>
        <a href="/wholesale" className="button">
          Wholesale enquiries <Icon />
        </a>
      </section>
    </>
  )
}
export function Drawer({ v }: Props) {
  return (
    <>
      <dialog className="drawer" aria-labelledby="panel-title">
        <div className="drawer-top">
          <h2 id="panel-title" tabIndex={-1}>
            Find my rice
          </h2>
          <button type="button" aria-label="Close panel" data-close="">
            ×
          </button>
        </div>
        <div role="status" className="feedback" />
        <div data-body="" />
      </dialog>
      <div id="chooser" hidden>
        <p className="question">What’s cooking?</p>
        <p>{v.publicOnly ? 'Choose a dish for cooking tips.' : 'Choose a dish to see matching rice and available packs.'}</p>
        <div className="recipes">
          <Dishes v={v} />
        </div>
        <a href="/shop" className="button">
          {v.publicOnly?'View rice guide':'Shop all rice'} <Icon />
        </a>
      </div>
    </>
  )
}
function Card({ v, p, index }: {v:View; p: Offer; index: number }) {
  const early = v.mode === 'shop' && index < 2
  return (
    <article className="product">
      <a className="row" href={detail(p)}>
        <div className="crop">
          {p.asset ? (
            <img
              src={'/photo/' + p.asset + '?size=card'}
              fetchPriority={early ? 'high' : 'low'}
              loading={early ? 'eager' : 'lazy'}
              width="621"
              height="621"
              alt={p.name + ' grains'}
            />
          ) : (
            <Grain />
          )}
          <span className="peek">
            <Icon name="diagonal" />
          </span>
          {!p.available && <span className="out">Sold out</span>}
        </div>
        {p.dish && <small>For {p.dish}</small>}
        <strong>{p.name}</strong>
        <span className="pack-line">
          {p.pack + ((p.options ?? 0) > 1 ? ' · ' + p.options + ' packs' : '')}
        </span>
        <span className="product-price">{amount(v, p)}</span>
      </a>
      {!!p.available && (
        <>
          <a href={detail(p)} className="select-pack" data-open="">
            Choose pack <Icon />
          </a>
          <form method="post" action="/cart/add" className="quick-add">
            <Hidden fields={{ csrf: v.csrf, sku: p.sku, qty: 1 }} />
            <button
              aria-label={'Add ' + p.pack + ' of ' + p.name + ' to cart'}
              title={'Add ' + p.pack + ' to cart'}
            >
              <Icon name="bag" />
              <span>+</span>
            </button>
          </form>
        </>
      )}
    </article>
  )
}
function Listing({ v }: Props) {
  const filtered = v.q || v.stock || v.dish
  const notes = v.publicOnly ? guides.filter(([dish,...text]) =>
    (!v.dish || dish===v.dish) && [dish,...text].join(' ').toLowerCase().includes(v.q.toLowerCase())) : []
  function url(page: number) {
    const params = new URLSearchParams()
    if (v.q) params.set('q', v.q)
    if (v.stock) params.set('stock', v.stock)
    if (v.dish) params.set('dish', v.dish)
    if (page > 1) params.set('page', String(page))
    return '/shop' + (params.size ? '?' + params : '')
  }
  return (
    <>
      {v.mode === 'home' ? (
        <div className="heading" id="collection">
          <div>
            <div className="eyeline">
              <span />
              Our collection
            </div>
            <h2>
              Discover <em>our rice</em>
            </h2>
          </div>
          <a href="/shop">
            View all rice <Icon name="diagonal" />
          </a>
        </div>
      ) : (
        <>
          <h1>{v.title}</h1>
          <div className="dish-tabs">
            <a href="/shop" aria-current={!v.dish ? 'page' : undefined}>
              All rice
            </a>
            {v.dishes.map((d) => (
              <a key={d} href={dishUrl(d)} aria-current={d === v.dish ? 'page' : undefined}>
                {d}
              </a>
            ))}
          </div>
          <form action="/shop" className="search">
            {v.dish && <Hidden fields={{ dish: v.dish }} />}
            <label>
              Search rice
              <input type="search" id="search" name="q" defaultValue={v.q} maxLength={60} />
            </label>
            {!v.publicOnly && <label>
              <input type="checkbox" name="stock" value="1" defaultChecked={!!v.stock} /> In stock
            </label>}
            <button>Search</button>
            <a href="/shop">Reset</a>
          </form>
        </>
      )}
      {v.publicOnly && <p>Online orders are currently closed. Explore our cooking guide by dish.</p>}
      <div className="product-grid">
        {notes.map(([dish,title,body])=><article className="product cooking-note" key={dish}>
          <small>{dish}</small>
          {v.mode==='home'?<h3>{title}</h3>:<h2>{title}</h2>}<p>{body}</p>
        </article>)}
        {!v.publicOnly && v.offers.map((p, i) => (
          <Card v={v} p={p} index={i} key={p.product} />
        ))}
        {!v.offers.length && !notes.length && (
          <div className="empty">
            <Grain />
            <p>
              {filtered ? 'No rice matches your filters.' : 'There’s no rice available to order right now.'}
            </p>
            {filtered && <a href="/shop">Clear filters</a>}
          </div>
        )}
      </div>
      {v.mode === 'shop' && (v.page > 1 || v.more) && (
        <div className="pages">
          {v.page > 1 && (
            <a rel="prev" href={url(v.page - 1)}>
              Previous
            </a>
          )}
          Page {v.page}
          {v.more && (
            <a rel="next" href={url(v.page + 1)}>
              Next
            </a>
          )}
        </div>
      )}
    </>
  )
}
function Detail({ v }: {v:View}) {
  const p = v.item
  return (
    <>
      <div className="breadcrumbs">
        <a href="/">Home</a>
        <span>/</span>
        <a href="/shop">Shop rice</a>
        <span>/</span>
        {p.name}
      </div>
      <div className="detail-layout">
        <div className="detail-photo">
          {p.asset ? (
            <>
              <img
                src={'/photo/' + p.asset}
                alt={p.name + ' grains'}
                width="621"
                height="621"
                fetchPriority="high"
              />
              <button className="zoom" hidden aria-label="Enlarge rice photo">
                <Icon name="search" />
              </button>
              <dialog aria-label={p.name + ' photo'}>
                <img src={'/photo/' + p.asset} alt={p.name + ' grains'} />
                <form method="dialog">
                  <button>Close</button>
                </form>
              </dialog>
            </>
          ) : (
            <Grain />
          )}
        </div>
        <div>
          {p.dish && (
            <div className="eyeline">
              <span />
              For {p.dish}
            </div>
          )}
          <h1>{p.name}</h1>
          {p.description && <p>{p.description}</p>}
          <p className="chosen">{p.pack + ' · ' + v.currency + ' ' + p.price}</p>
          {v.options.length > 1 && (
            <>
              <h2 className="pack-title">Choose a pack</h2>
              <div className="packs">
                {v.options.map((o) => (
                  <a
                    key={o.sku}
                    href={detail(o) + '?option=' + encodeURIComponent(o.sku)}
                    aria-current={o.sku === p.sku ? 'true' : undefined}
                  >
                    <strong>{o.pack}</strong>
                    <span>{amount(v, o) + (o.available ? '' : ' · Sold out')}</span>
                  </a>
                ))}
              </div>
            </>
          )}
          {p.available ? (
            <form action="/cart/add" method="post" className="buy">
              <Hidden fields={{ csrf: v.csrf, sku: p.sku }} />
              <div className="qty">
                <button hidden type="button" data-qty="-1" aria-label="Decrease quantity">
                  −
                </button>
                <input
                  aria-label="Quantity"
                  type="number"
                  name="qty"
                  defaultValue="1"
                  min="1"
                  max="99"
                  required
                />
                <button hidden type="button" data-qty="1" aria-label="Increase quantity">
                  +
                </button>
              </div>
              <button>
                <Icon name="bag" /> Add to cart
              </button>
            </form>
          ) : (
            <p>Sold out</p>
          )}
          {p.tip && (
            <details open>
              <summary>Cooking notes</summary>
              <p>{p.tip}</p>
            </details>
          )}
          <details>
            <summary>Delivery &amp; payment</summary>
            <p>
              Choose an area in your cart to review the delivery fee and total before placing a demo order. No
              actual payment or delivery.
            </p>
          </details>
          <a className="back" href="/shop">
            Back to shop
          </a>
        </div>
      </div>
    </>
  )
}
export function Store({ v }: Props) {
  if (v.mode === 'home' || v.mode === 'shop') return <Listing v={v} />
  if (!v.publicOnly && v.mode === 'detail') return <Detail v={v} />
  const shop = (
    <a href="/shop" className="button">
      Shop rice <Icon />
    </a>
  )
  if (['error', 'thanks'].includes(v.mode))
    return (
      <>
        <h1>{v.title}</h1>
        <p>{v.copy}</p>
        {v.mode === 'error' &&
          (v.path.startsWith('/admin') ? (
            <a href="/admin">Back to operations</a>
          ) : (
            <a href="/cart">Review cart</a>
          ))}{' '}
        {shop}
      </>
    )
  return (
    <div className="editorial">
      <div className="story-image">
        <img
          src={['wholesale', 'policies'].includes(v.mode) ? '/static/rice.webp' : '/static/field.webp'}
          alt=""
        />
      </div>
      <div>
        <div className="eyeline">
          <span />
          Shaukat Rice Traders
        </div>
        <h1>{v.title}</h1>
        {v.demo && ['wholesale', 'contact'].includes(v.mode) ? (
          <>
            <p>
              {v.mode === 'wholesale'
                ? 'One price for retail and wholesale. Tell us what your kitchen needs.'
                : 'Leave a question about our collection or delivery areas.'}
            </p>
            <form method="post" action="/enquiry" className="enquire">
              <Hidden fields={{ csrf: v.csrf, key: v.key }} />
              <label>
                Topic
                <select name="topic">
                  <option>Availability</option>
                  <option>Delivery</option>
                </select>
              </label>
              {v.samples && (
                <>
                  <label>
                    Test name
                    <input name="sender" maxLength={70} placeholder="Sample buyer" required />
                  </label>
                  <label>
                    Message
                    <textarea
                      name="message"
                      maxLength={400}
                      rows={3}
                      required
                      placeholder="Use sample details only"
                    />
                  </label>
                  <Hidden fields={{ purpose: v.mode }} />
                </>
              )}
              <button>{v.samples ? 'Submit enquiry' : 'Submit test enquiry'}</button>
            </form>
            <small>Demo only. Messages stay on this computer.</small>
          </>
        ) : v.demo && v.mode === 'delivery' ? (
          <>
            <p>Cash on delivery · Sample service areas</p>
            {v.areas.length
              ? v.areas.map((a, i) => <p key={i}>{a.area + ' · ' + v.currency + ' ' + a.fee}</p>)
              : 'No areas available.'}
          </>
        ) : (
          <p>{v.display?.[v.mode] || v.copy}</p>
        )}
        {shop}
      </div>
    </div>
  )
}
