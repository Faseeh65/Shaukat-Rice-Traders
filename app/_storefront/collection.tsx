'use client'
import { useRef } from 'react'
import { type PublicView } from '../public-site'
import { filterPacks, filterQuery, filterKeys } from '../../web/shop'
import { Grid } from './products'
import { dishes } from './dishes'
import { Advice, Guide } from './guide'
import { Icon } from '../shell'
import { Photo } from './study'

export function Collection({ v }: { v: PublicView }) {
  const { catalogue: packs, filters: f, site, dish } = v
  const panel = useRef<HTMLDialogElement>(null)
  const rows = filterPacks(packs, f)
  const current = dishes.findIndex((d) => d.key === dish)
  const query = filterQuery(f)
  const keep = (exclude: string[]) =>
    filterKeys.map((k) =>
      !exclude.includes(k) && f[k] ? <input key={k} type="hidden" name={k} value={f[k]} /> : null
    )
  const picker = (key: 'weight' | 'variety' | 'stock' | 'sort', title: string, options: string[][]) => (
    <label>
      {title}
      <select name={key} defaultValue={f[key]}>
        {options.map(([val, label]) => (
          <option key={val} value={val}>
            {label || val}
          </option>
        ))}
      </select>
    </label>
  )
  const weights = [...new Set(packs.map((p) => p.pack))]
  const names = [...new Set(packs.map((p) => p.name))]
  const advanced = (
    <form
      className="advanced"
      action="/shop"
      onSubmit={(e) => {
        e.preventDefault()
        const params = new URLSearchParams()
        new FormData(e.currentTarget).forEach((value, k) => {
          if (value) params.set(k, String(value))
        })
        location.assign('/shop' + (params.size ? '?' + params : ''))
      }}
    >
      {keep(['weight', 'variety', 'stock', 'sort'])}
      {names.length > 1 && picker('variety', 'Variety', [['', 'All varieties'], ...names.map((n) => [n])])}
      {weights.length > 1 && picker('weight', 'Pack weight', [['', 'All sizes'], ...weights.map((n) => [n])])}
      {picker('stock', 'Availability', [
        ['', 'All packs'],
        ['available', 'In stock'],
      ])}
      {picker('sort', 'Price per kg', [
        ['', 'Featured'],
        ['low', 'Lowest first'],
        ['high', 'Highest first'],
      ])}
      <button>Apply</button>
    </form>
  )
  const clear = '/shop' + filterQuery({ ...f, dish: '' })
  return (
    <>
      <div className="title-row">
        <div>
          <span className="eyebrow">The collection</span>
          <h1>{packs.length ? 'Shop rice' : 'Rice by dish'}</h1>
        </div>
        {packs.length > 0 && (
          <form className="find-rice" action="/shop">
            {keep(['q'])}
            <input
              id="search"
              type="search"
              name="q"
              placeholder="Search variety, dish or weight"
              aria-label="Search rice"
              defaultValue={f.q}
              maxLength={60}
            />
            <button aria-label="Search">
              <Icon name="search" />
            </button>
          </form>
        )}
      </div>
      {v.failed ? (
        <p role="alert" id="search" tabIndex={-1}>
          We couldn’t load the collection. <a href={'/shop' + query}>Retry</a>
        </p>
      ) : !packs.length ? (
        <p id="search" tabIndex={-1}>
          {v.unconfigured ? 'Online shopping is currently unavailable.' : 'There are no packs on sale today.'}{' '}
          Explore four ways to cook rice.
        </p>
      ) : (
        <>
          {!v.demo && (
            <p>
              {site.status === 'ready' ? 'Online ordering is paused.' : 'Online ordering is unavailable.'} You
              can still compare packs.
            </p>
          )}
          <div className="filter-bar">
            <div className="cluster dishes">
              <a aria-current={!dish ? 'true' : undefined} href={clear}>
                All rice
              </a>
              {dishes.map((d) => (
                <a
                  key={d.key}
                  aria-current={dish === d.key ? 'true' : undefined}
                  href={dish === d.key ? clear : '/shop' + filterQuery({ ...f, dish: d.key })}
                >
                  {d.name}
                </a>
              ))}
              <button className="filter-trigger" onClick={() => panel.current?.showModal()}>
                Filters &amp; sort
              </button>
            </div>
          </div>
          <div className="wide-filters">{advanced}</div>
          <dialog ref={panel} className="panel filters-panel" aria-label="Filters and sorting">
            <div className="panel-top">
              <h2>Filters &amp; sort</h2>
              <button aria-label="Close filters" onClick={() => panel.current?.close()}>
                ×
              </button>
            </div>
            {advanced}
            <a href="/shop">Reset</a>
          </dialog>
          <div className="results-bar" id="results" tabIndex={-1}>
            <strong>
              {rows.length} {rows.length === 1 ? 'pack' : 'packs'}
            </strong>
            {filterKeys.map(
              (k) =>
                f[k] && (
                  <a key={k} href={'/shop' + filterQuery({ ...f, [k]: '' })}>
                    {k === 'sort' ? 'Price/kg · ' + f[k] : f[k]} ×
                  </a>
                )
            )}
            {query && <a href="/shop">Reset all</a>}
          </div>
          {rows.length ? (
            <Grid packs={rows} site={site} query={query} chosen={v.chosen} />
          ) : (
            <p>
              No matches. <a href={dish ? clear : '/shop'}>{dish ? 'Clear dish filter' : 'See all rice'}</a>
            </p>
          )}
        </>
      )}
      {current >= 0 && (
        <section className="selected-guide">
          <Photo name={dishes[current].photo} alt={dishes[current].alt} />
          <div>
            <div className="eyebrow">{dishes[current].name} · cooking guide</div>
            <Advice index={current} />
            {rows.length ? (
              <a href="#results">See matching packs ↑</a>
            ) : packs.length ? (
              <a href={clear}>Clear dish filter</a>
            ) : (
              <a href="/#guide">Explore the rice guide</a>
            )}
          </div>
        </section>
      )}
      {current < 0 && (
        <section className="chapter-block" id="guide">
          <h2>Choose by dish</h2>
          <Guide packs={packs} site={site} compact />
        </section>
      )}
    </>
  )
}
