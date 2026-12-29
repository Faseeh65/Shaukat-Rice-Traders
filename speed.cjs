// Local simulated mobile lab. Writes aggregate performance metrics only.
const withShowroom=require('./showroom_fixture.cjs')
const os=require('node:os'), fs=require('node:fs')
async function measure(b,base){
  const runs=[], info={browser:b.version(),cpu:os.cpus()[0].model,os:os.release()}
  for(const route of process.argv.slice(2).length?process.argv.slice(2):['/']){
    if(!['/','/shop','/detail'].includes(route))throw Error('Unexpected route')
    let url=route
    if(route==='/detail'){
      const index=await b.newPage()
      await index.goto(base+'/shop')
      url=await index.locator('a.row').first().getAttribute('href')
      await index.close()
    }
    for(let n=0;n<5;n++){
      const page=await b.newPage({viewport:{width:390,height:844},isMobile:true})
      const c=await page.context().newCDPSession(page)
      await c.send('Network.enable')
      await c.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750})
      await c.send('Emulation.setCPUThrottlingRate',{rate:4})
      await page.addInitScript(()=>{
        window.score={cls:0,lcp:0}
        new PerformanceObserver(l=>{for(const e of l.getEntries()){window.score.lcp=Math.round(e.startTime);window.score.element=e.element?.tagName}}).observe({type:'largest-contentful-paint',buffered:true})
        new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.score.cls+=e.value}).observe({type:'layout-shift',buffered:true})
      })
      for(const cache of n?['cold']:['cold','warm']){
        const r=await page.goto(base+url)
        if(r.status()!==200)throw Error('Unexpected response')
        await page.waitForTimeout(5000)
        const metrics=await page.evaluate(()=>{
          const resources=performance.getEntriesByType('resource')
          return {...window.score,ttfb:Math.round(performance.getEntriesByType('navigation')[0].responseStart),heroEnd:Math.round(resources.find(e=>e.name.includes('/impression-'))?.responseEnd||0),bytes:[...resources,...performance.getEntriesByType('navigation')].reduce((s,e)=>s+e.transferSize,0),
            js:resources.filter(e=>/\.m?js$/.test(e.name)).reduce((s,e)=>s+e.transferSize,0),
            hero:resources.find(e=>e.name.includes('/impression-'))?.transferSize}
        })
        runs.push({route,cache,...metrics})
        console.log(JSON.stringify(runs.at(-1)))
        fs.writeFileSync('.review/showroom-speed.json',JSON.stringify({info,runs},null,2))
      }
      await page.close()
    }
  }
}
withShowroom(measure).catch(e=>{console.error(e.message);process.exitCode=1})

