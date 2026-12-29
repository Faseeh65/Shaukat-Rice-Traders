import type { MetadataRoute } from 'next'
import { origin,canIndex,indexPaths } from './public-site'
export const dynamic='force-dynamic'
export default function sitemap(): MetadataRoute.Sitemap {
  return canIndex()?indexPaths.map(path=>({url:origin()+path})):[]
}
