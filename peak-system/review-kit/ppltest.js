// People: who to see. Stubbed Claude; invented names only.
const {chromium}=require('playwright');const kit=require('./kit.js');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
const F=-((new Date().getDay()+2)%7);const d=new Date();d.setDate(d.getDate()+F);d.setHours(9,5,0,0);await page.clock.setFixedTime(d);
await page.addInitScript(()=>{window.__calls=[];const fn=async()=>({text:''});
 fn.json=async(p,o)=>{window.__calls.push({tier:o.modelTier,hasCircle:/"circle":\[\{"name":"Sam"/.test(p),hasGoal:/Bench 60 kg/.test(p)});return {summary:'Lock training in with Sam and see Alex in person.',picks:[{who:'Sam',why:'Missed sessions',plan:'Train together',day:'Fri',opener:'Gym Fri 5:30?'},{who:'Mallory',why:'not in circle',plan:'x',day:'',opener:''}],add:[{type:'Run club',why:'new faces',where:'Saturday parkrun'}]};};
 fn.limits=async()=>({maxPromptBytes:262144});window.claude={use:async n=>n==='sample'?fn:null};});
await page.goto(kit.URL);const s=kit.threeWeeks();s.areas=['sleep','train','people'];
// shift seed so "today" is the pinned Friday: rebuild with offset
await page.evaluate(x=>localStorage.setItem('peak-system-v1',JSON.stringify(x)),s);
for(let i=1;i<=6;i++){}
await page.goto(kit.URL+'#people');await page.reload();await page.waitForTimeout(500);
const T=async sel=>(await page.locator(sel).allTextContents()).map(x=>x.replace(/\s+/g,' ').trim());
console.log('empty gaps:',await T('.pgap b'));console.log('gap dots:',await page.locator('.pdot.gap').count());
await kit.shot(page,'run/people-empty.png',{full:true});
// add people via the map gap button and the form
await page.click('.pdot.gap >> nth=0');await page.waitForTimeout(150);console.log('role preset:',await page.$eval('#pplrole',e=>e.value),'focused:',await page.evaluate(()=>document.activeElement.id));
await page.fill('#pplname','Sam');await page.click('form[data-form=ppl] button[type=submit]');await page.waitForTimeout(150);
await page.fill('#pplname','Alex');await page.selectOption('#pplrole','close');await page.check('form[data-form=ppl] input[name=d]');await page.click('form[data-form=ppl] button[type=submit]');await page.waitForTimeout(150);
await page.fill('#pplname','Mum');await page.selectOption('#pplrole','family');await page.click('form[data-form=ppl] button[type=submit]');await page.waitForTimeout(150);
console.log('saved:',JSON.stringify(await page.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')).people.map(p=>[p.n,p.r,p.d]))));
console.log('dots:',await T('.pdot:not(.gap) em'),'cards:',await T('.pcard b'));console.log('how:',await T('.pc-how'));
await page.click('.pcard [data-act=pplmet] >> nth=0');await page.waitForTimeout(150);console.log('after saw:',await T('.pcard b'),'social:',await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));return s.log[Object.keys(s.log).sort().pop()].social}));
await page.click('[data-act=pplplan]');await page.waitForTimeout(400);console.log('call:',JSON.stringify(await page.evaluate(()=>window.__calls)));console.log('picks (Mallory filtered):',await T('.paip b'));
await kit.shot(page,'run/people.png',{full:true});
// Today names the person and ticking records who
await page.goto(kit.URL+'#today');await page.reload();await page.waitForTimeout(400);
const lab=await page.evaluate(()=>[...document.querySelectorAll('[data-id=social]')].map(e=>(e.closest('.srow,.now')||e).textContent.replace(/\s+/g,' ').slice(0,80)));console.log('today social:',lab.slice(0,2));
console.log('errors',errs);await b.close();await kit.done();})();
