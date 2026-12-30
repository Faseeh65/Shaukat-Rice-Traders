import { cookies } from 'next/headers'
import { hostedKey, hostedUrl } from '../../web/project'

export const cookieName = '__Host-rice-owner'
export const target = 'https://zxneqfnbwnoidciiybqw.supabase.co'

export type Pack = {
  sku:string, name:string, pack:string, price:number, published:boolean,
  stock:number, reserved:number, editable:boolean, revision:number
}
export type Dashboard = {
  packs:Pack[], total:number, orders:{ref:string,placed:string,status:string}[]
}

export async function sessionToken() {
  return (await cookies()).get(cookieName)?.value
}

export class ApiError extends Error {
  constructor(status:number) {
    super('Supabase request failed')
    this.status=status
  }
  status:number
}

// Never accept an API host, path or key from submitted form fields.
export async function api(path:string, token?:string, data?:unknown, method='POST') {
  const key=hostedKey
  if (!key?.startsWith('sb_publishable_') || hostedUrl?.replace(/\/$/,'')!==target)
    throw new ApiError(503)
  const res=await fetch(target+path, {
    method, cache:'no-store', redirect:'error', signal:AbortSignal.timeout(10000),
    headers: { apikey:key, 'Content-Type':'application/json',
      ...(token ? {Authorization:'Bearer '+token} : {}) },
    body: data===undefined ? undefined : JSON.stringify(data)
  })
  if (!res.ok) throw new ApiError(res.status)
  return res.status===204 ? null : res.json()
}

export async function dashboard(token:string):Promise<Dashboard> {
  return api('/rest/v1/rpc/rice_dashboard',token,{})
}

export async function signOut(token:string) {
  await api('/auth/v1/logout?scope=local',token).catch(()=>undefined)
}
