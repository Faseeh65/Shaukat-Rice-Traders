import { view } from '../load-view'
import { notFound } from 'next/navigation'
import { origin } from '../public-site'
import { Store, Drawer } from '../_storefront/store'
import { Journey, Selection, Dining, Trade } from '../_storefront/journey'
import { Checkout } from '../_training/checkout'
import { Admin, Navigation } from '../admin'
export default async function Page() {
  const v = await view()
  if (v.mode === 'missing') notFound()
  const home = v.mode === 'home'
  const shop = home || v.mode === 'shop' || v.mode === 'detail'
  const owner = ['admin', 'workspace'].includes(v.mode)
  const checkout = ['cart', 'review', 'receipt'].includes(v.mode)
  return (
    <>
      <main id="main">
        {home && v.publicOnly && origin() && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context':'https://schema.org', '@type':'WebSite', name:'Shaukat Rice Traders', url:origin()+'/'
          }).replace(/</g,'\\u003c') }} />
        )}
        {home && <Journey v={v} />}
        {home && <Selection/>}
        {(!home || !v.publicOnly) && <section className={owner ? 'paper desk' : 'paper'}>
          {!v.publicOnly && owner && <Navigation v={v} />}
          {v.publicOnly && v.mode==='cart' ? (
            <div className="basket-empty"><img src="/static/rice.webp" width="480" height="480" alt=""/><div><div className="folio">Shaukat Rice Traders</div><h1>Your cart is empty.</h1><p>{v.copy}</p><a className="button" href="/shop">Explore rice</a></div></div>
          ) : !v.publicOnly && checkout ? (
            <Checkout v={v} />
          ) : !v.publicOnly && (owner || ['team', 'login'].includes(v.mode)) ? (
            <Admin v={v} />
          ) : (
            <Store v={v} />
          )}
        </section>}
        {home && <><Dining/><Trade/></>}
      </main>
      {shop && <Drawer v={v} />}
    </>
  )
}
