import {createDailyPublicationSession} from './sale-daily-publication.js';
import {runDailyPreflight} from './sale-daily-preflight.js';
import {proofSnapshot} from './sale-daily-generator.js';
import {previewPublication,inspectPublication,parsePublication} from './sale-publication.js';
export async function proofDailyPublicationIntegration(){
 const now=Date.now(),clock=()=>now,day='2026-12-02',checks=[];
 const syncResult={ok:true,summary:{total:1,conflict:0,'link-existing':0,'create-and-link':0},applied:0};
 function fixture({disabled=false,duplicate=false,claimConflict=false,sourceFail=false,partial=false,closeFail=false,commitFail=false,finalFail=false,readbackMismatch=false,changedDuringPrepare=false,closedDuringPrepare=false,dirtyBase=false,wrongBase=false}={}){
   let db={...proofSnapshot(now),metadata:{dailyAttemptDay:duplicate?day:'2026-12-01',publicationRevision:wrongBase?'wrong':'synthetic-preview',manualDirtyIds:dirtyBase?['x']:[]}},value={raw:previewPublication(now),etag:'v0'},counter=0;
   const calls=[],storage={
     async readVersionOrMissing(){calls.push('object-read');return {...value}},
     async readVersion(){calls.push('object-readback');return {...value}},
     async putConditional(raw,expected){const status=inspectPublication(raw).status;calls.push('object-'+status);if(expected!==value.etag||status==='closed'&&closeFail||status==='ready'&&finalFail)throw Error('object_conflict');value={raw,etag:'v'+(++counter)};return value.etag}
   };
   const session=createDailyPublicationSession({storage:disabled?null:storage,revision:'daily-new',clock,
      write:async(s,m,previous)=>{calls.push('db-write');if(commitFail)throw Error('sale_snapshot_write_conflict');if(previous!==db)throw Error('prior_mismatch');db={...s,metadata:{...m}}},
      readCommitted:async()=>{calls.push('db-readback');return readbackMismatch?{...db,metadata:{...db.metadata,publicationRevision:'other'}}:db}});
   const run=async()=>{
     const result=await runDailyPreflight({day,read:async()=>{calls.push('db-read');return db},
       claim:async()=>{calls.push('claim');return !claimConflict},
       sync:async()=>{await session.beforeSync(db);calls.push('sync');if(sourceFail)throw Error('source_failed');return syncResult}});
     if(result.skipped)return {status:'skipped'};
     calls.push('generate');
     if(changedDuringPrepare)value={raw:previewPublication(now),etag:'newer'};
     if(closedDuringPrepare)value={raw:JSON.stringify({schema:'sale-publication-v1',status:'closed',revision:'manual-owner'}),etag:'manual'};
     const snapshot=proofSnapshot(now),metadata={dailyStatus:partial?'not_updated':'updated',catalogMode:partial?'core_only_degraded':'complete',scrapsBackendOk:!partial,dailyGeneratedAt:snapshot.daily.generatedAt,manualDirtyIds:[],waysDirtyIds:[]};
     return session.save(snapshot,metadata,result.existing);
   };
   return {session,run,calls,object:()=>inspectPublication(value.raw),db:()=>db,publicView:()=>parsePublication(value.raw,now)};
 }
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 await test('disabled path no storage or added db read',async()=>{const f=fixture({disabled:true});const r=await f.run();return r.status==='disabled'&&f.calls.join(',')==='db-read,claim,sync,generate,db-write'});
 await test('claim pin sync generate close write readback open',async()=>{const f=fixture(),r=await f.run();return r.status==='published'&&f.calls.join(',')==='db-read,claim,object-read,sync,generate,object-read,object-closed,object-readback,db-write,object-readback,db-readback,object-ready,object-readback'&&f.db().metadata.publicationRevision==='daily-new'&&f.publicView().rows.length===3});
 await test('duplicate attempt no storage or provider',async()=>{const f=fixture({duplicate:true});return (await f.run()).status==='skipped'&&f.calls.join(',')==='db-read'});
 await test('claim conflict no storage or sync',async()=>{const f=fixture({claimConflict:true});return await fails(f.run,'daily_claim_conflict')&&f.calls.join(',')==='db-read,claim'});
 await test('close conflict no snapshot commit',async()=>{const f=fixture({closeFail:true});return await fails(f.run,'object_conflict')&&f.calls.includes('sync')&&!f.calls.includes('db-write')});
 await test('source failure retains readable object',async()=>{const f=fixture({sourceFail:true});return await fails(f.run,'source_failed')&&f.object().status==='ready'&&!f.calls.includes('db-write')});
 await test('partial daily retains original object without commit',async()=>{const f=fixture({partial:true});const r=await f.run();return r.status==='previous_retained_incomplete'&&!r.snapshotCommitted&&f.object().status==='ready'&&!f.calls.includes('object-ready')&&!f.calls.includes('db-write')});
 await test('db CAS conflict never opens',async()=>{const f=fixture({commitFail:true});return await fails(f.run,'sale_snapshot_write_conflict')&&f.object().status==='closed'&&!f.calls.includes('object-ready')});
 await test('readback mismatch reports committed but unconfirmed',async()=>{const f=fixture({readbackMismatch:true}),r=await f.run();return r.status==='publication_unconfirmed'&&r.snapshotCommitted&&f.object().status==='closed'&&!f.calls.includes('object-ready')});
 await test('final conflict no retry',async()=>{const f=fixture({finalFail:true}),r=await f.run();return r.status==='publication_unconfirmed'&&r.snapshotCommitted&&f.calls.filter(x=>x==='object-ready').length===1&&f.object().status==='closed'});
 await test('save before reservation rejected',async()=>{const f=fixture();return await fails(()=>f.session.save({}, {}, null),'daily_publication_order_invalid')&&f.calls.length===0});
 await test('second save rejected',async()=>{const f=fixture();await f.run();return await fails(()=>f.session.save({}, {}, null),'daily_publication_order_invalid')&&f.calls.filter(x=>x==='db-write').length===1});
 await test('new ready version during preparation is never rebased',async()=>{const f=fixture({changedDuringPrepare:true});return await fails(f.run,'publication_base_changed')&&!f.calls.includes('object-closed')&&!f.calls.includes('db-write')});
 await test('manual close during preparation is preserved',async()=>{const f=fixture({closedDuringPrepare:true});return await fails(f.run,'publication_base_changed')&&f.object().revision==='manual-owner'&&!f.calls.includes('db-write')});
 await test('dirty initial source stops before sync',async()=>{const f=fixture({dirtyBase:true});return await fails(f.run,'daily_publication_source_pending')&&!f.calls.includes('sync')});
 await test('wrong initial revision stops before sync',async()=>{const f=fixture({wrongBase:true});return await fails(f.run,'daily_publication_base_mismatch')&&!f.calls.includes('sync')});
 return {ok:checks.every(c=>c.pass),checks};
}
