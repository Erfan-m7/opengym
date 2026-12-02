const kit=require('./kit.js');
const k=n=>{const x=new Date();x.setDate(x.getDate()-n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
async function sc(name,at,mut,tap){const {page}=await kit.open({seed:'3weeks',at});
 if(mut){await page.evaluate(([m,K])=>{const s=JSON.parse(localStorage.getItem('peak-system-v1'));new Function('s','K',m)(s,K);localStorage.setItem('peak-system-v1',JSON.stringify(s));},[mut,{t:k(0),y:k(1),y2:k(2)}]);}
 await kit.go(page,'today');const chips=await page.locator('.feel .fc2').count();
 if(tap){await page.click(`.fc2[data-v="${tap}"]`);await page.waitForTimeout(250);}
 const mode=await page.locator('.mode').textContent().catch(()=>'(none)');const hero=await page.textContent('.now h2')+': '+await page.textContent('.now .do');
 const done=await page.evaluate(()=>{const b=document.querySelector('.now [data-how="d"]'),r=document.querySelector('.rail');return b?Math.round(b.getBoundingClientRect().bottom)+'/'+Math.round(r.getBoundingClientRect().top):'none'});
 const adj=await page.locator('.adjc summary').allTextContents();
 console.log(`${name.padEnd(14)} chips:${chips} mode:${mode} done@${done}\n   hero: ${hero}\n   adj: ${adj.join(' | ')}`);if(page.errors.length)console.log('   ERR',page.errors);await kit.shot(page,`run/cap-${name}.png`);}
(async()=>{
 await sc('morning-q','07:40');
 await sc('tap-good','07:40',null,4);
 await sc('tap-drained','07:40',null,1);
 await sc('short+low','07:40',"s.sleep[K.t]={b:'01:40',w:'07:00'}",2);
 await sc('great-night','07:40',"s.sleep[K.t]={b:'22:45',w:'07:00'}",5);
 await sc('after-drinks','08:30',"s.log[K.y].drinks=7;s.log[K.t]={energy:3}");
 await sc('push-train','17:20',"s.sleep[K.t]={b:'22:45',w:'07:00'};s.log[K.t]={energy:5}");
 await kit.done();})();
