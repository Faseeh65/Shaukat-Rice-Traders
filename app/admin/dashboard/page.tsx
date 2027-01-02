import {ProductPhoto} from './product-photo'
import {imageVersions} from '../../../web/supabase/photos'
import { redirect } from 'next/navigation'
import { sessionToken } from '../session'
import { ApiError, dashboard, office, type Pack } from '../../../web/supabase/admin'
import { OfficeApp } from './office'
import '../owner.css'
import './office.css'

export const metadata={title:'Admin dashboard — Shaukat Rice Traders', robots:{index:false,follow:false}}
const messages:Record<string,string>={
  badPhoto:'Pack not saved. Choose a valid JPG, PNG or WebP up to 4 MB and 25 megapixels.',
  photoRetry:'Pack saved, but the photo failed. Open the saved pack and upload the photo again.',
  saved:'Pack saved. Published packs appear in the shop.',
  conflict:'Pack could not be saved. Check the SKU, quantities and latest stock before trying again.',
  password:'Check your email and current password. Enter the same new password twice, using at least 12 characters.'
}

function PackForm({item}:{item?:Pack}) {
  return <form method="post" action="/admin/action" encType={item?undefined:'multipart/form-data'}>
    <input type="hidden" name="action" value="save"/>
    <input type="hidden" name="revision" value={item?.revision??-1}/>
    <input type="hidden" name="previous" value={item?.stock??0}/>
    <label>SKU<input name="sku" required readOnly={!!item} pattern="[A-Za-z0-9_\-]{1,48}" placeholder="BAS-5KG" defaultValue={item?.sku}/></label>
    <label>Rice name<input name="name" required maxLength={100} defaultValue={item?.name}/></label>
    <label>Pack size<input name="pack" required maxLength={40} placeholder="5 kg" defaultValue={item?.pack ?? undefined}/></label>
    <label>Price (PKR)<input type="number" name="price" required min={1} max={100000000} defaultValue={item?.price ?? undefined}/></label>
    <label>Packs on hand<input type="number" name="stock" required min={item?.reserved??0} max={10000000} defaultValue={item?.stock??0}/></label>
    {!item&&<ProductPhoto/>}
    <label><input type="checkbox" name="published" defaultChecked={item?.published}/> Publish in shop</label>
    <button>Save pack</button>
  </form>
}

export default async function AdminDashboard({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  const token=await sessionToken()
  if (!token) redirect('/admin')
  const state=await office(token).catch(error=>{
    if(error instanceof ApiError && error.status===404) return null
    redirect(error instanceof ApiError && [401,403].includes(error.status) ? '/admin?notice=expired' : '/admin?notice=offline')
  })
  const {notice}=await searchParams
  const data=(!state || state.rights.includes('owner')) ? await dashboard(token).catch(()=>{
    redirect('/admin?notice=offline')
  }) : null
  const images=data?await imageVersions(token):{}
  const website=data && <>
    {notice && Object.hasOwn(messages,notice) && <p role="status" className="rice-note">{messages[notice]}</p>}
    <section>
      <h2>Products &amp; stock</h2>
      <p>{data.packs.length} packs · {data.packs.filter(p=>p.published).length} published · <a href="/shop">View shop</a></p>
      <details><summary>Add a pack</summary><PackForm/></details>
      {data.packs.map(item=><details key={item.sku}>
        <summary>{item.name} · {item.pack} · PKR {item.price?.toLocaleString('en-US')} · {item.published?'Published':'Draft'}</summary>
        <p>{item.sku} · {item.stock} on hand · {item.reserved} reserved · {(item.stock??0)-(item.reserved??0)} available</p>
        <ProductPhoto sku={item.sku} revision={Object.hasOwn(images,item.sku)?images[item.sku]:undefined}/>
        {item.editable ? <PackForm item={item}/> : <p>Manage this shared inventory in Supabase.</p>}
      </details>)}
    </section>
    <section>
      <h2>Orders ({data.total})</h2>
      {data.orders.length ? data.orders.map(order=><p key={order.ref}>{order.ref} · {order.status} · {new Date(order.placed ?? 0).toLocaleString('en-GB',{timeZone:'Asia/Karachi'})} PKT</p>) : <p>No orders yet.</p>}
    </section>
  </>
  const account=<>
    {notice==='password'&&<p role="status">{messages.password}</p>}
    <section>
      <details open={notice==='password'}><summary>Change password</summary>
        <form method="post" action="/admin/action">
          <input type="hidden" name="action" value="password"/>
          <label>Admin email<input type="email" name="email" autoComplete="username" required/></label>
          <label>Current password<input type="password" name="password" autoComplete="current-password" required/></label>
          <label>New password (12+ characters)<input type="password" name="new" autoComplete="new-password" minLength={12} required/></label>
          <label>Repeat password<input type="password" name="confirm" autoComplete="new-password" minLength={12} required/></label>
          <button>Save and sign out</button>
        </form>
      </details>
    </section>
  </>
  if(state) return <OfficeApp images={images} initial={state} website={website} account={account} notice={notice}/>
  return <main className="rice-admin limited-office" id="main">
    <div className="rice-heading">
      <h1>Business workspace</h1>
      <form method="post" action="/admin/action"><button name="action" value="logout">Sign out</button></form>
    </div>
    <section role="status">
      <h2>ERP and CRM are unavailable</h2>
      <p>The office database connection is missing. Sales, inventory, customers and finance are unavailable until the office migration is installed. Your website catalogue and account are still accessible.</p>
      <a href="/admin/dashboard">Check connection again</a>
    </section>
    {website}
    {account}
  </main>
}
