import type { PublicView } from '../public-site'
import { channels, money, productUrl, rate, grams } from '../../web/shop'
import { directories, Links, Icon } from '../shell'
import { Planner, DeliveryCheck } from './planner'
import { Enquiry } from './enquiry'
import { Photo } from './study'

type Props = { v: PublicView }
const helpLinks = {
  '/faq': 'FAQs',
  '/delivery': 'Delivery',
  '/policies': 'Order help',
  '/returns': 'Returns',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/contact': 'Contact',
}
function except(links: Record<string, string>, path: string) {
  return Object.fromEntries(Object.entries(links).filter(([href]) => href !== path))
}
function Channels({ v }: Props) {
  const { info } = v.site
  return (
    <div className="channels">
      {channels(info).map(([name, url]) => (
        <a key={url} href={url}>
          {name}
          <Icon name="diagonal" />
        </a>
      ))}
      {info.hours && <p>Hours · {info.hours}</p>}
      {info.location && <p>{info.location}</p>}
    </div>
  )
}
export function Questions({ v, short = false }: Props & { short?: boolean }) {
  const { info, inbox } = v.site
  const available = v.catalogue.filter((p) => p.available && Number.isFinite(rate(p)))
  const first = available[0]
  const second = first && (available.find((p) => rate(p) !== rate(first)) || available[1])
  const example = (p: typeof first) =>
    p.name + ' costs ' + money(p.price) + ' for ' + p.pack + ', or ' + money(rate(p)) + ' per kg.'
  const comparison = first ? ' ' + example(first) + (second ? ' ' + example(second) : '') : ''
  const questions = [
    [
      'Choosing rice',
      'Which rice suits my dish?',
      'Choose long, separate grains for layered biryani, fragrant rice for pulao and a firmer bite for bowls. For dal or curry, look for an even, fluffy texture.',
      '/#guide',
      'Find your rice',
    ],
    [
      'Pack sizes',
      'How do I compare pack prices?',
      'Divide the pack price by its weight in kilograms.' +
        comparison +
        ' Every buyer pays the same price for the same pack.',
      '/shop',
      'Browse rice',
    ],
    [
      'Cooking and storage',
      'How should I prepare and store my rice?',
      'Read the pack for soak time and cooking instructions. Keep dry rice sealed, away from moisture and strong smells.',
      '/#guide',
      'Cooking notes',
    ],
    [
      'Orders and payment',
      'Can I order as a guest?',
      v.demo
        ? 'You can test guest checkout here without an account. The offline payment is simulated and no money changes hands.'
        : 'Online orders and payments are currently closed. You can still use our cooking guide.',
      '/policies',
      'Order help',
    ],
    [
      'Delivery',
      'How much is delivery?',
      info.area
        ? money(Number(info.fee)) +
          ' per order in ' +
          info.area +
          (info.limitKg ? ' up to ' + info.limitKg + ' kg.' : '.')
        : 'Delivery areas and charges are not yet available.',
      '/delivery',
      'Delivery details',
    ],
    [
      'Problems with an order',
      'What if a pack is missing or damaged?',
      'Keep the order reference, pack label and photos of the issue. Note the quantity affected before requesting help.',
      '/returns',
      'Reporting a problem',
    ],
    [
      'Trade',
      'How do I plan a regular order?',
      'Multiply the rice you use per service by the number of services between deliveries. For example, 3 kg across 7 services is 21 kg. Round up to whole packs, then check the delivery weight limit.',
      '/wholesale',
      'Plan by weight',
    ],
    [
      'Trade',
      'Do restaurants pay a different price?',
      'No. The price is the same for a given pack. For recurring supply, prepare your preferred variety, kilograms per delivery, city and frequency.' +
        (inbox ? ' The wholesale form reaches the shop without placing an order.' : ''),
      '/wholesale',
      'Plan supply',
    ],
  ]
  return (
    <div className="questions">
      {questions.map(([group, q, a, href, link], i) =>
        short && ![0, 1, 4].includes(i) ? null : (
          <details key={q} id={group === 'Trade' && questions[i - 1]?.[0] !== 'Trade' ? 'trade' : undefined}>
            <summary>
              {!short && <small>{group}</small>}
              {q}
            </summary>
            <p>{a}</p>
            <a href={href}>{link}</a>
          </details>
        )
      )}
    </div>
  )
}

