import { view } from '../model'
import { notFound } from 'next/navigation'
import { origin } from '../public-site'
import { Store, Guide, Landing, Drawer } from '../store'
import { Checkout } from '../checkout'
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
        {home && <Landing v={v} />}
        <section className={owner ? 'paper desk' : 'paper'}>
          {!v.publicOnly && owner && <Navigation v={v} />}
          {v.publicOnly && v.mode==='cart' ? (
            <><h1>{v.title}</h1><p>{v.copy}</p><a className="button" href="/shop">Explore rice</a></>
          ) : !v.publicOnly && checkout ? (
            <Checkout v={v} />
          ) : !v.publicOnly && (owner || ['team', 'login'].includes(v.mode)) ? (
            <Admin v={v} />
          ) : (
            <Store v={v} />
          )}
        </section>
        {home && <Guide v={v} />}
      </main>
      {shop && <Drawer v={v} />}
    </>
  )
}
