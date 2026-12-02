const kit=require('./kit.js');const out=__dirname+'/self/';require('fs').mkdirSync(out,{recursive:true});
(async()=>{const errs=[];
// fresh user, day-1 reactions
let {page}=await kit.open({seed:'fresh'});await kit.shot(page,out+'setup.png',{full:true});
await page.click('label:has(input[value=train])');await page.click('label:has(input[value=fuel])');await page.fill('#s-kg','70');await page.fill('#s-cm','180');await page.click('form[data-form=setup] button[type=submit]');await page.waitForTimeout(200);
await page.evaluate(()=>{const d=document.querySelector('[data-dk=note]'); if(d) d.open=true;});await page.fill('#say','Bed 11, up at 7. Energy low, coffee at 4, missed protein.');await page.click('form[data-form=say] button[type=submit]');await page.waitForTimeout(400);console.log('DAY1 coach:',(await page.locator('.ins b').allTextContents()).join(' | '));await kit.shot(page,out+'day1-today.png',{full:true});errs.push(...page.errors);
// 3 weeks
for(const [w,h,sc] of [[390,844,'light'],[1440,900,'light'],[390,844,'dark']]){({page}=await kit.open({seed:'3weeks',width:w,height:h,scheme:sc}));
 for(const v of ['today','character','areas','sleep','train','fuel','limits','verdicts','care']){await kit.go(page,v);const o=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)errs.push(`overflow ${v} ${w}`);await kit.shot(page,`${out}${v}-${w}-${sc}.png`,{full:true});
  if(w===390&&sc==='light'){if(v==='today'){console.log('3W coach:',(await page.locator('.ins b').allTextContents()).join(' | '));console.log('tiles:',(await page.locator('.tile .ts').allTextContents()).join(' | '));const y=await page.evaluate(()=>document.getElementById('checkin').getBoundingClientRect().top);console.log('checkin top',y);}
   if(['sleep','train','fuel','limits'].includes(v))console.log(v.toUpperCase(),(await page.locator('.ins b').allTextContents()).join(' | '),'|| status',(await page.locator('.gt .ts').allTextContents()).join('')||'(met)');}}
 errs.push(...page.errors);}
console.log('errors',JSON.stringify(errs));await kit.done();})();
