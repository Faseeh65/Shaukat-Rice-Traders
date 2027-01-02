import { productImage } from './product-image'
import { skuPattern,writeImage } from '../../../web/supabase/photos'
import { NextRequest, NextResponse } from 'next/server'
import { cookieName, sessionToken } from '../session'
import {
  ApiError, dashboard, changePassword, currentUser, authorize, savePack, signIn, signOut,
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
  if(!host||request.headers.get('origin')!==scheme+'//'+host)return new NextResponse(null,{status:403})
  const token=await sessionToken()
  const type=request.headers.get('content-type')?.split(';')[0]
  let form:FormData|URLSearchParams
  let photo:Uint8Array<ArrayBuffer>|null=null
  if(type==='multipart/form-data'){
    if(!token)return new NextResponse(null,{status:403})
    const length=Number(request.headers.get('content-length'))
    if(!Number.isSafeInteger(length)||length<1||length>4194304+16384)return new NextResponse(null,{status:413})
    try{form=await request.formData()}catch{return new NextResponse(null,{status:400})}
    const operation=form.get('action')
    const sku=form.get('sku')
    if(typeof sku!=='string'||!skuPattern.test(sku)||!['save','uploadPhoto','removePhoto'].includes(String(operation)))return new NextResponse(null,{status:400})
    try {
      const { packs } = await dashboard(token)
      if (form.get('source') === 'inventory' && packs.some(pack => pack.sku === sku))
        return new NextResponse(null, { status: 409 })
    } catch {
      return new NextResponse(null, { status: 403 })
    }
    const file=form.get('photo')
    if(file instanceof File&&file.size){
      try{photo=await productImage(file)}catch{
        return operation==='save'?go(home+'?notice=badPhoto'):new NextResponse(null,{status:400})
      }
    }
    if(operation!=='save'){
      if(operation==='uploadPhoto'&&!photo)return new NextResponse(null,{status:400})
      try{
        await writeImage(sku,token,operation==='removePhoto'?null:photo)
        return new NextResponse(null,{status:204})
      }catch{return new NextResponse(null,{status:502})}
    }
  }else{
    if(type!=='application/x-www-form-urlencoded')return new NextResponse(null,{status:403})
    if(Number(request.headers.get('content-length'))>8192)return new NextResponse(null,{status:413})
    const body=await request.text()
    if(body.length>8192)return new NextResponse(null,{status:413})
    form=new URLSearchParams(body)
  }
  const field=(name:string)=>String(form.get(name)??'')
  const action=field('action')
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
      if(photo){
        try{await writeImage(change.sku,token,photo)}
        catch{return go(home+'?notice=photoRetry')}
      }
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
