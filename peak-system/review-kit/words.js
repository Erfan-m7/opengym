const kit=require('./kit.js');(async()=>{const out=[];const {page}=await kit.open({seed:'3weeks',at:process.env.AT||'13:30'});
for(const v of ['today','week','system','simulate','character','areas','sleep','train','fuel','mood','limits','protocol','verdicts','care']){await kit.go(page,v);
 const r=await page.evaluate(()=>{const vis=el=>{const s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&!el.closest('details:not([open])')};let w=0;const big=[];const walk=n=>{for(const c of n.childNodes){if(c.nodeType===3){const p=c.parentElement;if(p&&vis(p)&&!p.closest('.rail')){const k=c.textContent.trim().split(/\s+/).filter(Boolean).length;w+=k;}}else if(c.nodeType===1&&vis(c))walk(c);}};walk(document.querySelector('#view'));
  for(const p of document.querySelectorAll('#view p, #view .do, #view .small, #view .dm, #view .tiny')){if(!vis(p))continue;const k=p.textContent.trim().split(/\s+/).length;if(k>=14)big.push(k+': '+p.textContent.trim().slice(0,70));}
  return {w,h:document.documentElement.scrollHeight,big:big.slice(0,4)};});
 out.push([v,r.w,r.h,r.big]);}
for(const [v,w,h,b] of out.sort((a,b)=>b[1]-a[1])){console.log(`${v.padEnd(10)} ${String(w).padStart(4)} words  ${Math.round(w/(h/844))}/screen`);for(const x of b)console.log('     ',x);}
await kit.done();})();
