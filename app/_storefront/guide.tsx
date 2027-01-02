'use client'
import { useRef, useState } from 'react'
import { type Site, type Pack, canBuy, rate, money, productUrl } from '../../web/shop'
import { Add } from './basket'
import { dishes, forDish, suggestions } from './dishes'
import { Photo } from './study'
import { Icon } from '../shell'

export function Advice({ index }: { index: number }) {
  const d = dishes[index]
  return (
    <div className="advice">
      <h3>{d.goal}</h3>
      <p>{d.reason}</p>
      <p>
        <b>In the kitchen</b> {d.tip}
      </p>
      <p>
        <b>Watch out</b> {d.mistake}
      </p>
    </div>
  )
}
export function Guide({
  packs,
  site,
  compact = false,
  feature = false,
}: {
  packs: Pack[]
  site: Site
  compact?: boolean
  feature?: boolean
}) {
  const [index, choose] = useState(0)
  const panel = useRef<HTMLDialogElement>(null)
  const current = dishes[index]
  const [pack, alternative] = suggestions(packs, current.key)
  function open(i: number) {
    choose(i)
    panel.current?.showModal()
  }
  return (
    <>
      {feature && (
        <div className="dish-feature">
          <figure>
            <Photo name={current.photo} alt={current.alt} sizes="(max-width:760px) 100vw, 50vw" />
            <figcaption>{current.name} · Serving suggestion</figcaption>
          </figure>
          <div className="dish-copy">
            <div className="eyebrow">The rice guide</div>
            <h2>What’s cooking?</h2>
            <div className="dish-list" role="group" aria-label="Compare rice by dish">
              {dishes.map((d, i) => {
                const [match] = suggestions(packs, d.key)
                return (
                  <button key={d.key} aria-pressed={index === i} onClick={() => choose(i)}>
                    <span>{d.name}</span>
                    <span>{match?.name || d.goal}</span>
                    <span>
                      {match?.available && Number.isFinite(rate(match))
                        ? money(rate(match)) + '/kg'
                        : match && !match.available
                          ? 'Sold out'
                          : ''}
                    </span>
                  </button>
                )
              })}
            </div>
            <div aria-live="polite" aria-atomic="true">
              <h3>{current.goal}</h3>
              <p>{current.tip}</p>
            </div>
            <div className="cluster">
              {pack?.available && (
                <a className="button" href={productUrl(pack.sku)}>
                  {pack.pack} · {money(pack.price)} <Icon />
                </a>
              )}
              <button className="inline-link" onClick={() => open(index)}>
                {current.name} guide <Icon name="diagonal" />
              </button>
            </div>
          </div>
        </div>
      )}
      {!compact && !feature && (
        <button className="finder" data-finder="" onClick={() => open(0)}>
          Help me choose <Icon name="diagonal" />
        </button>
      )}
      {compact && (
        <div className="guide-grid">
          {dishes.map((d, i) => (
            <button key={d.key} data-choice={i} onClick={() => open(i)}>
              <Photo name={d.photo} alt={d.alt} />
              <span>
                {d.name}
                <Icon name="diagonal" />
              </span>
              <small>{d.goal}</small>
            </button>
          ))}
        </div>
      )}
      <dialog className="panel finder-panel" ref={panel} aria-label="Rice guide">
        <div className="panel-top">
          <span className="eyebrow">Rice guide</span>
          <button aria-label="Close guide" onClick={() => panel.current?.close()}>
            ×
          </button>
        </div>
        <div className="cluster">
          {dishes.map((d, i) => (
            <button key={d.key} aria-pressed={i === index} onClick={() => choose(i)}>
              {d.name}
            </button>
          ))}
        </div>
        <div className="guide-intro">
          <Photo name={current.photo} alt={current.alt} />
          <h2>{current.name}</h2>
        </div>
        {pack && (
          <div className="recommend">
            <a href={productUrl(pack.sku)}>
              {pack.name} · {pack.pack} · {money(pack.price)}
              {!pack.available && ' · Sold out'}
            </a>
            {canBuy(pack, site) && <Add key={pack.sku} pack={pack} qty={1} />}
          </div>
        )}
        <Advice index={index} />
        {alternative && (
          <p>
            Also consider{' '}
            <a href={productUrl(alternative.sku)}>
              {alternative.name} · {alternative.pack}
            </a>
          </p>
        )}
        {pack ? (
          <a href={forDish(current.key)}>Shop rice for {current.name.toLowerCase()}</a>
        ) : packs.length ? (
          <a href="/shop">Explore all packs</a>
        ) : (
          <a href="/faq">More cooking advice</a>
        )}
      </dialog>
    </>
  )
}
