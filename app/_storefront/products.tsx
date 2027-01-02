'use client'
import { useState, useEffect, useRef } from 'react'
import { guides } from '../public-site'
import { type Pack, type Site, grams, label, money, productUrl, groupPacks, imageUrl } from '../../web/shop'
import { Add, Area } from './basket'

const dishes = ['handi', 'pulao', 'everyday', 'bowls']
export function Card({
  packs,
  site,
  selected,
  query = '',
}: {
  packs: Pack[]
  site: Site
  selected?: string
  query?: string
}) {
  const [sku, choose] = useState(selected || packs.find((p) => p.available)?.sku || packs[0].sku)
  const pack = packs.find((p) => p.sku === sku) || packs[0]
  const [qty, amount] = useState(1)
  const [failed, hide] = useState('')
  const original = pack.imageRevision && imageUrl(pack.sku, pack.imageRevision)
  const i = guides.findIndex((g) => g[0] === pack.dish)
  const illustration = '/static/' + (dishes[i] || 'rice') + '.webp'
  const [missing, mark] = useState('')
  const src = original && missing !== original ? original : illustration
  const image = useRef<HTMLImageElement>(null)
  // An eager image can fail before React attaches the error handler.
  useEffect(() => {
    const node = image.current
    if (node?.complete && !node.naturalWidth) {
      if (src === original) mark(src)
      else hide(src)
    }
  }, [src, original])
  const weight = grams(pack.pack)
  const url = productUrl(pack.sku) + query
  const photo =
    failed === src ? (
      <span className="no-photo">Photo unavailable</span>
    ) : (
      <img
        key={src}
        className={src === original ? 'uploaded-pack' : undefined}
        ref={image}
        width="619"
        height="619"
        loading={selected ? 'eager' : 'lazy'}
        src={src}
        onError={() => (src === original ? mark(src) : hide(src))}
        alt={
          src === original
            ? pack.name + ' · ' + pack.pack
            : i >= 0
              ? label(pack.dish!) + ' serving suggestion'
              : 'Illustrative bowl of rice'
        }
      />
    )
  return (
    <article className={'pack-card' + (selected ? ' product-detail' : '')}>
      {selected ? (
        photo
      ) : (
        <a href={url} aria-label={pack.name + ' · ' + pack.pack}>
          {photo}
        </a>
      )}
      <div>
        <small>
          {pack.dish ? 'For ' + label(pack.dish) : 'Rice collection'} · {sku}
        </small>
        {selected ? (
          <h1>{pack.name}</h1>
        ) : (
          <h3>
            <a href={url}>{pack.name}</a>
          </h3>
        )}
        {packs.length > 1 && (
          <label>
            Pack size
            <select
              value={sku}
              onChange={(e) => {
                choose(e.target.value)
                amount(1)
                if (selected) location.assign(productUrl(e.target.value) + query)
              }}
            >
              {packs.map((p) => (
                <option value={p.sku} key={p.sku}>
                  {p.pack} · {p.sku}
                </option>
              ))}
            </select>
          </label>
        )}
        <div aria-live="polite">
          <strong>
            {pack.pack} · {money(pack.price)}
          </strong>
          <p>
            {weight ? money((pack.price * 1000) / weight) + '/kg · ' : ''}
            {pack.available ? 'In stock' : 'Sold out'}
          </p>
        </div>
        {selected && (
          <>
            {site.sandbox && pack.available && (
              <label>
                Quantity
                <input
                  type="number"
                  value={qty || ''}
                  min="1"
                  max="99"
                  onChange={(e) => amount(Number(e.target.value))}
                />
              </label>
            )}
          </>
        )}
        {site.sandbox && pack.available && weight > 0 ? (
          <div className={selected ? 'sticky-buy' : ''}>
            <Add pack={pack} qty={qty} />
          </div>
        ) : (
          <a href={selected ? '/contact' : url}>{selected ? 'Contact options' : 'View pack →'}</a>
        )}
        {selected && (
          <div className="pack-notes">
            {pack.description && <p>{pack.description}</p>}
            {i >= 0 && <p>{guides[i][2]}</p>}
            <Area info={site.info} weight={qty * weight} />
            <p>
              <a href="/returns">Returns and refunds</a> ·{' '}
              <a href={'/wholesale?sku=' + encodeURIComponent(sku)}>Ask about regular supply</a>
            </p>
          </div>
        )}
      </div>
    </article>
  )
}
export function Grid({
  packs,
  site,
  query = '',
  limit,
}: {
  packs: Pack[]
  site: Site
  query?: string
  limit?: number
}) {
  return (
    <div className="pack-grid">
      {groupPacks(packs)
        .slice(0, limit)
        .map((group) => (
          <Card key={group[0].sku} packs={group} site={site} query={query} />
        ))}
    </div>
  )
}
export function Finder({ packs, site }: { packs: Pack[]; site: Site }) {
  const panel = useRef<HTMLDialogElement>(null)
  const [index, choose] = useState(-1)
  useEffect(() => {
    const dialog = panel.current!
    function open(e: MouseEvent) {
      const link = (e.target as Element)?.closest<HTMLAnchorElement>('[data-finder],[data-choice]')
      if (!link || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      choose(Number(link.dataset.choice ?? -1))
      link.focus({ preventScroll: true })
      dialog.showModal()
    }
    document.addEventListener('click', open)
    return () => document.removeEventListener('click', open)
  }, [])
  const dish = guides[index]?.[0]
  const pack = packs.find((p) => p.available && p.dish === dish)
  return (
    <dialog ref={panel} className="panel finder-panel" aria-label="Find your rice">
      <button onClick={() => panel.current?.close()}>Close ×</button>
      <h2>Find your rice</h2>
      <div className="cluster">
        {guides.map(([d], i) => (
          <button key={d} aria-pressed={index === i} onClick={() => choose(i)}>
            {label(d)}
          </button>
        ))}
      </div>
      {dish && (
        <div>
          {pack && <Card key={pack.sku} packs={[pack]} site={site} />}
          <p>
            <a href={'/shop?dish=' + encodeURIComponent(dish)}>Shop rice for {label(dish).toLowerCase()}</a>
          </p>
          <p>{guides[index][2]}</p>
        </div>
      )}
      <a href="/shop">Shop all rice</a>
    </dialog>
  )
}
