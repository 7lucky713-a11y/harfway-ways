import {beginPublicationChange,finishPublicationChange,runPublicationChange} from './sale-publication-writer.js';
import {previewPublication,parsePublication,inspectPublication,encodePublication,closedPublication} from './sale-publication.js';
import {proofSnapshot,prepareDaily} from './sale-daily-generator.js';
import {executeManualDelta} from './sale-manual-delta.js';
import {previewInput} from './sale-daily-view.js';
export async function proofPublicationWriter(){
 const now=Date.now(),checks=[],clock=()=>now;
 const original=previewPublication(now);
 function mock(initial=original){
   let value=initial===null?null:{raw:initial,etag:'e0'},version=0;
   const calls=[],storage={
     async readVersionOrMissing(){calls.push('read-current');return value&&{...value}},
     async readVersion(){calls.push('read-back');if(!value)throw Error('missing');return {...value}},
     async putConditional(raw,etag){calls.push(['put',inspectPublication(raw).status,etag]);if((value?.etag??null)!==etag)throw Error('precondition_failed');value={raw,etag:'e'+(++version)};return value.etag}
   };
   return {storage,calls,current:()=>value,force:raw=>{value={raw,etag:'e'+(++version)}}};
 }
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 function committed(m,kind,makeDaily=()=>proofSnapshot(now).daily){
   let db,sourceWrites=0;
   const commit=async revision=>{
     if(inspectPublication(m.current().raw).status!=='closed')throw Error('source_before_close');
     sourceWrites++;const daily=await makeDaily();
     db={daily,metadata:{publicationRevision:revision,publicationKind:kind,manualDirtyIds:[],waysDirtyIds:[],scrapDirtyIds:[]}};
     return {committed:true,revision,kind,daily};
   };
   return {commit,readCommitted:async()=>db,writes:()=>sourceWrites,db:()=>db};
 }
 const run=(m,c,extra={})=>runPublicationChange({storage:m.storage,kind:'manual',revision:'new-revision',clock,...c,...extra});
 await test('close-before-daily-generation-and-publish',async()=>{
   const m=mock(),i=previewInput(now);
   const catalog={ok:true,summary:{catalogComplete:true,scrapsBackendOk:true},rows:i.rows.map(r=>({...r,salvagedArticle:r.articleUrl?{status:'published'}:null}))};
   const c=committed(m,'daily',()=>prepareDaily({catalog,steamResult:new Map(Object.entries(i.prices).map(([id,p])=>[id,{...p,fetchedAt:now}])),fanResult:{ok:true,products:i.products},now}));
   const result=await run(m,c,{kind:'daily'});
   return result.status==='published'&&c.writes()===1&&parsePublication(m.current().raw,now).rows.length===3&&m.calls.filter(x=>Array.isArray(x)).map(x=>x[1]).join(',')==='closed,ready';
 });
 await test('manual-withdrawal-no-provider',async()=>{
   const m=mock();let providers=0;
   const c=committed(m,'manual',async()=>{
     const d=proofSnapshot(now).daily;
     return (await executeManualDelta({daily:d,changes:[{id:'fixture-1',row:null,complete:true}],now,fetchSteam:async()=>{providers++;return new Map()},fetchFan:async()=>{providers++;return {ok:true,products:{}}}})).daily;
   });
   await run(m,c);const v=parsePublication(m.current().raw,now);
   return providers===0&&!v.rows.some(r=>r.id==='fixture-1')&&!v.prices['266210'];
 });
 await test('manual-new-id-only-price-request',async()=>{
   const m=mock();let steam=[],fan=[];
   const c=committed(m,'manual',async()=>{
     const d=proofSnapshot(now).daily;
     return (await executeManualDelta({daily:d,changes:[{id:'new-row',row:{id:'new-row',appid:'999',title:'Sample',sources:['ways']},complete:true}],now,
       fetchSteam:async ids=>{steam=ids;return new Map([['999',{ok:true,fetchedAt:now,currency:'JPY',priceAvailable:true,finalYen:200}]])},
       fetchFan:async ids=>{fan=ids;return {ok:true,products:{}}}})).daily;
   });
   await run(m,c);return steam.join()==='999'&&fan.join()==='999'&&parsePublication(m.current().raw,now).prices['999'].finalYen===200;
 });
 await test('explicit-bootstrap-only',async()=>{const m=mock(null),c=committed(m,'manual');return await fails(()=>run(m,c),'publication_bootstrap_required')&&c.writes()===0&&(await run(m,c,{allowBootstrap:true})).status==='published'});
 await test('close-conflict-no-source-write',async()=>{const m=mock(),c=committed(m,'manual');m.storage.putConditional=async()=>{throw Error('precondition_failed')};return await fails(()=>run(m,c),'precondition_failed')&&c.writes()===0});
 await test('close-timeout-no-source-write',async()=>{const m=mock(),c=committed(m,'manual'),put=m.storage.putConditional;m.storage.putConditional=async(...args)=>{await put(...args);throw Error('timeout')};return await fails(()=>run(m,c),'timeout')&&c.writes()===0&&inspectPublication(m.current().raw).status==='closed'});
 await test('close-readback-mismatch-no-source-write',async()=>{const m=mock(),c=committed(m,'manual');m.storage.readVersion=async()=>({raw:original,etag:'wrong'});return await fails(()=>run(m,c),'publication_readback_mismatch')&&c.writes()===0});
 await test('source-failure-never-reopens',async()=>{const m=mock(),c=committed(m,'manual');return await fails(()=>run(m,c,{commit:async()=>{throw Error('db_failed')}}),'db_failed')&&inspectPublication(m.current().raw).status==='closed'&&m.calls.filter(x=>Array.isArray(x)).length===1});
 await test('already-closed-no-takeover',async()=>{const m=mock(encodePublication(closedPublication('older-owner'))),c=committed(m,'manual');return await fails(()=>run(m,c),'publication_owner_pending')&&c.writes()===0&&m.calls.length===1});
 await test('simultaneous-acquire-only-one-owner',async()=>{const m=mock();const all=await Promise.allSettled([beginPublicationChange({storage:m.storage,revision:'a'}),beginPublicationChange({storage:m.storage,revision:'b'})]);return all.filter(x=>x.status==='fulfilled').length===1&&all.filter(x=>x.status==='rejected').length===1});
 await test('expired-ready-can-replace',async()=>{const m=mock(previewPublication(now-27*3600000)),c=committed(m,'manual');return (await run(m,c)).status==='published'});
 await test('wrong-commit-revision-rejected',async()=>{const m=mock(),c=committed(m,'manual');return await fails(()=>run(m,c,{readCommitted:async()=>({...c.db(),metadata:{publicationRevision:'other',publicationKind:'manual'}})}),'publication_commit_unconfirmed')&&inspectPublication(m.current().raw).status==='closed'});
 await test('wrong-commit-body-rejected',async()=>{const m=mock(),c=committed(m,'manual');return await fails(()=>run(m,c,{readCommitted:async()=>({...c.db(),daily:{...c.db().daily,rows:[]}})}),'publication_commit_body_mismatch')&&inspectPublication(m.current().raw).status==='closed'});
 await test('dirty-source-remains-closed',async()=>{const m=mock(),c=committed(m,'manual');return await fails(()=>run(m,c,{readCommitted:async()=>({...c.db(),metadata:{...c.db().metadata,waysDirtyIds:['w']}})}),'publication_source_pending')&&inspectPublication(m.current().raw).status==='closed'});
 await test('stale-owner-never-rebases',async()=>{const m=mock(),c=committed(m,'manual'),owner=await beginPublicationChange({storage:m.storage,revision:'old-owner'}),receipt=await c.commit(owner.revision);m.force(encodePublication(closedPublication('new-owner')));return await fails(()=>finishPublicationChange({storage:m.storage,owner,kind:'manual',receipt,readCommitted:c.readCommitted,clock}),'publication_readback_mismatch')&&inspectPublication(m.current().raw).revision==='new-owner'});
 await test('final-cas-conflict-no-retry',async()=>{const m=mock(),c=committed(m,'manual'),put=m.storage.putConditional;let final=0;m.storage.putConditional=async(raw,etag)=>{if(inspectPublication(raw).status==='ready'){final++;m.force(encodePublication(closedPublication('new-owner')))}return put(raw,etag)};return await fails(()=>run(m,c),'precondition_failed')&&final===1&&inspectPublication(m.current().raw).revision==='new-owner'});
 await test('final-timeout-not-reported-published',async()=>{const m=mock(),c=committed(m,'manual'),put=m.storage.putConditional;let final=0;m.storage.putConditional=async(raw,etag)=>{const r=await put(raw,etag);if(inspectPublication(raw).status==='ready'){final++;throw Error('timeout')}return r};return await fails(()=>run(m,c),'timeout')&&final===1});
 await test('failed-read-does-not-bootstrap',async()=>{const m=mock(),c=committed(m,'manual');m.storage.readVersionOrMissing=async()=>{throw Error('forbidden')};return await fails(()=>run(m,c,{allowBootstrap:true}),'forbidden')&&c.writes()===0});
 await test('same-revision-reuse-rejected',async()=>{const m=mock(),c=committed(m,'manual');return await fails(()=>run(m,c,{revision:'synthetic-preview'}),'publication_revision_reused')&&c.writes()===0});
 await test('jsonb-key-reorder-equivalent',async()=>{const m=mock(),c=committed(m,'manual');return (await run(m,c,{readCommitted:async()=>({...c.db(),daily:Object.fromEntries(Object.entries(c.db().daily).reverse())})})).status==='published'});
 return {ok:checks.every(x=>x.pass),checks};
}
