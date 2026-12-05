const kit=require('./kit.js');
const B=-((new Date().getDay()+6)%7);// pin to the latest Monday
const k=n=>{const x=new Date();x.setDate(x.getDate()+B-n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
async function scen(name,at,off,mut){const {page}=await kit.open({seed:'3weeks',at,dayOffset:(off||0)+B});
 if(mut){await page.evaluate(([m,K])=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));new Function('s','K',m)(s,K);localStorage.setItem('peak-system-v1',JSON.stringify(s));},[mut,{t:k(0),y:k(1),d:[...Array(22).keys()].map(k)}]);}
 await kit.go(page,'today');
 const adj=await page.locator('.adjc summary, .adjc .prop b').allTextContents();
 const hero=(await page.textContent('.now .eyebrow'))+' '+(await page.textContent('.now h2'))+': '+(await page.textContent('.now .do'));
 console.log(`\n## ${name}\n hero: ${hero}\n adjusted: ${adj.join(' | ')||'(none)'}`);
 if(page.errors.length)console.log(' ERR',page.errors);await kit.shot(page,`run/adapt-${name}.png`,{full:true});return page;}
(async()=>{
 await scen('mon-baseline','07:40',0);
 await scen('fri','10:00',-3);
 await scen('sat','07:30',-2);
 await scen('short-night','08:30',0,"s.sleep[K.t]={b:'01:40',w:'07:00'}");
 await scen('after-drinks','08:30',0,"s.log[K.y].drinks=7");
 await scen('low-mood','08:30',0,"for(const i of [1,2,3]) s.log[K.d[i]].mood=1");
 await scen('skips','09:05',0,"s.done={};for(const i of [1,2,3,4,5]) (s.done[K.d[i]]={focus:'s',out:'s'})");
 await scen('streak','09:05',0,"s.done={};for(const i of [1,2,3,4,5,6,7]) {s.done[K.d[i]]={}; s.log[K.d[i]].out=2}");
 const p=await scen('missed-mondays','09:05',0,"for(const i of [7,14,21]) {(s.log[K.d[i]]=s.log[K.d[i]]||{}).train='rest'; delete s.lifts[K.d[i]]}");
 await kit.go(p,'week');await p.click('[data-act=prop]');await p.waitForTimeout(200);console.log(' after Move it: trainDays',await p.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')).char.trainDays));
 await kit.done();})();
