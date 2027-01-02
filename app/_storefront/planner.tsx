'use client'
import { useState } from 'react'
import { type Pack, type Site, canBuy, grams, money, planSupply } from '../../web/shop'
import { Enquiry } from './enquiry'
import { Add, Area } from './basket'

export function Planner({ packs, site, chosen }: { packs: Pack[]; site: Site; chosen: string }) {
  const available = packs.filter((p) => p.available && grams(p.pack))
  const [sku, pick] = useState(chosen)
  const [kg, set] = useState('')
  const pack = available.find((p) => p.sku === sku) || available[0]
  const plan = pack && planSupply(kg, pack)
  return (
    <div className="spread trade-desk">
      <div>
        {pack ? (
          <section className="worksheet">
            <span className="eyebrow">Supply worksheet</span>
            <h2>Plan by weight</h2>
            <label>
              Available pack
              <select value={pack.sku} onChange={(e) => pick(e.target.value)}>
                {available.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.name} · {p.pack} · {money(p.price)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Rice needed (kg)
              <input
                type="number"
                inputMode="decimal"
                min="0.001"
                max="999999"
                step="0.001"
                placeholder="Enter kilograms"
                value={kg}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <div aria-live="polite">
              {plan ? (
                <>
                  <h3>
                    {plan.qty} packs · {plan.total} kg
                  </h3>
                  <p>{plan.extra} kg extra, rounded up to whole packs.</p>
                  <p>
                    Before delivery <b>{money(plan.cost)}</b>
                  </p>
                  {canBuy(pack, site) &&
                    (plan.qty <= Math.min(99, pack.capacity ?? 99) ? (
                      <Add key={pack.sku} pack={pack} qty={plan.qty} />
                    ) : (
                      <p>
                        This quantity exceeds the packs available online.{' '}
                        {site.inbox && 'Use the supply request to ask about this amount.'}
                      </p>
                    ))}
                </>
              ) : (
                <p>
                  {kg
                    ? 'Enter a positive weight, up to three decimal places.'
                    : 'We round up to whole packs. The estimate excludes delivery and depends on stock.'}
                </p>
              )}
            </div>
            <Area info={site.info} weight={plan ? plan.total * 1000 : grams(pack.pack)} />
          </section>
        ) : (
          <>
            <h2>Plan a regular supply</h2>
            <p>
              Estimate kilograms per service, then multiply by the number of services between deliveries. Allow
              for busy days and check your storage space.
            </p>
            <a href="/#guide">Choose rice by dish</a>
          </>
        )}
        <p>
          Need the same pack for home? <a href="/shop">Browse the collection</a>
        </p>
      </div>
      {site.inbox ? (
        <Enquiry key={sku} trade packs={packs} sku={sku || pack?.sku || ''} planned={plan ? kg + ' kg' : ''} />
      ) : (
        <section className="sheet">
          <h2>Supply enquiries are paused</h2>
          <p>
            Keep your city, preferred rice, quantity and frequency handy. Check{' '}
            <a href="/faq#trade">trade questions</a> before you plan.
          </p>
        </section>
      )}
    </div>
  )
}

export function DeliveryCheck({ site }: { site: Site }) {
  const [weight, set] = useState('')
  return (
    <div className="sheet">
      <label>
        Basket weight (kg)
        <input
          type="number"
          min="0.001"
          step="0.001"
          value={weight}
          onChange={(e) => set(e.target.value)}
          placeholder="Enter total kg"
        />
      </label>
      {Number(weight) > 0 ? (
        <Area info={site.info} weight={Number(weight) * 1000} />
      ) : (
        <p>Enter a positive weight to check your basket.</p>
      )}
    </div>
  )
}