function Story({ v }: Props) {
  const sizes = Array.from(new Set(v.catalogue.map((p) => p.pack)))
  return (
    <article className="story">
      <div className="spread">
        <div>
          <span className="eyebrow">Our story</span>
          <h1>One price, from home to restaurant.</h1>
          <p className="lead">
            {v.display?.about ||
              'Shaukat Rice Traders serves home cooks, restaurants and wholesale buyers. Whether you need one pack for a family meal or several for service, the price of that pack stays the same.'}
          </p>
        </div>
        <figure>
          <Photo
            name="sorting"
            priority
            alt="White rice falling through a hand"
            sizes="(max-width:750px) 95vw, 580px"
          />
          <figcaption>Grain study · Looking at length and shape</figcaption>
        </figure>
      </div>
      <div className="spread chapter-block">
        <figure>
          <Photo name="handi" alt="Layered biryani in a copper pot" sizes="(max-width:750px) 95vw, 580px" />
          <figcaption>Serving suggestion · Biryani</figcaption>
        </figure>
        <div>
          <h2>What makes a grain work?</h2>
          <p>
            Take biryani. The rice cooks once in water, then again under a lid with the masala. The aim is a
            grain that stays separate through both stages. In pulao, the stock does the work of carrying flavour
            into the rice.
          </p>
          <h3>Planning for a kitchen</h3>
          <p>
            {sizes.length ? 'The current collection includes ' + sizes.join(', ') + '. ' : ''}A kitchen buying
            regularly can start with the number of services between deliveries. Matching that weight to whole
            packs makes the cost easier to compare.
          </p>
          <div className="cluster">
            <a className="button" href="/shop">
              Browse rice
            </a>
            <a href="/wholesale">Plan supply</a>
          </div>
        </div>
      </div>
    </article>
  )
}
function Steps() {
  return (
    <ol className="steps">
      <li>
        <strong>Check the delivery.</strong> Compare the rice name, pack size and quantities with the order.
        Note anything wrong, missing or damaged.
      </li>
      <li>
        <strong>Keep the details.</strong> Save your order reference, packaging and photos of any damage or
        incorrect label.
      </li>
      <li>
        <strong>Request a review.</strong> Give the shop your reference and the quantity affected. Ask for the
        available options before sending goods back.
      </li>
    </ol>
  )
}
function Help({ v }: Props) {
  const { mode, site } = v
  const { info } = site
  const example = v.catalogue.find(
    (p) => p.available && grams(p.pack) && (!info.limitKg || grams(p.pack) <= Number(info.limitKg) * 1000)
  )
  const help = site.inbox || channels(info).length > 0
  if (mode === 'faq') return <Questions v={v} />
  if (mode === 'delivery')
    return (
      <>
        <h2>{info.area || 'Delivery is paused'}</h2>
        {info.area ? (
          <>
            <p>
              {money(Number(info.fee))} per order{info.limitKg ? ' · up to ' + info.limitKg + ' kg' : ''}.{' '}
              {info.delivery}
            </p>
            {example && (
              <p>
                For example, one {example.pack} pack of {example.name} comes to{' '}
                <b>{money(example.price + Number(info.fee))}</b> with delivery in {info.area}.
              </p>
            )}
            <DeliveryCheck site={site} />
          </>
        ) : (
          <p>
            We have no confirmed delivery areas or fees at the moment. Check your pack weight before planning a
            collection or delivery.
          </p>
        )}
        {!v.demo && <p>We are not taking online orders.</p>}
        <a href="/wholesale">Plan quantities for a kitchen</a>
      </>
    )
  if (mode === 'policies')
    return (
      <>
        <h2>Change or cancel an order</h2>
        <p>
          Before submitting, change quantities or remove packs in <a href="/cart">your cart</a>. After
          submission, only the shop can confirm a change.
        </p>
        <p>
          {v.display?.policies ||
            'Have your reference ready and specify which item or quantity you need to change. A request needs confirmation from the shop before you can rely on the change.'}
        </p>
        {help && (
          <a href="/contact">
            {site.inbox ? 'Choose Order help and include your reference' : 'Contact the shop'}
          </a>
        )}
        <h2>Something missing or damaged?</h2>
        <p>
          Keep the packaging and note what arrived. <a href="/returns">See the steps for reporting an issue</a>.
        </p>
        <h2>Before ordering</h2>
        <p>
          Check <a href="/delivery">delivery coverage and charges</a> and read the <a href="/terms">terms</a>.
        </p>
      </>
    )
  if (mode === 'returns')
    return (
      <>
        <h2>Report an issue</h2>
        <Steps />
        {info.returns ? (
          <p>{info.returns}</p>
        ) : (
          <p>Return windows, eligibility and refund methods are not yet available online.</p>
        )}
        {help ? (
          <a href="/contact">Contact the shop</a>
        ) : (
          <p>Online support is currently paused. Keep these details for your enquiry.</p>
        )}
      </>
    )
  if (mode === 'terms')
    return (
      <>
        <h2>Prices and availability</h2>
        <p>
          Shaukat Rice Traders lists weights and prices in Pakistani rupees (PKR). The price per pack is the
          same for all buyers. Stock may change. A wholesale enquiry does not place an order or reserve stock.
        </p>
        <h2>Ordering</h2>
        <p>
          {v.demo
            ? 'Only simulated orders are available here. No payment is collected and nothing will be dispatched.'
            : 'Online orders and payments are closed.'}
        </p>
        {info.terms && <p>{info.terms}</p>}
        <a href="/policies">Changes, cancellations and order help</a>
      </>
    )
  return (
    <>
      <h2>Details you share</h2>
      <p>
        Shaukat Rice Traders uses your name, reply details, message and any order reference to handle enquiries.
        Trade requests can include a business name, city, quantity and delivery schedule.
      </p>
      {v.demo && (
        <p>
          Use fictional information here. The preview stores test contact details, addresses and order lines
          locally until the test records are cleared.
        </p>
      )}
      <h2>Storage and services</h2>
      <p>
        Our hosted website uses Vercel for hosting and Supabase for the catalogue, staff sign-in and enquiry
        inbox. We do not add advertising trackers.
      </p>
      <p>
        Your browser stores cart codes and quantities, your motion preference and drafts in the current tab. A
        guest cookie connects submissions to this browser for up to a day. Staff sign-in uses a separate session
        cookie.
      </p>
      <h2>Questions about your data</h2>
      {info.privacy ? (
        <p>{info.privacy}</p>
      ) : (
        <p>
          For a question about retention, access or deletion, identify the enquiry or order concerned. Never
          include a password.
        </p>
      )}
      {help && <a href="/contact">Contact the shop</a>}
    </>
  )
}
export function Information({ v }: Props) {
  const { site, mode, catalogue } = v
  if (mode === 'about') return <Story v={v} />
  if (mode === 'wholesale')
    return (
      <>
        <span className="eyebrow">Wholesale · Kitchen planning</span>
        <h1>How much rice does your kitchen use?</h1>
        <p className="lead">
          Plan for one service or a regular supply. Every buyer pays the same price for the same pack. An
          enquiry creates no order or reservation.
        </p>
        <Channels v={v} />
        <Planner packs={catalogue} site={site} chosen={v.chosen} />
      </>
    )
  if (mode === 'contact')
    return (
      <div className="spread contact">
        <div>
          <span className="eyebrow">Shaukat Rice Traders</span>
          <h1>Contact us</h1>
          <Channels v={v} />
          {!site.inbox && (
            <p className="lead">
              {channels(site.info).length
                ? 'The online form is closed. Please use a contact option above.'
                : 'We’re not taking enquiries at the moment.'}
            </p>
          )}
          <p>
            For bulk quantities or recurring supply, <a href="/wholesale">plan a wholesale order</a>.
          </p>
          <p>
            For an issue with a delivery, <a href="/returns">check what to keep</a>.
          </p>
        </div>
        {site.inbox ? (
          <Enquiry trade={false} packs={[]} sku="" />
        ) : (
          <div>
            <h2>Common questions</h2>
            <Questions short v={v} />
          </div>
        )}
      </div>
    )
  if (mode === 'sitemap')
    return (
      <>
        <h1>Sitemap</h1>
        <div className="directory-grid">
          {Object.entries(directories).map(([name, links]) => (
            <section key={name}>
              <h2>{name}</h2>
              {name === 'Shop' && <a href="/">Home</a>}
              <Links links={except(links, v.path)} />
            </section>
          ))}
          {catalogue.length > 0 && (
            <section>
              <h2>Rice packs</h2>
              {catalogue.map((p) => (
                <a key={p.sku} href={productUrl(p.sku)}>
                  {p.name} · {p.pack}
                </a>
              ))}
            </section>
          )}
        </div>
      </>
    )
  return (
    <div className="help">
      <div>
        <div className="eyebrow">Customer care</div>
        <h1>{v.title}</h1>
        <div className="help-links" aria-label="Other help pages">
          {Object.entries(helpLinks).map(([path, label]) =>
            path === v.path ? (
              <span key={path} aria-current="page">
                {label}
              </span>
            ) : (
              <a key={path} href={path}>
                {label}
              </a>
            )
          )}
        </div>
      </div>
      <article>
        <Help v={v} />
      </article>
    </div>
  )
}
