import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { view } from './model'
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
        : v.mode === 'detail'
          ? [v.item.name, v.item.pack, v.currency, v.item.price, v.item.available ? '' : 'Sold out']
              .join(' ')
              .trim()
          : undefined
  return { title, description, robots: { index: false, follow: false } }
}
export default async function Layout({ children }: { children: ReactNode }) {
  const v = await view()
  const owner = ['admin', 'workspace'].includes(v.mode)
  return (
    <html lang="en">
      <head>
        <link
          rel="preload"
          href="/static/fonts/cormorant-garamond-latin-500-normal.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        {[
          'site',
          'collection',
          ...(['admin', 'workspace', 'team'].includes(v.mode) ? ['desk'] : []),
          'atelier',
          'checkout',
        ].map((name) => (
          <link key={name} rel="stylesheet" href={'/static/' + name + '.css'} />
        ))}
      </head>
      <body id="top" className={'page-' + v.mode + (owner ? ' owner' : '')}>
        <Header v={v} />
        {children}
        <Footer v={v} />
        <Enhance />
      </body>
    </html>
  )
}
