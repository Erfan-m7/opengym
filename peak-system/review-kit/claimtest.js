// Claims agent with a stubbed Claude
const {chromium}=require('playwright');const kit=require('./kit.js');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await page.addInitScript(()=>{window.__calls=[];const fn=async()=>({text:''});
 fn.json=async(p,o)=>{const tools={};for(const t of (o.tools||[]))tools[t.name]=t;const g=tools.lookup_guide?await tools.lookup_guide.execute({query:'creatine strength'},{}):null;const me=tools.get_my_data?await tools.get_my_data.execute({},{}):null;
  window.__calls.push({tier:o.modelTier,tools:Object.keys(tools),guide:g&&g.slice(0,2).map(x=>x.name+':'+x.verdict),me:me&&Object.keys(me).length,claimWrapped:/<claim>creatine makes you stronger<\/claim>/.test(p)});
  return {claim:'Creatine increases strength',verdict:'Holds up',confidence:'high',truth:'With training, creatine adds a little more strength than training alone.',effect:'About 4 kg more on upper-body lifts over 8–12 weeks',evidence:[{type:'meta-analysis',point:'Consistent gains across dozens of trials'},{type:'trials',point:'Works in young trained men'}],nuance:'Loading is optional.',for_you:'You train 3 days a week and want bench 60 kg; 3–5 g daily fits.',try:{worth:true,how:'3–5 g daily with breakfast for 8 weeks'},risk:'',sources:['ISSN position stand'],lever:'supplement'};};
 fn.limits=async()=>({maxPromptBytes:262144,tools:{maxCount:8}});window.claude={use:async n=>n==='sample'?fn:null};});
const s=kit.threeWeeks();await page.goto(kit.URL);await page.evaluate(x=>localStorage.setItem('peak-system-v1',JSON.stringify(x)),s);await page.goto(kit.URL+'#verdicts');await page.reload();await page.waitForTimeout(500);
console.log('nav:',(await page.locator('.knav a').allTextContents()).join('|'),'old list rows:',await page.locator('.v').count());
await page.fill('#claimq','creatine makes you stronger');await page.click('form[data-form=claim] button[type=submit]');await page.waitForTimeout(500);
console.log('call:',JSON.stringify(await page.evaluate(()=>window.__calls)));
console.log('verdict:',await page.textContent('.cverd .vpill'),'scale on:',await page.locator('.cs.on.w').count(),'history:',await page.locator('.crow').count());
await kit.shot(page,'run/claim.png',{full:true});
await page.click('[data-act=claimsim]');await page.waitForTimeout(300);console.log('sim route:',await page.evaluate(()=>location.hash),'prefill:',await page.$eval('#twq',e=>e.value).catch(()=>'no twq'));
// care is gone
await page.goto(kit.URL+'#care');await page.reload();await page.waitForTimeout(300);console.log('care route ->',await page.evaluate(()=>document.querySelector('h1')&&document.querySelector('h1').textContent));
console.log('helpline text anywhere on mood:',await (async()=>{await page.goto(kit.URL+'#mood');await page.reload();await page.waitForTimeout(300);return /13 11 14|Lifeline/.test(await page.evaluate(()=>document.body.innerText))})());
// no Claude: local guide match
const p2=await ctx.newPage();await p2.goto(kit.URL+'#verdicts');await p2.evaluate(()=>{delete window.claude});
console.log('errors',errs);await b.close();await kit.done();})();
