// Browser checks always run against a disposable sample database on a random loopback port.
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {createInterface}=require('node:readline')
const path=require('node:path')
const {chromium}=require('./.review/node_modules/playwright')

module.exports=async function withShowroom(run){
  process.env.TEMP=process.env.TMP=path.resolve('.review')
  const server=spawn('python',['fixture.py','--showroom-test'],{windowsHide:true,stdio:['pipe','pipe','inherit']})
  const exit=once(server,'exit')
  let browser
  try {
    const output=createInterface({input:server.stdout})
    const [line]=await Promise.race([once(output,'line'),exit.then(()=>{throw Error('Showroom startup failed')})])
    const [port,code]=line.split(' ')
    browser=await chromium.launch({args:['--disable-gpu','--renderer-process-limit=2']})
    await run(browser,'http://127.0.0.1:'+Number(port),code)
  } finally {
    server.stdin.end()
    await browser?.close()
    await exit
  }
}
