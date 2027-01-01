import { NextRequest, NextResponse } from 'next/server'
import { sessionToken } from '../session'
import { ApiError, office, postOffice } from '../../../web/supabase/admin'

export async function POST(req: NextRequest) {
  const origin = (process.env.VERCEL ? 'https:' : req.nextUrl.protocol) + '//' + req.headers.get('host')
  if (req.headers.get('origin') !== origin || req.headers.get('content-type') !== 'application/json')
    return new NextResponse(null, { status: 403 })
  const token = await sessionToken()
  if (!token) return new NextResponse(null, { status: 401 })
  if (Number(req.headers.get('content-length')) > 131072) return new NextResponse(null, { status: 413 })
  const text = await req.text()
  if (text.length > 131072) return new NextResponse(null, { status: 413 })
  try {
    const command: unknown = JSON.parse(text)
    if (command === null) return NextResponse.json(await office(token))
    const ref = await postOffice(token, command)
    return NextResponse.json({ ref })
  } catch (error) {
    return new NextResponse(null, {
      status: error instanceof ApiError ? error.status : error instanceof SyntaxError ? 400 : 503,
    })
  }
}
