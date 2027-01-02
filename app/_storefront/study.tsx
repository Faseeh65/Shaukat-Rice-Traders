'use client'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Pack, type Site, canBuy, productUrl, money, rate } from '../../web/shop'
import { Grain, Icon } from '../shell'
import { Add } from './basket'
import { dishes, dishOf, suggestions } from './dishes'

export function Photo({
  name,
  alt,
  priority = false,
  sizes = '(max-width: 700px) 92vw, 320px',
}: {
  name: string
  alt: string
  priority?: boolean
  sizes?: string
}) {
  const [missing, fail] = useState('')
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const node = image.current
    if (node?.complete && !node.naturalWidth) fail(name)
  }, [name])
  if (missing === name)
    return (
      <span className="no-photo">
        <Grain />
        Photo unavailable
      </span>
    )
  const dish = dishes.some((d) => d.photo === name)
  const raw = name === 'rice'
  const src = '/static/' + name
  return (
    <img
      ref={image}
      width={raw ? 720 : 619}
      height={raw ? 720 : 619}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'low'}
      alt={alt}
      src={src + '.webp'}
      sizes={sizes}
      srcSet={
        dish
          ? src + '-450.webp 450w, ' + src + '.webp 619w'
          : raw
            ? src + '-580.webp 580w, ' + src + '.webp 720w'
            : undefined
      }
      onError={() => fail(name)}
    />
  )
}

export function Study({ pack, hero = false }: { pack: Pack; hero?: boolean }) {
  const [tab, set] = useState(hero ? 0 : 1)
  const dish = dishOf(pack)
  const views = ['The grain', 'The dish', 'The pack']
  const tabs = useRef<HTMLDivElement>(null)
  const caption =
    tab === 0
      ? 'Raw rice · grain study'
      : tab === 1
        ? (dish?.name || 'Rice') + ' · serving suggestion'
        : 'Pack specification · ' + pack.sku
  const fact =
    tab === 0
      ? dish?.goal || 'Inspect the grain before cooking'
      : tab === 1
        ? dish?.reason || 'Check the pack for preparation advice.'
        : pack.pack + ' · ' + money(pack.price) + ' per pack'
  return (
    <div className={'study view-' + tab}>
      <div className="study-tabs" ref={tabs} role="tablist" aria-label="Product views">
        {views.map((name, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === tab}
            tabIndex={tab === i ? 0 : -1}
            id={'tab-' + i}
            aria-controls="study-view"
            onClick={() => set(i)}
            onKeyDown={(e) => {
              const next: Record<string, number> = {
                ArrowLeft: (i + 2) % 3,
                ArrowRight: (i + 1) % 3,
                Home: 0,
                End: 2,
              }
              if (Object.hasOwn(next, e.key)) {
                e.preventDefault()
                set(next[e.key])
                tabs.current?.querySelectorAll('button')[next[e.key]].focus()
              }
            }}
          >
            {name}
          </button>
        ))}
        <span aria-hidden="true" style={{ transform: 'translateX(' + tab * 100 + '%)' }} />
      </div>
      <div id="study-view" role="tabpanel" aria-labelledby={'tab-' + tab} tabIndex={0}>
        <figure className="study-frame" key={tab + pack.sku}>
          {tab === 2 ? (
            <div className="spec">
              <Grain />
              <small>Shaukat Rice Traders</small>
              <strong>{pack.name}</strong>
              <span>{pack.pack}</span>
              <small>{pack.sku}</small>
            </div>
          ) : (
            <Photo
              priority
              name={tab === 0 ? 'rice' : dish?.photo || 'everyday'}
              alt={
                tab === 0
                  ? 'A wooden bowl of raw white rice on a green cloth'
                  : dish?.alt || 'Rice served with dal'
              }
              sizes="(max-width:700px) 94vw, 580px"
            />
          )}
        </figure>
        <div className="study-caption" aria-live="polite">
          <small>{caption}</small>
          <span>{fact}</span>
        </div>
      </div>
    </div>
  )
}

export function Spotlight({
  packs,
  site,
  children,
  finder,
}: {
  packs: Pack[]
  site: Site
  children: ReactNode
  finder: ReactNode
}) {
  const options = dishes.flatMap((d) => suggestions(packs, d.key).slice(0, 1))
  const [sku, pick] = useState('')
  const pack = options.find((p) => p.sku === sku) || options[0] || packs[0]
  const dish = dishOf(pack)
  const position = dish ? dishes.indexOf(dish) + 1 : 1
  return (
    <>
      <div className="hero-copy featured-copy">
        {options.length > 1 ? (
          <label className="dish-switch">
            <span aria-hidden="true">{String(position).padStart(2, '0')} /</span>
            <select aria-label="Choose featured dish" value={pack.sku} onChange={(e) => pick(e.target.value)}>
              {options.map((p) => (
                <option key={p.sku} value={p.sku}>
                  For {dishOf(p)?.name}
                </option>
              ))}
            </select>
            <Icon name="down" />
          </label>
        ) : (
          <div className="eyebrow">{dish ? 'For ' + dish.name : 'Featured rice'}</div>
        )}
        {children}
        <div className="spot-details" aria-live="polite" aria-atomic="true">
          <a className="spot-name" href={productUrl(pack.sku)}>
            {pack.name} <span>· {pack.pack}</span>
          </a>
          <strong>{money(pack.price)}</strong>
          {Number.isFinite(rate(pack)) && <span> {money(rate(pack))} per kg</span>}
        </div>
        <div className="spot-order actions">
          {canBuy(pack, site) ? (
            <Add key={pack.sku} pack={pack} qty={1} />
          ) : (
            <a className="button" href={productUrl(pack.sku)}>
              View pack <Icon />
            </a>
          )}
          <a className="secondary" href={'/wholesale?sku=' + encodeURIComponent(pack.sku)}>
            Plan a bulk order
          </a>
        </div>
        <div className="hero-links">
          <a className="inline-link" href="/shop">
            Shop rice <Icon />
          </a>
          {finder}
        </div>
      </div>
      <div className="spotlight">
        <Study pack={pack} hero />
      </div>
    </>
  )
}
