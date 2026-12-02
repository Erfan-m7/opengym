const kit=require('./kit.js');(async()=>{const errs=[];
for(const [seed,at,off,name] of [['3weeks','07:40',0,'w0740'],['3weeks','17:20',0,'w1720'],['3weeks','22:15',0,'w2215'],['3weeks','00:40',1,'w0040'],['fresh','09:10',0,'f0910']]){
 const {page}=await kit.open({seed,at,dayOffset:off});
 if(seed==='fresh'){await page.click('label:has(input[value=train])');await page.fill('#s-kg','70');await page.fill('#s-cm','180');await page.click('form[data-form=setup] button[type=submit]');await page.waitForTimeout(300);}
 await kit.go(page,'today');await kit.shot(page,`run/${name}.png`,{full:true});
 console.log(name, '|', (await page.evaluate(()=>document.querySelector('main').innerText)).replace(/\n+/g,' | ').slice(0,420));
 errs.push(...page.errors);}
console.log('errors',JSON.stringify(errs));await kit.done();})();
