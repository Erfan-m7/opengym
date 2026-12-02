const kit=require('./kit.js');(async()=>{const st=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')));
let {page}=await kit.open({seed:'3weeks',at:'09:00'});await kit.go(page,'week');
console.log('suggest:',(await page.textContent('.exp').catch(()=>'none')).replace(/\s+/g,' ').slice(0,160));
await page.click('.exp [data-now="1"]');await page.waitForTimeout(250);let s=await st(page);console.log('exps:',JSON.stringify(s.exps));
await kit.go(page,'today');console.log('today adj:',(await page.locator('.adjc summary').allTextContents()).join(' | '));
const ids=await page.evaluate(()=>[...document.querySelectorAll('.srow,.now')].map(e=>e.textContent.replace(/\s+/g,' ').trim().slice(0,40)));console.log('steps:',ids.join(' / '));
await kit.go(page,'system');console.log('sys exp:',(await page.textContent('.xt').catch(()=>'none')).replace(/\s+/g,' ').slice(0,200));
// fast-forward: an experiment that started 8 days ago with better sleep during it
await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));const k=n=>{const x=new Date();x.setDate(x.getDate()-n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};s.exps=[{id:'cafnoon',start:k(8)}];for(let i=2;i<=8;i++){s.sleep[k(i)]={b:'22:45',w:'07:10'};}localStorage.setItem('peak-system-v1',JSON.stringify(s));});
await kit.go(page,'week');console.log('result:',(await page.textContent('.exp')).replace(/\s+/g,' ').slice(0,220));
await page.click('[data-act=expkeep]');await page.waitForTimeout(200);s=await st(page);console.log('rules wont:',JSON.stringify(s.char.wont.slice(0,2)));
await kit.go(page,'character');console.log('on Him:',/No caffeine after noon/.test(await page.textContent('main')));
console.log('errors',JSON.stringify(page.errors));await kit.done();})();
