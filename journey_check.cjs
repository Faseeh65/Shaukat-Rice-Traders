// Review the production build locally. No credentials, orders or third-party calls.
const {chromium}=require('./.review/node_modules/playwright')
const sharp=require('./.review/node_modules/sharp')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
process.env.TEMP=process.env.TMP=path.resolve('.review')
const base='http://127.0.0.1:5320'
const sizes=[[360,800],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080]]
;(async()=>{
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
const ctx=await browser.newContext()
const p=await ctx.newPage()
const errors=[],results=[]
p.on('pageerror',e=>errors.push(e.message))
p.setDefaultTimeout(10000)
for(const [width,height] of sizes){
 await p.setViewportSize({width,height})
 await p.goto(base)
 await p.waitForSelector('.film.running.gpu')
 await p.evaluate(()=>document.fonts.ready)
 await p.waitForTimeout(1170)
 const data=await p.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect()
   return {overflow:document.documentElement.scrollWidth-innerWidth,center:Math.round(box('.kernel').x+box('.kernel').width/2-innerWidth/2),
   button:box('.hero .button').bottom<=innerHeight&&box('.hero .button').top>=0,
   renderer:document.querySelector('canvas').getContext('webgl2')?'WebGL2':'static'}
 })
 if(data.overflow>1||!data.button||Math.abs(data.center)>3)errors.push({width,height,...data})
 results.push({width,height,...data})
 const id='.review/hero-'+width
 await sharp(await p.screenshot({path:id+'.png'})).resize({width:width<500?220:480}).png().toFile(id+'-s.png')
 for(const point of [.46,.77,.975,0]){
   await p.evaluate(t=>scrollTo(0,Math.round(t*(document.querySelector('.film').offsetHeight-innerHeight))),point)
   await p.waitForTimeout(230)
   if(width===390||width===1440)await p.screenshot({path:'.review/progress-'+width+'-'+point+'.png'})
 }
 assert.equal(await p.locator('.opening').evaluate(e=>e.inert),false)
}
console.log(JSON.stringify(results))
await p.locator('#reduce').click()
await p.waitForFunction(()=>!document.querySelector('.film').classList.contains('running'))
await p.reload()
await p.waitForTimeout(500)
assert.equal(await p.locator('.running').count(),0)
await p.locator('#reduce').click()
await p.waitForSelector('.film.running')
await ctx.close()
const movie=await browser.newContext({viewport:{width:1280,height:800},recordVideo:{dir:'.review',size:{width:1280,height:800}}})
const page=await movie.newPage()
await page.goto(base)
await page.waitForSelector('.film.gpu')
await page.waitForTimeout(1300)
await page.mouse.move(340,345)
await page.mouse.move(870,260,{steps:16})
const ends=await page.evaluate(()=>[document.querySelector('.film').offsetHeight-innerHeight,document.querySelector('.selection').offsetTop,document.querySelector('#guide').offsetTop])
for (const [position,ms] of [[ends[0]*.44,2200],[ends[0],2500],[ends[1]-54,940],[ends[2]-62,1000]]){
 await page.evaluate(([end,ms])=>new Promise(done=>{
  const start=scrollY,clock=performance.now()
  function forward(now){
   const t=Math.max(0,Math.min(1,(now-clock)/ms))
   scrollTo(0,start+(end-start)*t*t*(3-2*t))
   if(t<1)requestAnimationFrame(forward);else done()
  }
  requestAnimationFrame(forward)
 }),[position,ms])
 await page.waitForTimeout(500)
}
for(const i of [1,2,3]){
 await page.locator('[data-choice="'+i+'"]').hover()
 await page.waitForTimeout(930)
}
const video=page.video()
await movie.close()
await video.saveAs('.review/journey.webm')
fs.writeFileSync('.review/viewport-results.json',JSON.stringify({engine:browser.version(),results,errors},null,2))
assert.deepEqual(errors,[])
console.log('PASS viewport, WebGL, reverse, persisted preference, video')
}finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})

