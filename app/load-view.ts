import { headers } from 'next/headers'
import { cache } from 'react'
import { publicView, type PublicView } from './public-site'
import { readCatalogue, readShopCopy } from '../web/supabase/catalogue'
import type { View } from './model'

export const view = cache(async (): Promise<View | PublicView> => {
  const h = await headers()
  if (process.env.VERCEL || !process.env.RICE_VIEW_URL) {
    const page = publicView(h.get('x-store-path') ?? '/missing')
    if (page.mode === 'shop') page.catalogue = await readCatalogue()
    if (['home','about','policies'].includes(page.mode)) page.display=await readShopCopy()
    return page
  }
  const id = h.get('x-view')
  if (!id) throw Error('Missing local request context')
  const result = await fetch(process.env.RICE_VIEW_URL, { headers: { 'x-view': id }, cache: 'no-store' })
  if (!result.ok) throw Error('Expired local request context')
  return result.json()
})
