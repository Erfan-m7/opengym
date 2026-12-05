const kit=require('./kit.js');(async()=>{const errs=[];const F=-((new Date().getDay()+2)%7);// pin to the latest Friday (a training day)
const K=(d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))((d=>(d.setDate(d.getDate()+F),d))(new Date())),st=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('peak-system-v1')));
// 1 train done with a new-lift weight
let {page}=await kit.open({seed:'3weeks',at:'17:25',dayOffset:F});await kit.go(page,'today');await page.click('.now [data-how=d]');await page.waitForTimeout(200);
let s=await st(page);console.log('1 lifts:',Object.entries(s.lifts[K]).map(([k,v])=>k+':'+(v.nokg?'noweight':v.kg+'x'+v.reps)).join(' '));
console.log('1 focus card:',await page.locator('.sec:has(h2:text("Focus today")) .ins b').first().textContent().catch(()=>'none'));errs.push(...page.errors);
// 2 morning shows session preview; training page shows next session
({page}=await kit.open({seed:'3weeks',at:'07:20',dayOffset:F}));await kit.go(page,'today');console.log('2 session preview:',await page.locator('h2:has-text("session")').textContent().catch(()=>'none'));
// 5 done on hero shouldn't step back
const h1=await page.textContent('.now h2');await page.click('.now [data-how=d]');await page.waitForTimeout(200);console.log('5 hero',h1,'->',await page.textContent('.now h2'));
await kit.go(page,'train');console.log('2 train page:',(await page.locator('#lifts .empty').textContent().catch(()=>'(has lifts)')).slice(0,120));errs.push(...page.errors);
// 4 missed session
({page}=await kit.open({seed:'3weeks',at:'19:40',dayOffset:F}));await kit.go(page,'today');console.log('4 hero:',await page.textContent('.now .eyebrow'),await page.textContent('.now h2'));
await page.click('[data-act=movetrain]');await page.waitForTimeout(200);s=await st(page);console.log('4 moved:',JSON.stringify(s.moved),'train today',s.log[K].train,'hero now',await page.textContent('.now h2'));
await page.click('#toast [data-act=undo]');await page.waitForTimeout(200);s=await st(page);console.log('4 undo moved:',JSON.stringify(s.moved));errs.push(...page.errors);
// 3 fresh user sets up at 07:20
({page}=await kit.open({seed:'fresh',at:'07:20'}));await page.click('label:has(input[value=train])');await page.fill('#s-kg','70');await page.fill('#s-cm','180');await page.click('form[data-form=setup] button[type=submit]');await page.waitForTimeout(300);
console.log('3 fresh:',await page.getAttribute('.score','aria-label'),'| hero',await page.textContent('.now .eyebrow'),await page.textContent('.now h2'),'| earlier:',await page.locator('summary:has-text("Earlier")').count());
await kit.shot(page,'run/fresh0720.png');errs.push(...page.errors);
console.log('errors',JSON.stringify(errs));await kit.done();})();
