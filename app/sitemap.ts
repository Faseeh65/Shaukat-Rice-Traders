import type { MetadataRoute } from 'next'
import { origin, canIndex, indexPaths } from './public-site'
export const dynamic = 'force-dynamic'
import { readCatalogue } from '../web/supabase/catalogue'
import { productUrl } from '../web/shop'
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!canIndex() || process.env.RICE_LOCAL_STORE) return []
  const products = await readCatalogue()
  return [...indexPaths, ...products.map((p) => productUrl(p.sku))].map((path) => ({ url: origin() + path }))
}
