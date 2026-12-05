const kit=require('./kit.js');(async()=>{const F=-((new Date().getDay()+2)%7);
let {page}=await kit.open({seed:'3weeks',at:'13:30',dayOffset:F});await kit.go(page,'today');
const txt=async s=>(await page.textContent(s)).replace(/\s+/g,' ').trim();
console.log('strip:',await txt('.wstrip'),'behind class:',await page.locator('.wstrip.behind').count());
for(let i=0;i<3;i++){await page.click('[data-act=water][data-v="1"]');await page.waitForTimeout(80);}
console.log('after 3:',await txt('.wstrip .wtop'),'focus:',await page.evaluate(()=>document.activeElement.dataset.v));
const st=await page.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')));console.log('saved water:',Object.entries(st.log).filter(([k,v])=>v.water!==undefined).map(([k,v])=>k+':'+v.water));
await kit.shot(page,'run/water.png');
// parser
console.log('parse:',await page.evaluate(()=>{const o={};const f=window.__parse;return typeof f}));
// link engine: plant water -> energy
({page}=await kit.open({seed:'3weeks',at:'13:30'}));await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));let i=0;for(const k of Object.keys(s.log).sort()){const hi=(i++%2)===0;s.log[k].water=hi?10:3;s.log[k].energy=hi?4:2;}localStorage.setItem('peak-system-v1',JSON.stringify(s));});await kit.go(page,'system');
console.log('links mention water:',/Water/.test(await page.evaluate(()=>document.querySelector('#view').innerText)));
console.log('errors',page.errors);await kit.done();})();
