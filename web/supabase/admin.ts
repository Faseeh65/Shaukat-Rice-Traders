import { hostedKey, hostedUrl, projectUrl } from './project.ts'
import type { Office } from '../office/books'

export type Pack = {
  sku: string
  name: string
  pack: string | null
  price: number | null
  published: boolean
  stock: number | null
  reserved: number | null
  editable: boolean | null
  revision: number
}

type Order = { ref: string; placed: string | null; status: string }
type Dashboard = { packs: Pack[]; total: number; orders: Order[] }
type PackChange = {
  sku: string; name: string; pack: string; price: string
  revision: string; stock: string; previous: string; published: number
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super('Supabase request failed')
    this.status = status
  }
}

// Paths are fixed by the operations below. Never forward credentials to a
// user-supplied URL or accept a redirect from an authentication endpoint.
async function request(path: string, token?: string, data?: unknown, method = 'POST'): Promise<unknown> {
  if (!hostedKey?.startsWith('sb_publishable_') || hostedUrl?.replace(/\/$/, '') !== projectUrl) {
    throw new ApiError(503)
  }
  const response = await fetch(projectUrl + path, {
    method,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey: hostedKey,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  if (!response.ok) throw new ApiError(response.status)
  return response.status === 204 ? null : response.json()
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isPack(p: unknown): p is Pack {
  return record(p) && typeof p.sku === 'string' && typeof p.name === 'string' &&
    (p.pack === null || typeof p.pack === 'string') && typeof p.published === 'boolean' &&
    (p.editable === null || typeof p.editable === 'boolean') && typeof p.revision === 'number' &&
    [p.stock, p.reserved, p.price].every(value => value === null || typeof value === 'number')
}

function isOrder(o: unknown): o is Order {
  return record(o) && typeof o.ref === 'string' && (o.placed === null || typeof o.placed === 'string') &&
    typeof o.status === 'string'
}

export async function dashboard(token: string): Promise<Dashboard> {
  const data = await request('/rest/v1/rpc/rice_dashboard', token, {})
  if (!record(data) || typeof data.total !== 'number' ||
      !Array.isArray(data.packs) || !data.packs.every(isPack) ||
      !Array.isArray(data.orders) || !data.orders.every(isOrder)) throw new ApiError(503)
  return { packs: data.packs, orders: data.orders, total: data.total }
}

export async function office(token: string): Promise<Office> {
  const result = await request('/rest/v1/rpc/rice_office', token, {})
  if (!record(result) || !record(result.config) ||
      !['rights','parties','items','docs','entries','stock','moves','holds','audit','activities','members']
        .every(key=>Array.isArray(result[key]))) throw new ApiError(503)
  return result as Office
}

export async function authorize(token: string) {
  try {
    const result = await request('/rest/v1/rpc/rice_office', token, {command:{kind:'Access'}})
    if (!record(result) || result.authorized !== true) throw new ApiError(503)
  } catch (err) {
    // Keep existing owner access during a rolling deploy before the new RPC exists.
    if (!(err instanceof ApiError) || err.status !== 404) throw err
    await dashboard(token)
  }
}

export async function postOffice(token:string, command:unknown) {
  const result = await request('/rest/v1/rpc/rice_office', token, {command})
  if (!record(result) || typeof result.ref!=='string') throw new ApiError(503)
  return result.ref
}

export async function savePack(token: string, change: PackChange) {
  await request('/rest/v1/rpc/rice_dashboard', token, { change })
}

export async function currentUser(token: string) {
  const user = await request('/auth/v1/user', token, undefined, 'GET')
  if (!record(user) || typeof user.id !== 'string' || typeof user.email !== 'string') throw new ApiError(503)
  return { id: user.id, email: user.email }
}

export async function signIn(email: string, password: string) {
  const result = await request('/auth/v1/token?grant_type=password', undefined, { email, password })
  if (!record(result) || typeof result.access_token !== 'string' || !result.access_token) return null
  if (!record(result.user) || typeof result.user.id !== 'string') {
    await signOut(result.access_token)
    return null
  }
  return { access_token: result.access_token, user: { id: result.user.id } }
}

export async function changePassword(token: string, current: string, password: string) {
  await request('/auth/v1/user', token, { password, current_password: current }, 'PUT')
}

export async function signOut(token: string) {
  await request('/auth/v1/logout?scope=local', token).catch(() => undefined)
}
