const sharp=require('./.review/node_modules/sharp')
const run=require('./showroom_fixture.cjs')
const before=process.argv.includes('--before')
const label=before?'original':'final'
run(async(browser,base)=>{
 const p=await browser.newPage({viewport:{width:1440,height:900}})
 p.setDefaultTimeout(14000)
 p.on('pageerror',e=>console.log('error',e.message))
 async function shot(name,fullPage=true){
   await p.evaluate(()=>document.fonts.ready)
   await p.waitForTimeout(370)
   const file='.review/'+label+'-'+name
   await sharp(await p.screenshot({path:file+'.png',animations:'disabled',fullPage})).resize({width:500}).png().toFile(file+'-s.png')
 }
 await p.goto(base+'/shop')
 await shot('collection')
 await p.locator('.row').first().click()
 await shot('detail')
 await p.locator('.buy button').last().click()
 await p.waitForURL(base+'/cart')
 await shot('cart')
 await p.getByRole('button',{name:'Review COD order'}).click()
 await p.waitForURL(base+'/review')
 await shot('checkout')
 await p.goto(base+'/wholesale')
 await shot('trade')
 console.log('Reviewed isolated fixture',label)
}).catch(e=>{console.error(e.message);process.exitCode=1})
