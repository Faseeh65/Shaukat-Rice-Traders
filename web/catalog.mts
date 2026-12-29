export type Pack = {
  name: string
  pack: string
  sku: string
  product: string
  available: number
  price: number
  asset: string | null
  dish: string | null
  options?: number
}
const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export function escape(value: string) {
  return value.replace(/[&<>"']/g, (c) => escapes[c])
}
const path = (p: Pack) => '/rice/' + encodeURIComponent(p.product)
const selection = (p: Pack) => path(p) + '?option=' + encodeURIComponent(p.sku)

// Offline candidates only. A local sample store has no approved publishing origin.
export function candidate(origin: string, products: Pack[][]) {
  if (!/^https:\/\/[a-z0-9.-]+\.test$/.test(origin)) throw Error('Use an isolated test origin')
  const urls = new Set([origin + '/'])
  const graphs = []
  const groups = new Set<string>()
  for (const packs of products) {
    const first = packs[0]
    if (!first || !first.product || !first.name) continue
    if (groups.has(first.product)) throw Error('Duplicate group')
    groups.add(first.product)
    const canonical = origin + path(first)
    urls.add(canonical)
    if (
      packs.some(
        (p) =>
          p.product !== first.product ||
          p.name !== first.name ||
          !p.sku ||
          !p.asset ||
          !p.pack ||
          !Number.isSafeInteger(p.price) ||
          p.price <= 0 ||
          ![0, 1].includes(p.available),
      )
    )
      continue
    graphs.push({
      canonical,
      schema: {
        '@context': 'https://schema.org',
        '@type': 'ProductGroup',
        name: first.name,
        productGroupID: first.product,
        url: canonical,
        variesBy: ['https://schema.org/size'],
        hasVariant: packs.map((p) => ({
          '@type': 'Product',
          sku: p.sku,
          name: p.name + ' ' + p.pack,
          size: p.pack,
          image: origin + '/photo/' + encodeURIComponent(p.asset!),
          url: origin + selection(p),
          offers: {
            '@type': 'Offer',
            price: p.price,
            priceCurrency: 'PKR',
            url: origin + selection(p),
            availability: 'https://schema.org/' + (p.available ? 'InStock' : 'OutOfStock'),
          },
        })),
      },
    })
  }
  for (let n = 1; n <= Math.ceil(groups.size / 6); n++)
    urls.add(origin + '/shop' + (n === 1 ? '' : '?page=' + n))
  return {
    graphs,
    sitemap:
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      [...urls].map((url) => '<url><loc>' + escape(url) + '</loc></url>').join('') +
      '</urlset>',
  }
}
