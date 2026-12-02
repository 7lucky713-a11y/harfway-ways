import { proofSnapshot } from './sale-daily-generator.js';
import { executeManualDelta,planManualDelta } from './sale-manual-delta.js';
export async function proofManualDelta(){
 const now=Date.now(),daily=proofSnapshot(now).daily,checks=[];
 const row=(id,appid,title='SAMPLE')=>({id,appid,title,sources:['ways']});
 const c=(id,row,extra={})=>({id,row,complete:true,...extra});
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 async function test(name,fn){try{checks.push({name,pass:!!await fn()});}catch(e){checks.push({name,pass:false,error:String(e.message)});}}
 async function run(changes,input=daily,fail=false){
   const calls=[];
   const r=await executeManualDelta({daily:input,changes,now,
      fetchSteam:async ids=>{calls.push(['steam',ids]);if(fail)throw Error('simulated');return new Map(ids.map(id=>[id,{ok:true,fetchedAt:now,priceAvailable:true,currency:'JPY',finalYen:200,onSale:false}]));},
      fetchFan:async ids=>{calls.push(['fan',ids]);return {ok:true,products:{}};}});
   return {...r,calls};
 }
 await test('metadata-only-zero-provider',async()=>{const r=await run([c('fixture-1',row('fixture-1','266210','edited'))]);return !r.calls.length&&r.daily.rows.find(x=>x.id==='fixture-1').title==='edited'&&eq(r.daily.prices,daily.prices);});
 await test('new-one-id-only',async()=>{const r=await run([c('new',row('new','12345'))]);return eq(r.calls,[['steam',['12345']],['fan',['12345']]])&&r.daily.prices['12345'].finalYen===200&&r.daily.generatedAt===daily.generatedAt;});
 await test('duplicate-source-reuses-price',async()=>{const r=await run([c('new',row('new','266210'))]);return !r.calls.length&&r.daily.rows.length===4;});
 await test('remove-last-source',async()=>{const r=await run([c('fixture-1',null)]);return !r.calls.length&&!r.daily.prices['266210']&&r.daily.rows.length===2;});
 await test('remove-one-keep-other',async()=>{const d={...daily,rows:[...daily.rows,row('second','266210')]};const r=await run([c('fixture-1',null)],d);return !r.calls.length&&!!r.daily.prices['266210']&&r.daily.rows.some(x=>x.id==='second');});
 await test('replace-appid',async()=>{const r=await run([c('fixture-1',row('fixture-1','9876'))]);return eq(r.fetchIds,['9876'])&&eq(r.removeIds,['266210'])&&!r.daily.prices['266210']&&!!r.daily.prices['9876'];});
 await test('provider-failure-no-fabricated-price',async()=>{const r=await run([c('new',row('new','12345'))],daily,true);return !r.daily.prices['12345']&&eq(r.steamMissing,['12345'])&&r.daily.rows.some(x=>x.id==='new');});
 await test('draft-not-eligible',async()=>{const r=await run([c('draft',{id:'draft',appid:'12345',title:'draft',sources:['article'],articleUrl:'https://harf-way.com/draft/',salvagedArticle:{status:'draft'}})]);return !r.calls.length&&!r.daily.rows.some(x=>x.id==='draft');});
 const reject=(input,changes,msg)=>{try{planManualDelta(input,{changes,now});return false;}catch(e){return e.message===msg;}};
 await test('incomplete-source-rejected',()=>reject(daily,[{id:'fixture-1',row:null,complete:false}],'delta_source_incomplete'));
 await test('merged-scrap-rejected',()=>reject({...daily,rows:daily.rows.map(r=>r.id==='fixture-1'?{...r,sources:['ways','scrap']}:r)},[c('fixture-1',null)],'delta_merged_source_requires_reconciliation'));
 await test('missing-daily-rejected',()=>reject(null,[c('fixture-1',null)],'daily_snapshot_not_ready'));
 await test('stale-daily-rejected',()=>reject({...daily,generatedAt:new Date(now-27*3600000).toISOString()},[c('fixture-1',null)],'daily_view_invalid'));
 await test('duplicate-event-rejected',()=>reject(daily,[c('fixture-1',null),c('fixture-1',null)],'delta_source_incomplete'));
 await test('unresolved-article-rejected',()=>reject(daily,[c('new',{id:'new',title:'SAMPLE',sources:['article'],articleUrl:'https://harf-way.com/sample/',salvagedArticle:{status:'published'}})],'delta_article_resolution_required'));
 await test('unchanged-price-timestamps',async()=>{const r=await run([c('new',row('new','12345'))]);return daily.generatedAt===r.daily.generatedAt&&Object.entries(daily.prices).every(([id,p])=>eq(p,r.daily.prices[id]));});
 return {ok:checks.every(x=>x.pass),checks};
}
