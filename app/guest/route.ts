import { NextRequest, NextResponse } from 'next/server'
import { guestRpc, localStore, site, validMessage } from '../../web/supabase/site'
const error = (error: string, status = 400) => NextResponse.json({ error }, { status })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const rates = new Map<string, { start: number; n: number }>()
function blocked(key: string) {
  const now = Date.now()
  for (const [id, bucket] of rates) if (now - bucket.start > 60000) rates.delete(id)
  if (rates.size >= 5000) return true
  const bucket = rates.get(key) || { start: now, n: 0 }
  rates.set(key, bucket)
  return ++bucket.n > 15
}
export async function POST(req: NextRequest) {
  const host = req.headers.get('host')
  const origin = (process.env.VERCEL ? 'https:' : req.nextUrl.protocol) + '//' + host
  if (req.headers.get('origin') !== origin || req.headers.get('content-type') !== 'application/json')
    return error('invalid', 403)
  const guest = req.cookies.get('rice_guest')?.value
  if (!guest || !uuid.test(guest)) return error('expired', 403)
  if (Number(req.headers.get('content-length')) > 20000) return error('invalid', 413)
  try {
    const body = await req.text()
    if (body.length > 20000) return error('invalid', 413)
    const { mode, attempt, details, lines, fee, total, website } = JSON.parse(body)
    if (!uuid.test(attempt) || website) return error('invalid')
    const test = localStore(host)
    if (mode === 'enquiry') {
      if (blocked(process.env.VERCEL ? req.headers.get('x-vercel-forwarded-for') || guest : guest))
        return error('limit', 429)
      if (!(await site(host)).inbox) return error('closed', 403)
      if (
        !details ||
        !validMessage(details) ||
        (details.reference != null &&
          (typeof details.reference !== 'string' || details.reference.length > 80)) ||
        Object.entries(details).some(
          ([k, v]) =>
            ![
              'name',
              'reply',
              'topic',
              'message',
              'city',
              'quantity',
              'rice',
              'frequency',
              'business',
              'reference',
            ].includes(k) ||
            typeof v !== 'string' ||
            v.length > 1200
        )
      )
        return error('invalid')
    } else if (!test || !['order', 'lookup'].includes(mode)) return error('closed', 403)
    if (
      mode === 'order' &&
      (!Array.isArray(lines) ||
        lines.some((l) => !Number.isSafeInteger(l?.qty) || !Number.isSafeInteger(l.price)) ||
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(fee))
    )
      return error('invalid')
    const data = await guestRpc({ mode, attempt, guest, test, details, lines, fee, total })
    return NextResponse.json(data, {
      status: data.error ? 409 : 200,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch {
    return error('retry', 503)
  }
}
