import {Market} from '../_storefront/market'
import { view } from '../load-view'
import { notFound } from 'next/navigation'
import { Store, Drawer } from '../_storefront/store'
import { Journey, Selection, Dining, Trade } from '../_storefront/journey'
import { Checkout } from '../_training/checkout'
import { Admin, Navigation } from '../admin'
export default async function Page() {
  const v = await view()
  if (v.mode === 'missing') notFound()
  if(v.publicOnly)return <Market v={v}/>
  const home = v.mode === 'home'
  const shop = home || v.mode === 'shop' || v.mode === 'detail'
  const owner = ['admin', 'workspace'].includes(v.mode)
  const checkout = ['cart', 'review', 'receipt'].includes(v.mode)
  return (
    <>
      <main id="main">
        {home && <Journey v={v} />}
        {home && <Selection/>}
        {(!home || !v.publicOnly) && <section className={owner ? 'paper desk' : 'paper'}>
          {!v.publicOnly && owner && <Navigation v={v} />}
          {checkout ? (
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
