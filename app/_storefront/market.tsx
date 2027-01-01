import { guides, origin, type PublicView } from '../public-site'
import { directories, Links } from '../shell'
import { Journey, Selection, Dining, Trade, DishPhoto } from './journey'
import { Card, Grid, Finder } from './products'
import { Area, BagSync, Basket, Confirmation } from './basket'
import { Enquiry } from './enquiry'
import { matches, groupKey, channels, label, money, productUrl } from '../../web/shop'
type Props = { v: PublicView }
function query(q: string, dish: string) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (dish) params.set('dish', dish)
  return params.size ? '?' + params : ''
}
function Collection({ v }: { v: PublicView }) {
  const { q, dish, site, catalogue } = v
  const results = catalogue.filter((p) => matches(p, q, dish))
  return (
    <>
      <div className="folio">One price for home and trade</div>
      <h1>Shop rice</h1>
      <form className="find-rice" action="/shop">
        <label>
          Search rice
          <input
            id="search"
            type="search"
            placeholder="Variety, dish or pack"
            name="q"
            maxLength={60}
            defaultValue={q}
          />
        </label>
        {dish && <input type="hidden" name="dish" value={dish} />}
        <button>Search</button>
      </form>
      <div className="cluster filters">
        {guides.map(([d]) => (
          <a key={d} aria-current={d === dish ? 'true' : undefined} href={'/shop' + query(q, d)}>
            {label(d)}
          </a>
        ))}
        <a href="/shop">Reset</a>
      </div>
      {v.failed ? (
        <p role="alert">
          We couldn’t load the collection. <a href={'/shop' + query(q, dish)}>Retry</a>
        </p>
      ) : !catalogue.length ? (
        <p>No packs have been published yet. Explore the cooking guide below.</p>
      ) : (
        <>
          <p>
            {results.length} {results.length === 1 ? 'pack' : 'packs'}
            {dish ? ' for ' + label(dish) : ''}
            {q ? ' matching “' + q + '”' : ''}
          </p>
          {results.length ? (
            <Grid packs={results} site={site} query={query(q, dish)} />
          ) : (
            <p>
              No matches. <a href="/shop">See all rice</a>
            </p>
          )}
        </>
      )}
      <h2>Cooking guide</h2>
      <div className="notes">
        {guides.map(
          ([d, title, copy], i) =>
            (!dish || d === dish) && (
              <details key={d} open={dish === d}>
                <summary>
                  {label(d)}
                  {label(d) === title ? '' : ' · ' + title}
                </summary>
                <DishPhoto index={i} />
                <p>{copy}</p>
                <a href={'/shop' + query('', d)}>Shop rice for {label(d).toLowerCase()}</a>
              </details>
            )
        )}
      </div>
    </>
  )
}
function Information({ v }: Props) {
  const { site, mode, catalogue } = v
  const { info, inbox } = site
  const trade = mode === 'wholesale'
  const links = channels(info)
  const contact = <a href="/contact">Contact us</a>
  const help = (
    <p>
      <Links
        links={{
          '/delivery': 'Delivery',
          '/policies': 'Order policies',
          '/returns': 'Returns',
          '/terms': 'Terms',
          '/contact': 'Contact us',
        }}
      />
    </p>
  )
  if (mode === 'sitemap')
    return (
      <div className="pack-grid">
        {Object.entries(directories).map(([name, links]) => (
          <div key={name}>
            <h2>{name}</h2>
            {name === 'Shop' && <a href="/">Home</a>}
            <Links links={links} />
          </div>
        ))}
        {catalogue.length > 0 && (
          <div>
            <h2>Rice packs</h2>
            {catalogue.map((p) => (
              <a key={p.sku} href={productUrl(p.sku)}>
                {p.name} · {p.pack}
              </a>
            ))}
          </div>
        )}
      </div>
    )
  if (trade || mode === 'contact')
    return (
      <div className="spread">
        <div>
          {trade ? (
            <>
              <h2>From the pantry to the restaurant</h2>
              <p>
                Planning regular deliveries or a large meal? Tell us how much rice you use, where you need it
                and how often. An enquiry creates no order.
              </p>
              <p>
                Home cooks, restaurants and trade buyers pay the same price per listed pack.{' '}
                <a href="/shop">Shop rice</a>
              </p>
            </>
          ) : (
            <p>
              For bulk quantities and recurring supply, visit <a href="/wholesale">wholesale enquiries</a>.
            </p>
          )}
          {links.map(([name, href]) => (
            <p key={href}>
              <a href={href}>{name}</a>
            </p>
          ))}
          {info.hours && <p>Hours · {info.hours}</p>}
          {info.location && <p>{info.location}</p>}
          {!links.length && !inbox && <p>No verified contact channels have been published yet.</p>}
        </div>
        {inbox ? (
          <Enquiry trade={trade} packs={catalogue} sku={v.chosen} />
        ) : (
          <div className="sheet">
            <h2>Online enquiries are closed</h2>
            <p>
              Check our <a href="/faq">frequently asked questions</a> or{' '}
              <a href="/delivery">delivery information</a>.
            </p>
          </div>
        )}
      </div>
    )
  return (
    <div className="reading">
      {mode === 'about' && (
        <div className="spread">
          <div>
            <p>{v.display?.about || v.copy}</p>
            <h2>From dish to grain</h2>
            <p>
              The texture that works for layered biryani is different from the bite you might want in a rice
              bowl. Our guide starts with your dish.
            </p>
            <h2>Packs and supply</h2>
            <p>
              Compare listed weights for a home kitchen or ask about quantities and frequency for a restaurant.
              Check availability before planning a regular supply.
            </p>
            <div className="cluster">
              <a className="button" href="/shop">
                Shop rice
              </a>
              <a href="/wholesale">Wholesale enquiry</a>
            </div>
          </div>
          <img src="/static/sorting.webp" width="619" height="619" alt="Rice grains being examined by hand" />
        </div>
      )}
      {mode === 'delivery' && (
        <>
          {info.area ? (
            <>
              <p>
                {info.area} · {money(Number(info.fee))} per order
                {info.limitKg ? ' · Up to ' + info.limitKg + ' kg' : ''}
              </p>
              <Area info={info} />
            </>
          ) : (
            <p>No delivery areas or fees are currently confirmed.</p>
          )}
          {info.delivery && <p>{info.delivery}</p>}
          {!v.demo && <p>Online ordering is closed.</p>}
          {contact}
        </>
      )}
      {mode === 'policies' && (
        <>
          <h2>Changes and cancellations</h2>
          <p>
            {v.display?.policies ||
              'For an order question, keep your reference and pack details handy. Changes and cancellations need confirmation from the shop.'}
          </p>
          <p>
            For missing or damaged goods, see <a href="/returns">returns and refunds</a>.
          </p>
          {help}
        </>
      )}
      {mode === 'returns' && (
        <>
          <p>
            {info.returns ||
              'For damaged, incorrect or missing goods, keep the pack, any photos and your order reference. Use the contact page to check how to report the issue. Refund eligibility and processing details have not been published.'}
          </p>
          {help}
        </>
      )}
      {mode === 'terms' && (
        <>
          <p>
            Shaukat Rice Traders lists pack weights and prices in Pakistani rupees (PKR). Availability may
            change. The same listed price applies to every buyer. Wholesale enquiries do not reserve stock.
          </p>
          <p>{info.terms || 'Live online ordering is closed. We do not accept payments through this site.'}</p>
          {help}
        </>
      )}
      {mode === 'privacy' && (
        <>
          <p>
            This website uses Vercel for hosting and Supabase for the catalogue, staff sign-in and configured
            enquiry inbox. Admin access uses a session cookie. We do not add advertising trackers.
          </p>
          <p>
            Browser storage remembers motion preferences and cart quantities by pack. Drafts stay in the current
            tab. A temporary cookie links a guest to submissions for up to one day.
          </p>
          <p>
            When enquiries are open, we use your name, reply details, topic and message to handle your question.
            Trade requests may also include a business name, location and supply needs.
          </p>
          {v.demo && (
            <p>
              This local simulation stores synthetic guest names, phone numbers, addresses and order lines until
              fixture cleanup. Do not enter real information.
            </p>
          )}
          <p>
            {info.privacy ||
              'For retention information or a request about your data, check the contact page for available channels.'}
          </p>
          {contact}
        </>
      )}
      {mode === 'faq' && (
        <>
          <h2>Which rice and pack?</h2>
          <p>
            Start with the <a href="/#guide">dish guide</a>. Compare weights and prices in the{' '}
            <a href="/shop">collection</a>. Check the packaging for storage instructions.
          </p>
          <h2>How do I order and pay?</h2>
          <p>
            {v.demo
              ? 'Use guest checkout for offline test orders only.'
              : 'Online orders and payment are closed.'}{' '}
            <a href="/delivery">Check delivery coverage</a>.
          </p>
          <h2>Can I request regular supply?</h2>
          <p>
            Visit <a href="/wholesale">wholesale</a> to check enquiry options. One price applies to every buyer.
          </p>
        </>
      )}
    </div>
  )
}
function Content({ v }: Props) {
  const { mode, site, catalogue } = v
  if (mode === 'shop') return <Collection v={v} />
  if (mode === 'unavailable')
    return (
      <>
        <h1>Collection unavailable</h1>
        <a href={v.path}>Retry</a>
      </>
    )
  if (mode === 'detail') {
    const product = catalogue.find((p) => p.sku === v.sku)!
    const filters = query(v.q, v.dish)
    return (
      <>
        <a href={'/shop' + filters}>← Back to rice</a>
        <Card
          selected={v.sku}
          query={filters}
          packs={catalogue.filter((p) => groupKey(p) === groupKey(product))}
          site={site}
        />
      </>
    )
  }
  if (mode === 'confirmation') return <Confirmation />
  if (mode === 'checkout' || mode === 'cart') {
    if (v.failed && v.demo)
      return (
        <>
          <h1>{v.title}</h1>
          <p>
            Unable to load your cart. <a href={v.path}>Retry</a>
          </p>
        </>
      )
    if (!v.demo)
      return (
        <>
          <h1>{v.title}</h1>
          <p>Online checkout is currently closed.</p>
          <a className="button" href="/shop">
            Explore rice
          </a>
        </>
      )
    return <Basket checkout={mode === 'checkout'} packs={catalogue} info={site.info} />
  }
  return (
    <>
      <div className="folio">Shaukat Rice Traders</div>
      <h1>{v.title}</h1>
      <Information v={v} />
    </>
  )
}
function Structured({ v }: Props) {
  const base = origin()
  if (!base || !v.indexable || v.demo) return null
  const pack = v.catalogue.find((p) => p.sku === v.sku)
  const data =
    v.mode === 'home'
      ? {
          '@type': 'WebSite',
          name: 'Shaukat Rice Traders',
          url: base + '/',
          publisher: { '@type': 'Organization', name: 'Shaukat Rice Traders', url: base + '/about' },
        }
      : {
          '@graph': [
            {
              '@type': 'BreadcrumbList',
              itemListElement: ['/', v.path].map((path, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                name: i ? v.title : 'Home',
                item: base + path,
              })),
            },
            ...(pack
              ? [
                  {
                    '@type': 'Product',
                    name: v.title,
                    sku: pack.sku,
                    description: v.copy,
                    offers: {
                      '@type': 'Offer',
                      url: base + v.path,
                      price: pack.price,
                      priceCurrency: 'PKR',
                      availability: 'https://schema.org/' + (pack.available ? 'InStock' : 'OutOfStock'),
                    },
                  },
                ]
              : []),
          ],
        }
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c'),
      }}
    />
  )
}
export function Market({ v }: Props) {
  const available = v.catalogue.filter((p) => p.available)
  return (
    <main id="main" tabIndex={-1}>
      <BagSync />
      <Structured v={v} />
      {v.mode === 'home' ? (
        <>
          <Journey
            v={v}
            inbox={v.site.inbox}
            featured={
              available.length ? (
                <section className="market-page featured">
                  <div className="folio">In the collection</div>
                  <h2>Rice for your table</h2>
                  <Grid site={v.site} packs={available} limit={4} />
                </section>
              ) : null
            }
          />
          <Selection />
          <Dining />
          <Trade />
          <Finder packs={available} site={v.site} />
        </>
      ) : (
        <section className="market-page">
          <Content v={v} />
        </section>
      )}
    </main>
  )
}
