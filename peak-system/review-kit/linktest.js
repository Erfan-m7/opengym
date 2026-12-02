// validates the link engine on synthetic data: noise must give no keystone; a planted effect must be found; a weekend confound must not show drinks as helping
const kit=require('./kit.js');
const key=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
function seedState(kind,seed){const r=rng(seed),s=kit.threeWeeks();s.started=key(new Date(Date.now()-50*864e5));s.log={};s.sleep={};s.lifts={};s.areas=['sleep','limits','mood'];
 for(let i=1;i<=49;i++){const d=new Date();d.setDate(d.getDate()-i);const k=key(d),we=[0,6].includes(d.getDay());
  let sleepH=6+r()*2.5;const bedM=23*60+Math.round(r()*90);const b=((bedM)%1440),wk=(bedM+Math.round(sleepH*60))%1440;const hh=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  s.sleep[k]={b:hh(b),w:hh(wk)};const sh=((wk-b+1440)%1440)/60;
  let energy=1+Math.floor(r()*5),mood=1+Math.floor(r()*5),drinks=r()<.3?Math.floor(r()*6):0;
  if(kind==='planted'){energy=Math.max(1,Math.min(5,Math.round(sh>=7?4+r():2+r())));}
  if(kind==='confound'){drinks=we?4+Math.floor(r()*3):0;mood=we?4+Math.round(r()):2+Math.round(r());energy=2+Math.round(r()*2);}
  s.log[k]={energy,mood,drinks,caf:r()<.3?2:1,phone:r()<.5?1:0,out:r()<.5?2:0,social:r()<.5?1:0,stress:1+Math.floor(r()*3)};}
 return s;}
(async()=>{const res=[];
 for(const [kind,seeds] of [['noise',[1,2,3,4,5,6,7,8]],['planted',[11,12,13]],['confound',[21,22,23]]]) for(const sd of seeds){
  const {page}=await kit.open({seed:'fresh'});await page.evaluate(s=>localStorage.setItem('peak-system-v1',JSON.stringify(s)),seedState(kind,sd));await kit.go(page,'system');
  const t=await page.evaluate(()=>window.__links?JSON.stringify(window.__links()):'nohook');res.push([kind,sd,t]);await page.context().close();}
 for(const [k,s,t] of res){let o;try{o=JSON.parse(t)}catch(e){console.log(k,s,t);continue;}
  const sum=o.shown.map(x=>`${x.lv}>${x.oc} t${x.t.toFixed(1)}`).join(', ');console.log(`${k.padEnd(9)} seed ${s}: keystone=${o.keystone?o.keystone.lv:'none'} | ${sum||'no links'}`);}
 await kit.done();})();
