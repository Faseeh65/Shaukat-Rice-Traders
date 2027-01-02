import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { view } from './load-view'
import { origin, canIndex } from './public-site'
import { Header, Footer } from './shell'
import Enhance from './enhance'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> {
  const v = await view()
  const title =
    v.title + (v.mode === 'shop' && v.page > 1 ? ' · Page ' + v.page : '') + ' — Shaukat Rice Traders'
  const description =
    v.mode === 'home'
      ? v.display?.intro || 'Rice for home and trade. One price for retail and wholesale.'
      : v.mode === 'shop'
        ? 'Compare rice varieties, pack sizes and availability. Retail and wholesale buyers see the same price.'
        : !v.publicOnly && v.mode === 'detail'
          ? [v.item.name, v.item.pack, v.currency, v.item.price, v.item.available ? '' : 'Sold out']
              .join(' ')
              .trim()
          : undefined
  if (v.publicOnly && v.indexable) {
    const canonical = origin() ? origin() + v.path : undefined
    const image = origin() + '/static/impression-1024.webp'
    return {
      title,
      description: v.copy,
      robots: { index: canIndex(), follow: canIndex() },
      ...(canonical
        ? {
            alternates: { canonical },
            openGraph: {
              title,
              description: v.copy,
              siteName: 'Shaukat Rice Traders',
              type: 'website',
              url: canonical,
              images: [
                {
                  url: image,
                  width: 1024,
                  height: 1024,
                  alt: 'An illustrated rice landscape inside a single grain',
                },
              ],
            },
            twitter: { card: 'summary_large_image', title, description: v.copy, images: [image] },
          }
        : {}),
    }
  }
  return { title, description: v.publicOnly ? v.copy : description, robots: { index: false, follow: false } }
}
export default async function Layout({ children }: { children: ReactNode }) {
  const v = await view()
  if (v.publicOnly && (v.path === '/admin' || v.path.startsWith('/admin/'))) {
    return (
      <html lang="en">
        <body className={v.path === '/admin' ? 'signin-body' : 'office-body'}>{children}</body>
      </html>
    )
  }
  const owner = ['admin', 'workspace'].includes(v.mode)
  return (
    <html lang="en">
      <head>
        {v.publicOnly && (
          <link
            rel="preload"
            href="/static/fonts/dm-sans-latin-wght-normal.woff2"
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        )}
        <link
          rel="preload"
          href="/static/fonts/instrument-serif-latin-400-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {v.publicOnly && v.mode === 'home' && (
          <link
            rel="preload"
            as="image"
            href="/static/rice-580.webp"
            imageSrcSet="/static/rice-580.webp 580w, /static/rice.webp 720w"
            imageSizes="(max-width:700px) 94vw, 580px"
          />
        )}
        {(v.publicOnly
          ? ['market']
          : [
              'site',
              'collection',
              ...(['admin', 'workspace', 'team'].includes(v.mode) ? ['desk'] : []),
              'atelier',
              'checkout',
              'journey',
            ]
        ).map((name) => (
          <link key={name} rel="stylesheet" href={'/static/' + name + '.css'} />
        ))}
      </head>
      <body id="top" className={(v.publicOnly ? 'market ' : '') + 'page-' + v.mode + (owner ? ' owner' : '')}>
        <Header v={v} />
        {children}
        <Footer v={v} />
        <Enhance />
      </body>
    </html>
  )
}
