import { view } from '../model'
import { Store, Guide, Landing, Drawer } from '../store'
import { Checkout } from '../checkout'
import { Admin, Navigation } from '../admin'
export default async function Page() {
  const v = await view()
  const home = v.mode === 'home'
  const shop = home || v.mode === 'shop' || v.mode === 'detail'
  const owner = ['admin', 'workspace'].includes(v.mode)
  const checkout = ['cart', 'review', 'receipt'].includes(v.mode)
  return (
    <>
      <main id="main">
        {home && <Landing v={v} />}
        <section className={owner ? 'paper desk' : 'paper'}>
          {owner && <Navigation v={v} />}
          {checkout ? (
            <Checkout v={v} />
          ) : owner || ['team', 'login'].includes(v.mode) ? (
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
