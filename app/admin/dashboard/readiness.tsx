import { headers } from 'next/headers'
import { grams, channels, groupKey } from '../../../web/shop'
import type { Pack } from '../../../web/supabase/admin'
import { catalogueResult } from '../../../web/supabase/catalogue'
import { site } from '../../../web/supabase/site'

// Owner-only comparison of draft stock with the same read models customers see.
export async function Readiness({ packs }: { packs: Pack[] }) {
  const host = (await headers()).get('host')
  const [rows, settings] = await Promise.all([catalogueResult(), site(host)])
  const { info, products } = settings
  const list = (items: { sku: string }[]) => items.map((p) => p.sku).join(', ') || 'None'
  const published = packs.filter((p) => p.published)
  const seen = new Set(rows?.map((p) => p.sku))
  const groups = new Set(rows?.map((p) => groupKey({ ...p, group: products[p.sku]?.group })))
  return (
    <details>
      <summary>Store readiness · {settings.sandbox ? 'Local preview' : 'Live sales closed'}</summary>
      {rows ? (
        <>
          <p>
            {groups.size} visible varieties · {rows.length} published sizes · {list(rows)}
          </p>
          <p>Marked published but absent from shop · {list(published.filter((p) => !seen.has(p.sku)))}</p>
          <p>
            Missing dish mapping · {list(rows.filter((p) => !(products[p.sku]?.dish || p.dish)))}. Review Pack
            guidance.
          </p>
          <p>
            Front and back photos outstanding · {list(rows)}. Only illustrations and serving suggestions are
            available.
          </p>
        </>
      ) : (
        <p>
          Catalogue {rows === null ? 'request failed' : 'connection missing'}. Check access before publishing.
        </p>
      )}
      <p>Check all catalogue records, including drafts, against labels and stock counts.</p>
      <ul>
        <li>Missing price · {list(packs.filter((p) => !p.price))}</li>
        <li>Missing or unsupported kg weight · {list(packs.filter((p) => !grams(p.pack || '')))}</li>
        <li>Missing stock · {list(packs.filter((p) => p.stock == null))}</li>
        <li>
          Fully reserved or sold out ·{' '}
          {list(packs.filter((p) => p.stock != null && p.stock <= (p.reserved || 0)))}
        </li>
      </ul>
      <p>
        Website settings · {settings.status}. Inbox · {settings.inbox ? 'Open' : 'Closed'}.{' '}
        {channels(info).length} public contact options. The owner must verify reachability and test receipt.
      </p>
      <p>
        Delivery ·{' '}
        {info.area && info.fee
          ? info.area + ' · PKR ' + info.fee + ' per order'
          : 'No fee and service area confirmed'}
        . Confirm limits and timing in Contact &amp; policies.
      </p>
      <p>
        Payment · {settings.sandbox ? 'Offline simulation' : 'No live method'}. No live orders can be placed.
      </p>
      <p>
        Owner review required for terms, privacy and returns, including dates. Missing text ·{' '}
        {['terms', 'privacy', 'returns'].filter((k) => !info[k]).join(', ') || 'None'}.
      </p>
    </details>
  )
}
