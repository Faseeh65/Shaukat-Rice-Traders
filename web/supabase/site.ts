import { hostedKey, hostedUrl, projectUrl } from './project'
import { blankSite, type Site, type Info } from '../shop'
export function localStore(host: string | null) {
  return (
    !process.env.VERCEL &&
    process.env.VERCEL_ENV === 'development' &&
    !!host &&
    /^127\.0\.0\.1:\d+$/.test(host) &&
    process.env.RICE_LOCAL_STORE === 'http://' + host &&
    hostedKey === 'sb_publishable_test'
  )
}
export async function site(host: string | null): Promise<Site> {
  if (!hostedKey || hostedUrl?.replace(/\/$/, '') !== projectUrl) return blankSite
  try {
    const response = await fetch(projectUrl + '/rest/v1/rpc/rice_site', {
      headers: { apikey: hostedKey },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return response.status === 404 ? blankSite : { ...blankSite, status: 'unavailable' }
    const { info, products, sandbox } = await response.json()
    if (!info || !products || (sandbox && !localStore(host))) return blankSite
    return {
      status: 'ready',
      info,
      products,
      sandbox: sandbox === true && localStore(host),
      inbox: !!process.env.RICE_INBOX_KEY && info.inbox === 'open',
    }
  } catch {
    return { ...blankSite, status: 'unavailable' }
  }
}
export async function guestRpc(command: Record<string, unknown>) {
  const key = process.env.RICE_INBOX_KEY
  if (!key || hostedUrl?.replace(/\/$/, '') !== projectUrl) throw Error()
  const response = await fetch(projectUrl + '/rest/v1/rpc/rice_guest', {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}),
    },
    body: JSON.stringify({ command }),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8500),
  })
  if (!response.ok) throw Error()
  return response.json()
}
export function validMessage(d: Info) {
  const valid = (k: string, min: number, max: number) =>
    typeof d[k] === 'string' && d[k].trim().length >= min && d[k].length <= max
  return (
    valid('name', 2, 100) &&
    valid('reply', 6, 150) &&
    /^(\+?\d{7,15}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(d.reply) &&
    (d.topic === 'Wholesale'
      ? valid('city', 2, 90) &&
        valid('rice', 2, 100) &&
        valid('quantity', 2, 70) &&
        /^[1-9]\d*(\.\d+)?\s*(kg|packs?|bags?|tonnes?|tons?)$/i.test(d.quantity)
      : ['General', 'Order help', 'Product'].includes(d.topic) && valid('message', 5, 1200))
  )
}
