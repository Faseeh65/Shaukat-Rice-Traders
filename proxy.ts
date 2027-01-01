import { NextResponse, type NextRequest } from 'next/server'
import { publicView, canIndex, origin } from './app/public-site'

export function proxy(req: NextRequest) {
  if (!process.env.VERCEL && process.env.RICE_VIEW_URL) return NextResponse.next()
  const url=req.nextUrl.clone()
  for (const field of ['utm_source','utm_campaign','utm_content','utm_term','utm_medium','_rsc']) url.searchParams.delete(field)
  const path=url.pathname+url.search
  const headers=new Headers(req.headers)
  headers.delete('x-view')
  headers.set('x-store-path',path)
  const nonce=crypto.randomUUID().replaceAll('-','')
  const dev=process.env.NODE_ENV==='development'?" 'unsafe-eval'":''
  const policy="default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-"+nonce+"'"+dev
  headers.set('Content-Security-Policy',policy)
  const adminPost=req.method==='POST' && ['/guest','/admin/action','/admin/office'].includes(url.pathname)
  const response=['GET','HEAD'].includes(req.method) || adminPost
    ? NextResponse.next({request:{headers}})
    : new NextResponse(null,{status:405,headers:{Allow:'GET, HEAD'}})
  if(req.method==='GET' && ['/checkout','/contact','/wholesale'].includes(url.pathname) && !req.cookies.get('rice_guest'))
    response.cookies.set('rice_guest',crypto.randomUUID(),{httpOnly:true,sameSite:'lax',secure:!!process.env.VERCEL||req.nextUrl.protocol==='https:',maxAge:86400,path:'/'})
  response.headers.set('Content-Security-Policy',policy)
  response.headers.set('Cache-Control','private, no-store')
  if (!canIndex() || !publicView(path).indexable || (process.env.VERCEL && url.origin!==origin()))
    response.headers.set('X-Robots-Tag','noindex, nofollow')
  return response
}

export const config={matcher:['/((?!_next/|static/|robots.txt|sitemap.xml|favicon.ico|icon.svg).*)']}
