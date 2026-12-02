const kit=require('./kit.js');const out=__dirname+'/sweep/';const v=process.argv.slice(2);
(async()=>{const {page}=await kit.open({seed:'3weeks'});for(const x of (v.length?v:['today','character','areas','sleep','train','fuel','focus','mood','limits','looks','verdicts','protocol','care'])){await kit.go(page,x);await kit.shot(page,out+x+'.png',{full:true});}
const f=(await kit.open({seed:'fresh'})).page;await kit.shot(f,out+'setup.png',{full:true});await f.fill('#s-kg','70');await f.fill('#s-cm','180');await f.click('form[data-form=setup] button[type=submit]');await f.waitForTimeout(300);await kit.shot(f,out+'fresh-today.png',{full:true});
console.log('errors',page.errors,f.errors);await kit.done()})();
