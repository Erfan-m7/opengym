const kit=require('./kit.js');
const cases=["Bed 11:30, up at 7. Felt flat, energy low. Lifted: bench 60x8, squat 80x6x3. Coffee at 3, two beers, saw mates.",
"slept 12:40 to 8:15am. mood good, sharp energy. ran 5k, 9000 steps, hit my protein, 4 serves of veg, creatine. no drinks. phone away by 10:30. stressed at work",
"rest day. weighed 71.4kg. vaped a bit and had a punt on the footy. forgot sunscreen at the beach. 2 focus blocks. pull-ups 3x8",
"pretty average day honestly"];
(async()=>{const {page}=await kit.open({seed:'fresh'});await page.fill('#s-kg','70');await page.fill('#s-cm','180');await page.click('label:has(input[value=train])');await page.click('label:has(input[value=fuel])');await page.click('form[data-form=setup] button[type=submit]');await page.waitForTimeout(200);
for(const c of cases){await page.evaluate(()=>{const d=document.querySelector('[data-dk=note]'); if(d) d.open=true;});await page.fill('#say',c);await page.click('form[data-form=say] button[type=submit]');await page.waitForTimeout(400);
 console.log('\n>',c.slice(0,60));console.log('  msg:',await page.textContent('#saystat'));console.log('  pills:',(await page.locator('.pill2:not(.add)').allTextContents()).join(' | '));
 await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));const k=Object.keys(s.log).sort().pop();delete s.log[k];delete s.sleep[k];delete s.w[k];delete s.lifts[k];localStorage.setItem('peak-system-v1',JSON.stringify(s))});await page.reload();await page.waitForTimeout(200);}
await page.evaluate(()=>{const d=document.querySelector('[data-dk=note]'); if(d) d.open=true;});await page.fill('#say',cases[0]);await page.click('form[data-form=say] button[type=submit]');await page.waitForTimeout(300);await page.click('.pill2:has-text("Energy")');await kit.shot(page,__dirname+'/self/say-390.png',{full:true});
console.log('errors',page.errors);await kit.done();})();
