import { NextRequest, NextResponse } from 'next/server'
import { api, ApiError, cookieName, sessionToken, signOut, dashboard } from '../session'

const login='/admin'
const home='/admin/dashboard'

function go(path:string, token?:string) {
  const response=new NextResponse(null,{status:303,headers:{Location:path,'Cache-Control':'private, no-store'}})
  if (token!==undefined) response.cookies.set(cookieName,token,{
    httpOnly:true, secure:true, sameSite:'lax', path:'/', maxAge:token ? 900 : 0
  })
  return response
}

export async function POST(request:NextRequest) {
  const host=request.headers.get('host')
  const scheme=process.env.VERCEL ? 'https:' : request.nextUrl.protocol
  if (!host || request.headers.get('origin')!==scheme+'//'+host ||
      request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')
    return new NextResponse(null,{status:403})
  if (Number(request.headers.get('content-length'))>8192) return new NextResponse(null,{status:413})
  const body=await request.text()
  if (body.length>8192) return new NextResponse(null,{status:413})
  const form=new URLSearchParams(body)
  const field=(name:string)=>form.get(name)??''
  const action=field('action')
  const token=await sessionToken()
  if (action==='logout') {
    if (token) await signOut(token)
    return go(login,'')
  }
  if (action!=='login' && !token) return go(login+'?notice=expired','')
  let temporary:string|undefined
  try {
    if (action==='login' || action==='password') {
      const email=field('email').trim(), password=field('password')
      if (action==='password') {
        await dashboard(token!)
        const user=await api('/auth/v1/user',token,undefined,'GET')
        if (email.toLowerCase()!==user.email.toLowerCase() || field('new').length<12 ||
            field('new')!==field('confirm')) return go(home+'?notice=password')
      }
      const auth=await api('/auth/v1/token?grant_type=password',undefined,{email,password})
      temporary=auth.access_token
      if (!temporary) return go(login+'?notice=denied','')
      await dashboard(temporary)
      if (action==='password') {
        const current=await api('/auth/v1/user',token,undefined,'GET')
        if (current.id!==auth.user.id) return go(home+'?notice=password')
        await api('/auth/v1/user',temporary,{password:field('new'),current_password:password},'PUT')
        await signOut(token!)
        return go(login+'?notice=changed','')
      }
      const response=go(home,temporary)
      temporary=undefined
      return response
    }
    if (action==='save' && token) {
      const change={sku:field('sku'),name:field('name'),pack:field('pack'),price:field('price'),
        revision:field('revision'),stock:field('stock'),previous:field('previous'),
        published:field('published')==='on'?1:0}
      await api('/rest/v1/rpc/rice_dashboard',token,{change})
      return go(home+'?notice=saved')
    }
    return new NextResponse(null,{status:400})
  } catch(error) {
    const status=error instanceof ApiError ? error.status : 503
    if (status===429) return go(login+'?notice=limit')
    if (status>=500 || status===404) return go(login+'?notice=offline')
    if (action==='password') return go(home+'?notice=password')
    if (action==='save' && status!==401 && status!==403) return go(home+'?notice=conflict')
    return go(login+'?notice=denied','')
  } finally {
    if (temporary) await signOut(temporary)
  }
}
