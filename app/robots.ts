import type { MetadataRoute } from 'next'
import { origin,canIndex } from './public-site'
export const dynamic='force-dynamic'
export default function robots(): MetadataRoute.Robots {
  return {rules:{userAgent:'*',allow:'/'},...(canIndex()?{sitemap:origin()+'/sitemap.xml'}:{})}
}
