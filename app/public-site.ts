import { blankSite, filterKeys, type Pack } from '../web/shop'

export type PublicView = ReturnType<typeof publicView>

// The Vercel application has no access to the workstation's local training database.
const publicPages = new Map([
  [
    '/',
    [
      'home',
      'Rice for home and trade',
      'Explore rice for biryani, pulao and everyday meals with Shaukat Rice Traders. Retail and wholesale buyers pay the same price per pack.',
    ],
  ],
  [
    '/shop',
    [
      'shop',
      'Rice collection',
      'Choose rice by dish, from biryani and pulao to simple weeknight bowls. Compare cooking notes for your next meal.',
    ],
  ],
  [
    '/about',
    [
      'about',
      'Our story',
      'We bring household and trade buyers together in a single rice collection. The same pack carries the same price whether you cook for two or for a restaurant.',
    ],
  ],
  [
    '/wholesale',
    [
      'wholesale',
      'Wholesale rice',
      'Request regular supply or buy listed packs at the same price as a home buyer.',
    ],
  ],
  ['/contact', ['contact', 'Contact us', 'Reach the shop about a pack, an order or a general question.']],
  ['/delivery', ['delivery', 'Delivery information', 'Check delivery coverage, fees and weight limits.']],
  ['/policies', ['policies', 'Order policies', 'Get help with an order, changes and cancellations.']],
  ['/returns', ['returns', 'Returns and refunds', 'How to report a damaged, missing or incorrect pack.']],
  ['/privacy', ['privacy', 'Privacy', 'How this shop uses and stores visitor information.']],
  ['/terms', ['terms', 'Terms', 'Read the terms for listed packs, orders and trade enquiries.']],
  ['/faq', ['faq', 'Frequently asked questions', 'Choosing rice, buying packs and arranging delivery.']],
  ['/sitemap', ['sitemap', 'Sitemap', 'Browse public pages, rice guides and published packs.']],
  ['/cart', ['cart', 'Your cart', 'Check pack quantities and the cost of your rice.']],
  ['/checkout', ['checkout', 'Guest checkout', 'Review delivery and order details.']],
  ['/confirmation', ['confirmation', 'Order confirmation', 'Review your saved order.']],
])
export const guides = [
  [
    'Biryani',
    'Long, separate grains',
    'Parboil the rice until the centre still has some bite. Drain it before layering so the grains can finish cooking in the steam.',
  ],
  [
    'Pulao',
    'Aromatic rice',
    'Measure the stock after straining it. Keep the lid closed as the rice cooks so the grains absorb the broth evenly.',
  ],
  [
    'Everyday',
    'Everyday meals',
    'Rinse gently and let the water drain. After cooking, rest the rice under the lid before loosening the grains with a fork.',
  ],
  [
    'Rice bowls',
    'Rice bowls',
    'For a firmer base, try brown rice. Allow extra cooking time and add crunchy toppings just before serving.',
  ],
]
export const indexPaths = Array.from(publicPages.keys()).filter(
  (p) => !['/cart', '/checkout', '/confirmation'].includes(p)
)
export function origin() {
  const value = process.env.SITE_ORIGIN
  if (!value || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i.test(value)) return
  return new URL(value).origin
}
export function canIndex() {
  return (
    !process.env.RICE_LOCAL_STORE &&
    !!origin() &&
    process.env.ALLOW_INDEXING === 'true' &&
    process.env.NODE_ENV === 'production' &&
    (!process.env.VERCEL || process.env.VERCEL_ENV === 'production')
  )
}
export function publicView(url: string) {
  const [path, query] = url.split('?')
  const params = new URLSearchParams(query)
  const sku = path.match(/^\/rice\/([a-zA-Z0-9_-]{1,48})$/)?.[1] || ''
  const page = sku ? ['detail', 'Rice pack', 'Choose a pack for your kitchen.'] : publicPages.get(path)
  const q = (params.get('q') || '').trim()
  const rawDish = (params.get('dish') || '').trim().replace(/\s+/g, ' ')
  const dish = rawDish === 'Everyday meals' ? 'Everyday' : rawDish
  const filters = {
    q,
    dish,
    weight: params.get('weight') || '',
    variety: params.get('variety') || '',
    stock: params.get('stock') || '',
    sort: params.get('sort') || '',
  }
  const valid =
    page &&
    q.length <= 60 &&
    filters.weight.length <= 40 &&
    filters.variety.length <= 100 &&
    ['', 'available'].includes(filters.stock) &&
    ['', 'low', 'high'].includes(filters.sort) &&
    (!dish || guides.some((g) => g[0] === dish)) &&
    Array.from(params.keys()).every(
      (k) =>
        (((path === '/shop' || !!sku) && (filterKeys.some((key) => key === k) || k === 'size')) ||
          (path === '/wholesale' && k === 'sku')) &&
        params.getAll(k).length === 1
    )
  const [mode, title, copy] = valid ? page : ['missing', 'Page not found', '']
  // Only the display fields needed by the public components are populated.
  return {
    publicOnly: true as const,
    mode,
    path,
    title,
    copy,
    count: 0,
    sku,
    chosen: params.get('sku') || params.get('size') || '',
    site: blankSite,
    failed: false,
    unconfigured: false,
    filters,
    testStore: false,
    demo: false,
    samples: false,
    display: null as Record<string, string> | null,
    dishes: guides.map((g) => g[0]),
    q,
    dish,
    stock: '',
    page: 1,
    more: false,
    offers: [],
    catalogue: [] as Pack[],
    rows: [],
    areas: [],
    selected_area: '',
    message: '',
    indexable: !!valid && !query && (!!sku || indexPaths.includes(path)),
  }
}
