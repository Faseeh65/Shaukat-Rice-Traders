// Optional local browser exercise. Playwright is installed in .review.
const {chromium}=require('./.review/node_modules/playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');

async function exercise() {
  const tmp=require('node:path').resolve('.review');
  process.env.TEMP=process.env.TMP=tmp;
  const browser=await chromium.launch({args:['--disable-gpu','--renderer-process-limit=2']});
  const server=spawn('python',['fixture.py','--browser-test'],{windowsHide:true});
  try {
    const [line]=await Promise.race([
      once(server.stdout,'data'),
      once(server,'exit').then(()=>{throw Error('Fixture stopped before startup')})
    ]);
    const [port,code]=line.toString().trim().split(' ');
    const base='http://127.0.0.1:'+port;
    const shop=await browser.newPage({viewport:{width:390,height:844}});

    shop.on('response',r=>{if(r.status()>=400) console.log('Shop error',r.status(),new URL(r.url()).pathname)});
    const owner=await browser.newPage();
    for(const page of [shop,owner]) {
      page.setDefaultTimeout(12000);
      page.on('crash',()=>console.log('renderer crashed'));
      page.on('pageerror',e=>console.log(e.message));
    }
    owner.on('response',r=>{if(r.status()>=400 && r.status()!==401) console.log('Owner error',r.status(),new URL(r.url()).pathname)});
    const button=(page,name)=>page.getByRole('button',{name,exact:true}).click();
    await shop.goto(base);
    // The native disclosure is usable before React loads and with scripts disabled.
    const menu=shop.locator('summary[aria-label="Menu"]');
    await menu.press('Enter');
    await shop.locator('nav a[href="/wholesale"]').waitFor({state:'visible'});
    await shop.locator('nav a[href="/wholesale"]').click();
    await button(shop,'Submit test enquiry');
    await shop.getByText('Test enquiry received',{exact:true}).waitFor();
    await shop.locator('main a[href="/shop"]').press('Enter');
    await shop.waitForURL(base+'/shop');
    await shop.locator('.row').first().click();
    await button(shop,'Add to cart');
    await button(shop,'Review COD order');
    // The dropped-response test needs the enhanced form. Static checkout is tested separately.
    await shop.locator('html.js #place').waitFor();
    let placements=0;
    await shop.route('**/place',async route=>{
      if (++placements===1) {
        const result=await route.fetch({maxRedirects:0});
        assert.equal(result.status(),303);
        await route.abort('failed');
      } else await route.continue();
    });
    await button(shop,'Place test order');
    await shop.waitForURL(base+'/receipt');
    assert.equal(placements,2);
    const ref=(await shop.locator('.paper p').first().innerText()).split(' ')[1];
    assert.match(ref,/^[a-f0-9]{32}$/);
    await owner.goto(base+'/admin');
    await owner.locator('[name=code]').fill(code);
    await button(owner,'Sign in');
    assert.ok((await owner.innerText('main')).includes(ref));
    await owner.getByText('Orders (1)',{exact:true}).waitFor();
    await owner.getByText(/Reserved 600/).waitFor();
    await owner.getByRole('checkbox').check();
    await button(owner,'Link order to customer');
    await owner.getByText(/Customer .*Order/).waitFor();
    for(const action of ['dispatch','deliver','collect','settle']){
      await owner.locator('.order-record [name=action]').selectOption(action);
      await owner.locator('[name=evidence]').fill('test');
      await button(owner,'Record action');
    }
    await owner.getByText(/Debit Cash · Credit Collector/).waitFor();
    await owner.getByText(/On hand 400 · Reserved 0/).waitFor();
    const submit=async (operation,values)=>{
      const form=owner.locator('form[action$="/'+operation+'"]').first();
      for(const [field,value] of Object.entries(values)){
        await form.locator('[name="'+field+'"]').fill(value);
      }
      const [response]=await Promise.all([
        owner.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname.endsWith('/'+operation)),
        form.locator('button').click()]);
      assert.equal(response.status(),303,operation);
      await owner.waitForURL(new URL(response.headers().location,base).href);
      assert.ok(owner.url().includes('/admin/'),operation);
      assert.equal(await owner.locator('.desk').count(),1,operation);
    };
    await owner.goto(base+'/admin/purchasing');
    await submit('supplier',{document:'S',name:'Test supplier'});
    await submit('purchase',{document:'PO',units:'12',cost:'10'});
    await submit('receive',{document:'R',accepted:'10',rejected:'2'});
    await submit('invoice',{document:'INV',amount:'100'});
    await owner.goto(base+'/admin/accounts');
    await owner.locator('main summary').filter({hasText:/ due$/}).first().click();
    await submit('pay',{document:'PAY',amount:'70'});
    await owner.getByText(/TEST 30 due/).waitFor();
    await owner.getByText('Correct a supplier payment or collector statement').click();
    await submit('unwind',{amount:'70',reason:'Synthetic correction'});
    await owner.getByText(/TEST 100 due/).click();
    await submit('pay',{document:'NEW',amount:'100'});
    await owner.getByText(/TEST 0 due/).click();
    await submit('return',{document:'RET',units:'2'});
    await owner.getByText(/TEST 0 due/).click();
    await submit('recover',{document:'REC',amount:'20',reason:'Test receipt'});
    await owner.goto(base+'/admin/reports');
    await owner.getByText('Balances by invoice and order at cutoff').waitFor();
    await owner.goto(base+'/admin/customers');
    await submit('follow',{due:'2026-12-30',reason:'Fixture follow-up'});
    await owner.getByText('Fixture follow-up').waitFor();
    await owner.goto(base+'/admin/catalogue');
    const bulk=owner.locator('form[action$="/prices/preview"]');
    await owner.getByText('Bulk price update').click();
    assert.equal(await bulk.count(),1);
    await owner.locator('[name=prices]').fill('sku,price\nA,200\nB,300');
    await owner.locator('form[action$="/prices/preview"] [name="reason"]').fill('test');
    await button(owner,'Review prices');
    await button(owner,'Apply reviewed prices');
    await owner.waitForURL(base+'/admin/catalogue');
    await shop.goto(base+'/rice/A');
    await shop.getByText(/TEST 200/).waitFor();
    await owner.locator('#offer-A summary').first().click();
    await submit('variant',{pack:'Extra test pack',units:'20'});
    const extra=owner.locator('.offer-editor').filter({hasText:'Extra test pack'});
    await extra.locator('summary').waitFor();
    const price=extra.locator('form[action*="/admin/price?"]');
    await price.locator('input[name=value]').fill('77');
    await price.locator('input[name=reason]').fill('test');
    await price.locator('button').click();
    const publish=extra.locator('form[action*="/admin/publish?"]');
    await publish.locator('input[name=reason]').fill('test');
    await publish.locator('button').click();
    await extra.getByText('View selected pack').waitFor();
    await shop.goto(base+'/rice/A');
    await shop.locator('.packs a').filter({hasText:'Extra test pack'}).click();
    assert.match(shop.url(),/option=/);
    await shop.getByText('Extra test pack · TEST 77').waitFor();
    await owner.goto(base+'/admin?status=settle&ref='+ref.slice(0,8));
    await owner.locator('.order-record summary').click();
    await owner.locator('.order-record li').last().getByText(/Settled/).waitFor();
    for(const width of [1440,390]){
      await owner.setViewportSize({width,height:900});
      await shop.setViewportSize({width,height:900});
      assert.equal(await shop.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await shop.screenshot({path:'.review/pack'+width+'.png'});
      for(const section of ['catalogue','stock','purchasing','accounts','customers','reports']){
        await owner.goto(base+'/admin/'+section);
        assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,section);
        if(section==='purchasing')await owner.screenshot({path:'.review/purchasing'+width+'.png'});
      }
    }
    console.log('PASS purchasing, lead follow-up, pack creation, publication, selection, order search, history and owner layouts');
    console.log('PASS',browser.browserType().name(),browser.version(),'mobile enquiry, COD, private receipt, owner reservation, customer link, dispatch to settlement');
  } catch(error) {
    for(const ctx of browser.contexts()) for (const p of ctx.pages()) console.log(p.url().split('?')[0],await p.title().catch(()=>'-'));
    throw error;
  } finally {
    server.stdin.end();
    await browser.close();
  }
}
exercise().catch(e=>{ console.error(e.message); process.exitCode=1; });



