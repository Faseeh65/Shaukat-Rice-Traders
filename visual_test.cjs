const {AxeBuilder}=require('./.review/node_modules/@axe-core/playwright'),sharp=require('./.review/node_modules/sharp');
const assert=require('node:assert/strict')
require('./showroom_fixture.cjs')(async(b,base)=>{
 const errors=[]
 for(const mode of ['normal','static','reduced']){
 const c=await b.newContext({javaScriptEnabled:mode!=='static',reducedMotion:mode==='reduced'?'reduce':'no-preference'});
 const p=await c.newPage();
 p.on('pageerror',e=>errors.push(e.message));
 for(const width of [1440,390,320,360,768,1024,1920,900]){
 await p.setViewportSize({width,height:width===900?400:width===390?844:900});
 await p.goto(base+'/');
 if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth))errors.push(['overflow',mode,width]);
 if(mode==='reduced')assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
 if(width===390 && mode==='static'){
   const menu=p.locator('summary[aria-label="Menu"]')
   await menu.press('Enter')
   assert.ok(await p.locator('nav').isVisible())
   await menu.press('Enter')
   assert.ok(await p.locator('nav').isHidden())
 }
 if([1440,390].includes(width)){
 if(mode==='normal'){
   await p.evaluate(()=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=330}))
   await p.screenshot({path:'.review/grain-mid'+width+'.png',animations:'allow'})
   await p.emulateMedia({reducedMotion:'reduce'})
   await p.waitForFunction(()=>!document.documentElement.classList.contains('animate'))
   assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
   await p.emulateMedia({reducedMotion:'no-preference'})
   await p.waitForTimeout(1100)
 }
 await sharp(await p.screenshot()).resize({width:Math.min(width,1000)}).png().toFile('.review/grain-'+mode+width+'.png');
 if(mode==='normal')for(const v of (await new AxeBuilder({page:p}).analyze()).violations)errors.push([width,v.id,v.nodes.map(n=>n.target)]);
 }
 }
 await p.locator('.hero .button').click();
 await p.locator('#search').fill('test');await p.getByRole('button',{name:'Search',exact:true}).click();
 await p.locator('.bag').click();await p.waitForURL(base+'/cart')
 console.log('PASS',mode,'shopping path')
 await c.close();
 }
 const p=await b.newPage({viewport:{width:390,height:844}})
 await p.route('**/*.webp',route=>route.abort())
 await p.goto(base)
 await p.locator('[data-step="1"]').click()
 await p.locator('.hero[data-scene="biryani"] .button').press('Enter')
 await p.waitForURL(base+'/shop?dish=Biryani')
 await p.locator('a.row').first().press('Enter')
 await p.locator('.buy').waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS widths, reduced motion, keyboard, failed hero image and homepage axe')
}).catch(e=>{console.error(e.message);process.exitCode=1})

