'use client'
import { useState, useEffect, useRef } from 'react'
import { type Pack, type Site, groupPacks, canBuy, grams, rate, money, productUrl } from '../../web/shop'
import { Add, Area } from './basket'
import { dishOf } from './dishes'
import { Photo, Study } from './study'
import { Icon } from '../shell'

function Prices({ pack }: { pack: Pack }) {
  return (
    <div className="prices" aria-live="polite">
      <strong>{money(pack.price)}</strong>
      <span>
        {pack.pack}
        {Number.isFinite(rate(pack)) && ' · ' + money(rate(pack)) + '/kg'}
      </span>
    </div>
  )
}
function Sizes({ packs, pack, onPick }: { packs: Pack[]; pack: Pack; onPick: (sku: string) => void }) {
  if (packs.length < 2) return null
  return (
    <label>
      Pack size
      <select value={pack.sku} onChange={(e) => onPick(e.target.value)}>
        {packs.map((p) => (
          <option key={p.sku} value={p.sku}>
            {p.pack} · {p.sku}
            {!p.available ? ' · Sold out' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Grid({
  packs,
  site,
  query = '',
  limit,
  chosen,
}: {
  packs: Pack[]
  site: Site
  query?: string
  limit?: number
  chosen?: string
}) {
  return (
    <div className="pack-grid">
      {groupPacks(packs)
        .slice(0, limit)
        .map((group, index) => (
          <Card
            priority={index === 0 && limit === undefined}
            key={group[0].sku}
            packs={group}
            site={site}
            query={query}
            chosen={chosen}
          />
        ))}
    </div>
  )
}
function Card({
  packs,
  site,
  query,
  chosen,
  priority,
}: {
  packs: Pack[]
  site: Site
  query: string
  chosen?: string
  priority: boolean
}) {
  const [sku, choose] = useState(chosen)
  const pack = packs.find((p) => p.sku === sku) || packs.find((p) => p.available) || packs[0]
  const dish = dishOf(pack)
  const url = productUrl(pack.sku) + query
  function pick(next: string) {
    choose(next)
    const location = new URL(window.location.href)
    location.searchParams.set('size', next)
    history.replaceState(history.state, '', location)
  }
  return (
    <article className="pack-card">
      <a className="product-art" href={url} aria-label={pack.name + ' · ' + pack.pack}>
        <Photo
          priority={priority}
          name={dish?.photo || 'rice'}
          alt={dish?.alt || 'Raw rice in a wooden bowl'}
          sizes="(max-width: 590px) 94vw, (max-width: 940px) 45vw, 310px"
        />
        <span>{dish ? 'Serving suggestion' : 'Rice illustration'}</span>
        <b>{pack.pack}</b>
      </a>
      <div className="card-copy">
        <div className="caption">
          <span>{dish ? 'For ' + dish.name : 'Rice selection'}</span>
          <span>{pack.available ? 'In stock' : 'Sold out'}</span>
        </div>
        <h3>
          <a href={url}>{pack.name}</a>
        </h3>
        <p>{pack.description || dish?.goal || 'See pack details for weight and availability.'}</p>
        <Sizes packs={packs} pack={pack} onPick={pick} />
        {packs.length > 1 && <small>{pack.sku}</small>}
        <Prices pack={pack} />
        {canBuy(pack, site) ? (
          <Add key={pack.sku} pack={pack} qty={1} />
        ) : (
          <a className="button" href={url}>
            {pack.available ? 'View pack' : 'View alternatives'}
            <Icon />
          </a>
        )}
      </div>
    </article>
  )
}

export function Detail({
  packs,
  site,
  selected,
  query,
}: {
  packs: Pack[]
  site: Site
  selected: string
  query: string
}) {
  const pack = packs.find((p) => p.sku === selected)!
  const [qty, amount] = useState(1)
  const [floating, show] = useState(false)
  const purchase = useRef<HTMLDivElement>(null)
  const dish = dishOf(pack)
  useEffect(() => {
    const node = purchase.current
    if (!node) return
    const footer = document.querySelector('footer')!
    function check() {
      const rect = node!.getBoundingClientRect()
      show(rect.bottom < 75 && footer.getBoundingClientRect().top > innerHeight)
    }
    const observer = new IntersectionObserver(check, { rootMargin: '-75px 0px 0px' })
    observer.observe(node)
    observer.observe(footer)
    check()
    return () => observer.disconnect()
  }, [])
  return (
    <div className="product-detail" data-floating={floating}>
      <Study pack={pack} />
      <div className="purchase">
        <div className="eyebrow">
          {dish?.name || 'Rice collection'} · {pack.sku}
        </div>
        <h1>{pack.name}</h1>
        <Prices pack={pack} />
        <p className="stock">{pack.available ? 'In stock' : 'Sold out'}</p>
        <Sizes packs={packs} pack={pack} onPick={(next) => location.assign(productUrl(next) + query)} />
        {canBuy(pack, site) ? (
          <>
            <div className="qty">
              <label>
                Quantity
                <input
                  type="number"
                  value={qty || ''}
                  inputMode="numeric"
                  min={1}
                  max={Math.min(pack.capacity ?? 99, 99)}
                  onChange={(e) => amount(Number(e.target.value))}
                />
              </label>
              <span>
                Line total{' '}
                <b>
                  {Number.isInteger(qty) && qty >= 1 && qty <= Math.min(99, pack.capacity ?? 99)
                    ? money(qty * pack.price)
                    : 'Check quantity'}
                </b>
              </span>
            </div>
            <div className="sticky-buy" ref={purchase}>
              <Add pack={pack} qty={qty} />
            </div>
            {floating && Number.isInteger(qty) && qty > 0 && qty <= Math.min(99, pack.capacity ?? 99) && (
              <div className="floating-buy">
                <span>
                  {qty} × {pack.pack}
                  <b>{money(qty * pack.price)}</b>
                </span>
                <Add pack={pack} qty={qty} />
              </div>
            )}
          </>
        ) : (
          <p>
            {pack.available
              ? 'Online ordering is paused.'
              : 'Check the other packs below or browse the collection.'}{' '}
            <a href="/shop">Browse rice</a>
          </p>
        )}
        <p>{pack.description}</p>
        <Area info={site.info} weight={grams(pack.pack) * qty} />
        <div className="cluster">
          <a href="/returns">Returns and refunds</a>
          {site.inbox && (
            <a href={'/wholesale?sku=' + encodeURIComponent(pack.sku)}>Ask about regular supply</a>
          )}
        </div>
      </div>
    </div>
  )
}
