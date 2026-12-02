import {runManualPublication} from './sale-manual-publication.js';
import {proofSnapshot} from './sale-daily-generator.js';
import {executeManualDelta} from './sale-manual-delta.js';
import {previewPublication,inspectPublication,parsePublication,encodePublication,closedPublication} from './sale-publication.js';
export async function proofManualPublicationIntegration(){
 const now=Date.now(),clock=()=>now,revision='manual-revision',checks=[];
 function fixture({disabled=false,ids=['fixture-1'],rows=[],missing=false,sourceFail=false,saveFail=false,closeFail=false,openFail=false,dirtyWays=false,dirtyScraps=false,superseded=false}={}){
   let db={...proofSnapshot(now),metadata:{}},value={raw:previewPublication(now),etag:'v0'},version=0,sourceCommitted=false;
   const calls=[],storage={
     async readVersionOrMissing(){calls.push('object-read');return {...value}},
     async readVersion(){calls.push('object-readback');return {...value}},
     async putConditional(raw,etag){const s=inspectPublication(raw).status;calls.push('object-'+s);if(etag!==value.etag||s==='closed'&&closeFail||s==='ready'&&openFail)throw Error('object_conflict');value={raw,etag:'v'+(++version)};return value.etag;}
   };
   const run=()=>runManualPublication({revision,clock,storage:disabled?null:storage,
     mutate:async({requireMarker})=>{
       calls.push('source-transaction');if(requireMarker&&inspectPublication(value.raw).status!=='closed')throw Error('source_before_close');
       if(sourceFail)throw Error('source_transaction_failed');
       sourceCommitted=true;db={...db,metadata:{manualRevision:superseded?'newer':revision,manualDirtyIds:ids,waysDirtyIds:dirtyWays?['w']:[],scrapDirtyIds:dirtyScraps?['s']:[]}};
       return {markerPresent:!missing,extra:{mutationRows:[{id:'test'}]}};
     },
     read:async()=>{calls.push('db-read');return db},
     load:async scope=>{calls.push(['load',scope]);return rows},
     execute:args=>executeManualDelta({...args,now,fetchSteam:async list=>{calls.push(['steam',list]);return new Map(list.map(id=>[id,{ok:true,fetchedAt:now,currency:'JPY',priceAvailable:true,finalYen:100}]))},fetchFan:async list=>{calls.push(['fan',list]);return {ok:true,products:{}}}}),
     save:async(previous,daily,rev,options)=>{calls.push('db-delta-save');if(saveFail)throw Error('manual_delta_write_conflict');if(previous!==db||rev!==db.metadata.manualRevision)throw Error('cas_failed');db={...db,daily,metadata:{...db.metadata,manualDirtyIds:[],...(options?.publication?{publicationRevision:options.publication.revision,publicationKind:options.publication.kind}:{})}}}
   });
   return {run,calls,db:()=>db,object:()=>inspectPublication(value.raw),view:()=>parsePublication(value.raw,now),sourceCommitted:()=>sourceCommitted,replaceClosed:()=>{value={raw:encodePublication(closedPublication('other')),etag:'other'}}};
 }
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 const providerCalls=f=>f.calls.filter(x=>Array.isArray(x)&&['steam','fan'].includes(x[0]));
 await test('disabled legacy path no storage or added readback',async()=>{const f=fixture({disabled:true}),r=await f.run();return r.status==='updated'&&!r.publication&&f.calls.filter(x=>x==='db-read').length===1&&!f.calls.some(x=>typeof x==='string'&&x.startsWith('object-'))});
 await test('withdrawal close before mutation and no provider',async()=>{const f=fixture(),r=await f.run();return r.status==='updated'&&r.publication.status==='published'&&f.calls.indexOf('object-closed')<f.calls.indexOf('source-transaction')&&providerCalls(f).length===0&&!f.view().rows.some(r=>r.id==='fixture-1')});
 await test('new app id only',async()=>{const f=fixture({ids:['new-row'],rows:[{id:'new-row',appid:'999',title:'New',sources:['ways']}]});const r=await f.run();return r.publication.status==='published'&&JSON.stringify(providerCalls(f))===JSON.stringify([['steam',['999']],['fan',['999']]])&&f.view().prices['999'].finalYen===100});
 await test('zero dirty IDs no price fetch and publish receipt',async()=>{const f=fixture({ids:[]}),r=await f.run();return r.status==='unchanged'&&r.publication.status==='published'&&providerCalls(f).length===0&&f.db().metadata.publicationRevision===revision});
 await test('disabled zero dirty IDs no extra write',async()=>{const f=fixture({ids:[],disabled:true}),r=await f.run();return r.status==='unchanged'&&!f.calls.includes('db-delta-save')});
 await test('failed close does not mutate source',async()=>{const f=fixture({closeFail:true});return await fails(f.run,'object_conflict')&&!f.sourceCommitted()});
 await test('source failure remains closed',async()=>{const f=fixture({sourceFail:true});return await fails(f.run,'source_transaction_failed')&&f.object().status==='closed'&&!f.calls.includes('db-delta-save')});
 await test('missing marker cannot publish',async()=>{const f=fixture({missing:true}),r=await f.run();return r.status==='no_snapshot'&&r.publication.status==='closed_pending'&&f.object().status==='closed'});
 await test('superseded no provider no publication',async()=>{const f=fixture({superseded:true}),r=await f.run();return r.reason==='superseded'&&r.publication.status==='closed_pending'&&providerCalls(f).length===0});
 await test('ways event pending no price query',async()=>{const f=fixture({dirtyWays:true}),r=await f.run();return r.reason==='ways_event_pending'&&r.publication.status==='closed_pending'&&providerCalls(f).length===0});
 await test('scraps dirty cannot clear or publish',async()=>{const f=fixture({dirtyScraps:true}),r=await f.run();return r.reason==='publication_source_pending'&&f.object().status==='closed'&&!f.calls.includes('db-delta-save')});
 await test('delta CAS failure source remains committed',async()=>{const f=fixture({saveFail:true}),r=await f.run();return r.status==='pending_daily_rebuild'&&f.sourceCommitted()&&r.publication.status==='closed_pending'&&r.mutationRows.length===1});
 await test('final storage conflict separately reported',async()=>{const f=fixture({openFail:true}),r=await f.run();return r.status==='updated'&&r.publication.status==='publication_unconfirmed'&&f.calls.filter(x=>x==='object-ready').length===1&&f.object().status==='closed'});
 await test('existing closed owner blocks source',async()=>{const f=fixture();f.replaceClosed();return await fails(f.run,'publication_owner_pending')&&!f.sourceCommitted()});
 return {ok:checks.every(x=>x.pass),checks};
}
