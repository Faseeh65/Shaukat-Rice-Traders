import { imageVersions } from '../web/supabase/photos'
import { headers } from 'next/headers'
import { cache } from 'react'
import { publicView, type PublicView } from './public-site'
import { catalogueResult, readShopCopy } from '../web/supabase/catalogue'
import { site, localStore } from '../web/supabase/site'
import type { View } from './model'

export const view = cache(async (): Promise<View | PublicView> => {
  const h = await headers()
  if (process.env.VERCEL || !process.env.RICE_VIEW_URL) {
    const page = publicView(h.get('x-store-path') ?? '/missing')
    if (page.path.startsWith('/admin')) return page
    const needsPacks = ['home', 'shop', 'detail', 'sitemap', 'wholesale', 'cart', 'checkout'].includes(
      page.mode
    )
    const [settings, rows, copy, images] = await Promise.all([
      site(h.get('host')),
      needsPacks ? catalogueResult() : [],
      ['home', 'about', 'policies'].includes(page.mode) ? readShopCopy() : null,
      needsPacks ? imageVersions() : null,
    ])
    page.display = copy
    page.site = settings
    page.testStore = localStore(h.get('host'))
    page.demo = settings.sandbox
    page.failed = rows === null
    page.unconfigured = rows === undefined
    page.catalogue = (rows || []).map((p) => {
      const meta = settings.products[p.sku]
      return {
        ...p,
        imageRevision: images && Object.hasOwn(images, p.sku) ? images[p.sku] : undefined,
        dish: meta?.dish || p.dish,
        description: meta?.description || p.description,
        group: meta?.group,
      }
    })
    if (page.sku && page.mode === 'detail') {
      const pack = page.catalogue.find((p) => p.sku === page.sku)
      if (!pack) {
        page.mode = page.failed ? 'unavailable' : 'missing'
        page.title = page.failed ? 'Collection unavailable' : 'Page not found'
        page.indexable = false
      } else {
        page.title = pack.name + ' · ' + pack.pack
        page.copy = pack.description || pack.name + ' · ' + pack.pack + ' · PKR ' + pack.price
      }
    }
    return page
  }
  const id = h.get('x-view')
  if (!id) throw Error('Missing local request context')
  const result = await fetch(process.env.RICE_VIEW_URL, { headers: { 'x-view': id }, cache: 'no-store' })
  if (!result.ok) throw Error('Expired local request context')
  return result.json()
})
