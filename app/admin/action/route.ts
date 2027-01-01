import { NextRequest, NextResponse } from 'next/server'
import { cookieName, sessionToken } from '../session'
import {
  ApiError, changePassword, currentUser, authorize, savePack, signIn, signOut,
} from '../../../web/supabase/admin'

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
  try {
    if (action === 'login' || action === 'password') {
      const email = field('email').trim()
      const password = field('password')
      let ownerId: string | undefined
      if (action === 'password' && token) {
        await authorize(token)
        const user = await currentUser(token)
        if (email.toLowerCase() !== user.email.toLowerCase() ||
            field('new').length < 12 || field('new') !== field('confirm')) {
          return go(home + '?notice=password')
        }
        ownerId = user.id
      }

      const auth = await signIn(email, password)
      if (!auth) return go(login + '?notice=denied', '')
      let keepSession = false
      try {
        await authorize(auth.access_token)
        if (action === 'password') {
          if (!token || !ownerId || ownerId !== auth.user.id) return go(home + '?notice=password')
          await changePassword(auth.access_token, password, field('new'))
          await signOut(token)
          return go(login + '?notice=changed', '')
        }
        const response = go(home, auth.access_token)
        keepSession = true
        return response
      } finally {
        if (!keepSession) await signOut(auth.access_token)
      }
    }
    if (action==='save' && token) {
      const change={sku:field('sku'),name:field('name'),pack:field('pack'),price:field('price'),
        revision:field('revision'),stock:field('stock'),previous:field('previous'),
        published:field('published')==='on'?1:0}
      await savePack(token, change)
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
  }
}
