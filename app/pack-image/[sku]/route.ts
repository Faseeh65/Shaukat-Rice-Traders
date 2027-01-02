import { sessionToken } from '../../admin/session'
import { readImage } from '../../../web/supabase/photos'

export async function GET(req: Request, { params }: { params: Promise<{ sku: string }> }) {
  const query = new URL(req.url).searchParams
  const preview = query.get('preview') === '1'
  const token = preview ? await sessionToken() : undefined
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })
  if (preview && !token) return missing()
  try {
    const image = await readImage((await params).sku, token, query.get('v'))
    if (image.headers.get('content-type')?.split(';')[0] !== 'image/webp') return missing()
    return new Response(image.body, {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return missing()
  }
}
