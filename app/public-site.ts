import type { CataloguePack } from '../web/supabase/catalogue'

export type PublicView = ReturnType<typeof publicView>

// The Vercel application has no access to the workstation's local training database.
const publicPages = new Map([
  ['/', ['home','Rice for home and trade','Explore rice for biryani, pulao and everyday meals with Shaukat Rice Traders. Retail and wholesale buyers pay the same price per pack.']],
  ['/shop', ['shop','Rice collection','Choose rice by dish, from biryani and pulao to simple weeknight bowls. Compare cooking notes for your next meal.']],
  ['/about', ['about','About Shaukat Rice Traders','We bring household and trade buyers together in a single rice collection. The same pack carries the same price whether you cook for two or for a restaurant.']],
  ['/wholesale', ['wholesale','Wholesale rice','Planning a larger order? Prepare your preferred rice, pack size, quantity and delivery area. The same pack price applies to retail and wholesale orders. Online enquiries are currently closed.']],
  ['/contact', ['contact','Contact us','Online enquiries are currently closed. Verified contact details will appear here when available.']],
  ['/delivery', ['delivery','Delivery information','Online delivery is currently closed. We will publish eligible areas and fees here before accepting orders.']],
  ['/policies', ['policies','Order policies','We are not accepting online orders. Delivery, cancellation and return terms will be available here before checkout opens.']],
  ['/cart', ['cart','Your cart','Online checkout is currently closed.']],
])
export const guides = [
  ['Biryani','Long, separate grains','Parboil the rice until the centre still has some bite. Drain it before layering so the grains can finish cooking in the steam.'],
  ['Pulao','Aromatic rice','Measure the stock after straining it. Keep the lid closed as the rice cooks so the grains absorb the broth evenly.'],
  ['Everyday','Everyday meals','Rinse gently and let the water drain. After cooking, rest the rice under the lid before loosening the grains with a fork.'],
  ['Rice bowls','Rice bowls','For a firmer base, try brown rice. Allow extra cooking time and add crunchy toppings just before serving.'],
]
export const indexPaths=['/','/shop','/about','/wholesale']
export function origin(){
  const value=process.env.SITE_ORIGIN
  if (!value || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/?$/i.test(value)) return
  return new URL(value).origin
}
export function canIndex(){
  return !!origin() && process.env.ALLOW_INDEXING==='true' &&
    process.env.NODE_ENV==='production' && (!process.env.VERCEL || process.env.VERCEL_ENV==='production')
}
export function publicView(url:string){
  const [path,query]=url.split('?')
  const params=new URLSearchParams(query)
  const page=publicPages.get(path)
  const q=(params.get('q')||'').trim()
  const dish=params.get('dish')||''
  const valid=page && q.length<=60 && (!dish || guides.some(g=>g[0]===dish)) &&
    Array.from(params.keys()).every(k=>path==='/shop' && ['q','dish'].includes(k) && params.getAll(k).length===1)
  const [mode,title,copy]=valid?page:['missing','Page not found','']
  // Only the display fields needed by the public components are populated.
  return { publicOnly:true as const,mode,path,title,copy,count:0,demo:false as const,samples:false,display:null as Record<string,string>|null,
    dishes:guides.map(g=>g[0]),q,dish,stock:'',page:1,more:false,offers:[],catalogue:[] as CataloguePack[],rows:[],areas:[],
    selected_area:'',message:'',indexable:!!valid && !query && indexPaths.includes(path) }
}
