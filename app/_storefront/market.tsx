import { origin, type PublicView } from '../public-site'
import { Icon } from '../shell'
import { productUrl, groupKey, groupPacks, filterQuery, money, rate, type Pack } from '../../web/shop'
import { Area, BagSync, Basket, Confirmation } from './basket'
import { Spotlight, Photo } from './study'
import { Advice, Guide } from './guide'
import { dishes, dishOf } from './dishes'
import { Detail, Grid } from './products'
import { Collection } from './collection'
import { Information, Questions } from './information'
type Props = { v: PublicView }

function Comparison({ packs }: { packs: Pack[] }) {
  const list = groupPacks(packs)
    .map((g) => g[0])
    .filter((p) => Number.isFinite(rate(p)))
    .slice(0, 4)
  if (list.length < 2) return null
  return (
    <div className="compare">
      <h2>Compare the rice</h2>
      {list.map((p) => (
        <a key={p.sku} href={productUrl(p.sku)}>
          <strong>{p.name}</strong>
          <span>{dishOf(p)?.goal || p.pack}</span>
          <span>
            {p.pack} · {money(rate(p))}/kg
          </span>
          <Icon name="diagonal" />
        </a>
      ))}
    </div>
  )
}

function Home({ v }: Props) {
  const { catalogue, display, site } = v
  const available = catalogue.filter((p) => p.available)
  const featured = available.length > 0
  const headline = display?.headline && display?.accent
  const introduction = (
    <>
      <h1 className={headline ? 'custom-headline' : ''}>
        <span>
          {headline ? display.headline : 'Every'}{' '}
          <img src="/static/kernel.svg" alt="" width="110" height="110" />
          {!headline && ' grain'}
        </span>
        {headline ? (
          display.accent
        ) : (
          <>
            has a <em>story.</em>
          </>
        )}
      </h1>
      <p>
        {display?.intro ||
          'Choose rice for biryani, pulao or everyday meals. Every buyer pays the same price for the same pack.'}
      </p>
    </>
  )
  const finder = <Guide packs={catalogue} site={site} />
  const guide =
    featured && available.some((p) => dishOf(p)) ? (
      <section id="guide">
        <Guide feature packs={catalogue} site={site} />
        {available.some((p) => !dishOf(p)) && (
          <div className="wrap">
            <Comparison packs={available} />
          </div>
        )}
      </section>
    ) : (
      <section id="guide" className="wrap chapter-block">
        <div className="eyebrow">The rice guide</div>
        <h2>What’s cooking?</h2>
        <Guide compact packs={catalogue} site={site} />
        <Comparison packs={available} />
      </section>
    )
  return (
    <>
      <section className="hero">
        <div className="wrap hero-layout">
          {featured ? (
            <Spotlight packs={available} site={site} finder={finder}>
              {introduction}
            </Spotlight>
          ) : (
            <>
              <div className="hero-copy">
                <div className="eyebrow">Rice for home &amp; trade</div>
                {introduction}
                <div className="actions">
                  <a className="button" href="/#guide">
                    Explore rice guide <Icon />
                  </a>
                  <a className="secondary" href={site.inbox ? '/wholesale' : '/about'}>
                    {site.inbox ? 'Plan a bulk order' : 'Our story'}
                  </a>
                </div>
                {finder}
              </div>
              <div className="still-life">
                <Photo
                  priority
                  name="rice"
                  alt="Long white grains in a wooden bowl surrounded by rice stalks"
                  sizes="(max-width:700px) 94vw, 580px"
                />
              </div>
            </>
          )}
        </div>
      </section>
      {featured && (
        <section className="wrap chapter-block featured">
          <div className="title-row">
            <div>
              <span className="eyebrow">The collection</span>
              <h2>Explore the range</h2>
            </div>
            <a className="inline-link" href="/shop">
              All rice <Icon />
            </a>
          </div>
          <Grid packs={available} site={site} limit={4} />
        </section>
      )}
      {guide}
      {featured && (
        <section className="wrap trader-note chapter-block">
          <figure>
            <Photo name="sorting" alt="Rice grains falling from a hand" sizes="(max-width:760px) 90vw, 480px" />
            <figcaption>Grain study · Length and shape</figcaption>
          </figure>
          <div>
            <div className="eyebrow">Shaukat Rice Traders</div>
            <h2>From one pot to a full service.</h2>
            <p>
              For biryani, look for grains that stay separate after steaming. For a bowl with dressing, a firmer
              bite matters more. The dish guides the choice, whether you’re cooking for family or filling a
              restaurant order.
            </p>
            <a href="/about" className="inline-link">
              Our story <Icon />
            </a>
          </div>
        </section>
      )}
      <section className="field-note">
        <picture>
          <source media="(max-width: 720px)" srcSet="/static/field-compact.webp" />
          <img
            src="/static/field.webp"
            loading="lazy"
            width="1881"
            height="836"
            alt="Ripening rice panicles in a field at sunset"
          />
        </picture>
        <div className="wrap">
          <div className="eyebrow">Field notes · Rice growing</div>
          <h2>Before the grain.</h2>
          <p>
            As the kernels fill, their weight draws the rice plant down. The green tips turn to gold. Threshing
            separates grain from stalk, and milling reveals the rice beneath the husk.
          </p>
          {!featured && (
            <a href="/about" className="inline-link">
              Our story <Icon />
            </a>
          )}
        </div>
      </section>
      <section className="wrap spread chapter-block">
        <div>
          <div className="eyebrow">For larger kitchens</div>
          <h2>Plan a week’s supply.</h2>
          <p>
            Buying for a restaurant or a family gathering? Start with the weight you need. The price per pack
            stays the same.
          </p>
          <a className="button" href="/wholesale">
            Plan a bulk order <Icon />
          </a>
          {site.info.area && (
            <div className="home-area">
              <Area info={site.info} />
            </div>
          )}
        </div>
        <div>
          <h2>Before you buy</h2>
          <Questions v={v} short />
          <a className="inline-link" href="/faq">
            All questions <Icon />
          </a>
        </div>
      </section>
    </>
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
    const pack = catalogue.find((p) => p.sku === v.sku)!
    const series = catalogue.filter((p) => groupKey(p) === groupKey(pack))
    const other = catalogue
      .filter((p) => groupKey(p) !== groupKey(pack))
      .sort((a, b) => Number(b.available) - Number(a.available))
    const index = dishes.findIndex((d) => d.key === pack.dish)
    return (
      <>
        <div className="crumbs">
          <a href="/">Home</a> / <a href={'/shop' + filterQuery(v.filters)}>Shop rice</a> / {pack.name}
        </div>
        <Detail packs={series} site={site} selected={pack.sku} query={filterQuery(v.filters)} />
        <section className="spread chapter-block rule">
          <div>
            <span className="eyebrow">Cooking notes</span>
            <h2>How it cooks</h2>
            {index >= 0 ? (
              <Advice index={index} />
            ) : (
              <p>
                Use the cooking instructions on your pack and check the <a href="/#guide">rice guide</a> for
                dish ideas.
              </p>
            )}
          </div>
          <div>
            <h2>Pack details</h2>
            <dl className="facts">
              <dt>Weight</dt>
              <dd>{pack.pack}</dd>
              <dt>Pack code</dt>
              <dd>{pack.sku}</dd>
              {pack.dish && (
                <>
                  <dt>Pairs with</dt>
                  <dd>{dishOf(pack)?.name || pack.dish}</dd>
                </>
              )}
              <dt>Storage</dt>
              <dd>Follow the pack label.</dd>
            </dl>
            <a className="inline-link" href="/faq">
              Questions about your rice <Icon />
            </a>
          </div>
        </section>
        {other.length > 0 ? (
          <section className="chapter-block rule">
            <h2>Other rice to consider</h2>
            <Grid packs={other} site={site} limit={3} />
          </section>
        ) : (
          <a href="/#guide">Explore other dishes</a>
        )}
      </>
    )
  }
  if (mode === 'confirmation') return <Confirmation />
  if (mode === 'checkout' || mode === 'cart') {
    if (v.failed)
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
          <p>{site.status === 'ready' ? 'Online orders are paused.' : 'Online checkout is unavailable.'}</p>
          <a className="button" href="/#guide">
            Explore rice guide
          </a>
        </>
      )
    return <Basket checkout={mode === 'checkout'} packs={catalogue} info={site.info} />
  }
  return <Information v={v} />
}
function Structured({ v }: Props) {
  const base = origin()
  if (!base || !v.indexable || v.testStore) return null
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
  return (
    <main id="main" tabIndex={-1}>
      <BagSync />
      <Structured v={v} />
      {v.mode === 'home' ? (
        <Home v={v} />
      ) : (
        <div className="wrap market-page">
          <Content v={v} />
        </div>
      )}
    </main>
  )
}
