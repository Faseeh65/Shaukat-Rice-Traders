// Runs against a loopback production build only. No external requests or live sales.
const {chromium}=require('./.review/node_modules/playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
process.env.TEMP=process.env.TMP=path.resolve('.review')
const base=process.argv.includes('--candidate')?'http://127.0.0.1:5317':'http://127.0.0.1:5320'
const pages=['/','/shop','/about','/wholesale','/contact','/delivery','/policies','/returns','/privacy','/terms','/faq','/sitemap','/cart','/checkout','/confirmation']
const indexed=pages.slice(0,-3)
const site='https://rice.test'
const active=process.argv.includes('--candidate')
const bad=[]
async function main(){
 const browser=await chromium.launch({args:['--disable-gpu','--renderer-process-limit=2']})
 try{
  const page=await browser.newPage()
  page.setDefaultTimeout(10000)
  const links=new Set(),resources=new Set()
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin!==base){bad.push('external '+u.origin);return route.abort()}
    return route.continue()
  })
  page.on('pageerror',e=>bad.push(e.message))
  page.on('console',m=>{if(m.type()==='error')bad.push(m.text().slice(0,140))})
  page.on('response',r=>{resources.add(r.url());if(r.status()>=400)bad.push(r.status()+' '+r.url())})
  const titles=new Set(),descriptions=new Set()
  for(const url of pages){

    const response=await page.goto(base+url)
    console.log(url,response.status())
    assert.equal(response.status(),200)
    assert.equal(await page.locator('h1').count(),1)
    titles.add(await page.title())
    descriptions.add(await page.locator('meta[name=description]').getAttribute('content'))
    if(url==='/shop')assert.equal(await page.locator('input[type=search],.advanced,.pack-card').count(),0)
    const allowed=active&&indexed.includes(url)
    const meta=await page.locator('meta[name=robots]').getAttribute('content')
    assert.equal(meta.includes('noindex'),!allowed)
    assert.equal(await page.locator('link[rel=canonical]').count(),Number(allowed))
    if(allowed){
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),site+url)
      assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'),site+url)
      assert.ok(await page.locator('meta[property="og:image"]').getAttribute('content'))
      if(url==='/')assert.equal(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent()).url,site+'/')
    }
    const h=response.headers()
    assert.match(h['content-security-policy'],/frame-ancestors 'none'/)
    assert.equal(h['x-content-type-options'],'nosniff')
    assert.match(h['cache-control'],/no-store/)
    assert.equal(await page.locator('meta[name=description]').count(),1)
    assert.equal(await page.locator('form[method=post]').count(),0)
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:844})
      if(url==='/'&&(width===390||width===1440)&&active){
        await page.evaluate(()=>document.fonts.ready)
        await page.screenshot({path:'.review/public-'+width+'.png',fullPage:true,animations:'disabled'})
      }
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))bad.push(url+' overflow '+width)
    }
    for(const link of await page.locator('a[href]').evaluateAll(nodes=>nodes.map(a=>a.href)))links.add(link)
    await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight))
    await page.waitForTimeout(140)
  }
  assert.equal(titles.size,pages.length)
  assert.equal(descriptions.size,pages.length)
  for(const l of links){
    const u=new URL(l)
    assert.equal(u.origin,base)
    const res=await fetch(l)
    if(!res.ok)bad.push('broken '+l)
    if(u.hash&&!(await res.text()).includes('id="'+u.hash.slice(1)+'"'))bad.push('anchor '+l)
  }
  const robots=await (await fetch(base+'/robots.txt')).text()
  assert.match(robots,/Allow: \//)
  assert.equal(robots.includes(site+'/sitemap.xml'),active)
  const xml=await (await fetch(base+'/sitemap.xml')).text()
  const urls=await page.evaluate(text=>{
    const dom=new DOMParser().parseFromString(text,'application/xml')
    if(dom.querySelector('parsererror')||dom.documentElement.localName!=='urlset')throw Error('invalid sitemap')
    return [...dom.querySelectorAll('loc')].map(n=>n.textContent)
  },xml)
  assert.deepEqual(urls,active?indexed.map(x=>site+x):[])
  await page.goto(base+'/checkout')
  for(const mode of ['order','enquiry']){
    const blocked=await page.request.post(base+'/guest',{headers:{Origin:base},data:{mode,attempt:crypto.randomUUID()}})
    assert.equal(blocked.status(),403)
    assert.equal((await blocked.json()).error,'closed')
  }
  const login=await page.goto(base+'/admin')
  assert.equal(login.status(),200)
  assert.equal(await page.locator('form[action="/admin/action"] input[name="password"]').count(),1)
  assert.equal(await page.locator('input[name="email"]').count(),1)
  assert.match(login.headers()['cache-control'],/no-store/)
  const protectedPage=await fetch(base+'/admin/dashboard',{redirect:'manual'})
  assert.equal(protectedPage.status,307)
  assert.equal(protectedPage.headers.get('location'),'/admin')
  assert.equal((await fetch(base+'/admin/action',{method:'POST',body:new URLSearchParams({action:'save'})})).status,403)
  for(const url of ['/team','/receipt','/not-a-page','/shop?dish=unknown','/shop?page=900','/rice/unknown']){
    const res=await fetch(base+url)
    console.log(url,res.status)
    if(res.status!==404)bad.push('expected 404 '+url)
  }
  for(const url of ['/enquiry','/cart/add','/place','/admin']){
    assert.equal((await fetch(base+url,{method:'POST'})).status,405)
  }
  const slash=await fetch(base+'/shop/',{redirect:'manual'})
  assert.equal(slash.status,308)
  assert.equal(slash.headers.get('location'),'/shop')
  const art=await fetch(base+'/static/impression-580.webp')
  assert.match(art.headers.get('cache-control'),/s-maxage=3600/)
  // Fetch adds no-cache to conditional requests. Test the bare validator over HTTP.
  const validated=await new Promise((resolve,reject)=>{
    require('node:http').get(art.url,{headers:{'If-None-Match':art.headers.get('etag')}},res=>{
      res.resume()
      resolve(res.statusCode)
    }).on('error',reject)
  })
  assert.equal(validated,304)
  await page.setViewportSize({width:390,height:844})
  await page.goto(base)
  await page.waitForSelector('html.js')
  await page.locator('[data-choice="1"]').press('Enter')
  await page.locator('.finder-panel[open] h2').filter({hasText:'Pulao'}).waitFor()
  await page.keyboard.press('Escape')
  await page.evaluate(()=>scrollTo(0,0))

  await page.locator('[data-finder]').click()
  await page.locator('.finder-panel[open]').getByRole('button',{name:'Biryani'}).click()
  assert.equal(await page.locator('.finder-panel[open] a[href="/shop?dish=Biryani"]').count(),0)
  await page.locator('.finder-panel[open] a[href="/faq"]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('footer a[href="#top"]').click()
  await page.waitForFunction(()=>scrollY<3)
  await page.locator('.skip').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'main')
  await page.locator('#reduce').click()
  const preference=await page.locator('#reduce').getAttribute('aria-pressed')
  await page.reload()
  await page.waitForSelector('html.js')
  assert.equal(await page.locator('#reduce').getAttribute('aria-pressed'),preference)
  await page.locator('#menu').click()
  await page.locator('nav a[href="/shop"]').click()
  await page.waitForURL(base+'/shop')
  console.log({links:links.size,resources:resources.size,errors:[...new Set(bad)]})
  assert.equal(bad.length,0)
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
