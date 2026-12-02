import { proofSnapshot } from './sale-daily-generator.js';
import { reconcileDirtyDelta } from './sale-manual-coordinator.js';
import { executeManualDelta } from './sale-manual-delta.js';
export async function proofArticleDelta(){
 const daily=proofSnapshot().daily,checks=[],rev='article-r1';
 const row=(id,app,title='SAMPLE')=>({id,appid:app,title,sources:['ways']});
 async function test(name,fn){try{checks.push({name,pass:!!await fn()});}catch(e){checks.push({name,pass:false,error:String(e.message)});}}
 async function run(ids,rows,prior=daily){
   let saved=null;const calls=[];
   const result=await reconcileDirtyDelta({revision:rev,read:async()=>({daily:prior,metadata:{manualRevision:rev,manualDirtyIds:ids}}),
     load:async()=>rows,execute:args=>executeManualDelta({...args,
     fetchSteam:async ids=>{calls.push(['steam',ids]);return new Map(ids.map(id=>[id,{ok:true,fetchedAt:Date.now(),priceAvailable:true,currency:'JPY',finalYen:100}]));},
     fetchFan:async ids=>{calls.push(['fan',ids]);return {ok:true,products:{}};}}),
     save:async(prev,value)=>{saved=value;}});
   return {result,saved,calls};
 }
 await test('article-relink-old-and-new',async()=>{const r=await run(['fixture-2','new'],[row('new','5555')]);return r.result.changed===2&&!r.saved.rows.some(x=>x.id==='fixture-2')&&r.saved.prices['5555']&&r.calls.length===2&&!r.saved.prices['1249480'];});
 await test('article-delete-keep-ways',async()=>{const r=await run(['fixture-2'],[row('fixture-2','1249480')]);return r.calls.length===0&&r.saved.prices['1249480']&&r.saved.rows.find(x=>x.id==='fixture-2').sources[0]==='ways';});
 await test('article-delete-keep-other-article',async()=>{const r=await run(['fixture-2'],[{id:'fixture-2',appid:'1249480',title:'SAMPLE',sources:['article'],articleUrl:'https://harf-way.com/other/',salvagedArticle:{status:'published'}}]);return !r.calls.length&&r.saved.rows.find(x=>x.id==='fixture-2').articleUrl.endsWith('/other/');});
 await test('draft-withdrawal',async()=>{const r=await run(['fixture-2'],[{id:'fixture-2',appid:'1249480',sources:['article'],articleUrl:'https://harf-way.com/draft/',salvagedArticle:{status:'draft'}}]);return !r.calls.length&&!r.saved.rows.some(x=>x.id==='fixture-2');});
 await test('delete-game-shared-appid',async()=>{const d={...daily,rows:[...daily.rows,row('other','266210')]};const r=await run(['fixture-1'],[],d);return !r.calls.length&&r.saved.prices['266210']&&r.saved.rows.some(x=>x.id==='other');});
 await test('zero-links-no-fetch',async()=>{const r=await run([],[]);return r.result.status==='unchanged'&&!r.calls.length&&!r.saved;});
 await test('bulk-overflow-no-fetch',async()=>{const r=await run(Array.from({length:21},(_,i)=>'g'+i),[]);return r.result.reason==='manual_dirty_scope_limit'&&!r.calls.length&&!r.saved;});
 return {ok:checks.every(x=>x.pass),checks};
}
