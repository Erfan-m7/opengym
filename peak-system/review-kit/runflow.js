const kit=require('./kit.js');(async()=>{const {page}=await kit.open({seed:'3weeks',at:'17:20',dayOffset:-((new Date().getDay()+2)%7)});await kit.go(page,'today');
const st=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')));const K=(d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))(new Date(Date.now()-((new Date().getDay()+2)%7)*864e5));
await page.click('.now [data-how=d]');await page.waitForTimeout(200);let s=await st();
console.log('train:',s.log[K]&&s.log[K].train,'lifts:',JSON.stringify(s.lifts[K]));console.log('toast:',await page.textContent('#toast'));
console.log('hero now:',await page.textContent('.now h2'));
await page.click('#toast [data-act=undo]');await page.waitForTimeout(200);s=await st();console.log('after undo train:',s.log[K]&&s.log[K].train,'lifts:',JSON.stringify(s.lifts[K]||null),'hero',await page.textContent('.now h2'));
await page.click('.now [data-how=s]');await page.waitForTimeout(200);s=await st();console.log('rest:',s.log[K].train,'lifts',JSON.stringify(s.lifts[K]||null));
// late tick of wake from the not-ticked list
await page.click('summary:has-text("Earlier")');await page.click('[data-act=tick][data-id=wake]');await page.waitForTimeout(200);s=await st();console.log('wake late tick ->',JSON.stringify(s.sleep[K]));
await page.click('[data-act=tick][data-id=breakfast]');await page.click('[data-act=tick][data-id=lunch]');await page.waitForTimeout(200);s=await st();console.log('protein after 2 meals:',s.log[K].protein,'crea',s.log[K].crea);
await page.click('[data-act=tick][data-id=breakfast]');await page.waitForTimeout(200);s=await st();console.log('untick breakfast done map:',JSON.stringify(s.done[K]));
console.log('score:',await page.textContent('.score b'));
// describe the day -> steps tick themselves
await page.evaluate(()=>{const d=document.querySelector('[data-dk=note]'); if(d) d.open=true;});await page.fill('#say','phone down by 10:30, no coffee after 2, did a focus block');await page.click('form[data-form=say] button[type=submit]');await page.waitForTimeout(500);
s=await st();console.log('after describe log:',JSON.stringify(s.log[K]));console.log('score:',await page.textContent('.score b'));
console.log('focus after:',await page.evaluate(()=>document.activeElement.id||document.activeElement.className));
console.log('errors',JSON.stringify(page.errors));await kit.done();})();
