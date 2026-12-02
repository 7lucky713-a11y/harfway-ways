import { proofSnapshot,readDaily } from './sale-daily-generator.js';
import { collectScopedChanges,reconcileDirtyDelta } from './sale-manual-coordinator.js';
export async function proofManualCoordinator(){
 const daily=proofSnapshot().daily,checks=[],rev='revision-A';
 const existing={daily,metadata:{manualRevision:rev,manualDirtyIds:['fixture-1','fixture-2']}};
 async function test(name,fn){try{checks.push({name,pass:!!await fn()});}catch(e){checks.push({name,pass:false,error:String(e.message)});}}
 async function run(snapshot=existing,fail=false,revision=rev){
   const calls=[];let result,error;
   try{result=await reconcileDirtyDelta({revision,read:async()=>{calls.push('read');return snapshot;},
    load:async ids=>{calls.push(['load',ids]);return [daily.rows[0]];},
    execute:async args=>{calls.push(['execute',args.changes.map(c=>c.id)]);return {daily,touchedIds:args.changes.map(c=>c.id),fetchIds:[],steamMissing:[],fanComplete:true};},
    save:async()=>{calls.push('save');if(fail)throw Error('manual_delta_write_conflict');}});}
    catch(e){error=e.message;}return {calls,result,error};
 }
 await test('dirty-union-scoped-load',async()=>{const r=await run();return r.result.status==='updated'&&r.result.changed===2&&r.calls[1][1].length===2&&r.calls.at(-1)==='save';});
 await test('superseded-no-provider',async()=>{const r=await run(existing,false,'old-rev');return r.result.reason==='superseded'&&r.calls.length===1;});
 await test('missing-snapshot-no-provider',async()=>{const r=await run({metadata:existing.metadata});return r.result.reason==='daily_snapshot_not_ready'&&r.calls.length===1;});
 await test('overflow-no-provider',async()=>{const r=await run({...existing,metadata:{manualRevision:rev,manualDirtyIds:Array.from({length:21},(_,i)=>'id'+i)}});return r.result.reason==='manual_dirty_scope_limit'&&r.calls.length===1;});
 await test('conflict-not-retried',async()=>{const r=await run(existing,true);return r.error==='manual_delta_write_conflict'&&r.calls.filter(x=>x==='save').length===1;});
 await test('dirty-reader-fail-closed',()=>{try{readDaily(existing);return false;}catch(e){return e.message==='daily_snapshot_manual_dirty';}});
 await test('clean-reader-works',()=>readDaily({...existing,metadata:{manualDirtyIds:[]}}).ok);
 await test('missing-row-withdrawal',()=>collectScopedChanges(daily,['fixture-2'],[])[0].row===null);
 await test('scrap-collision-stops',()=>{try{collectScopedChanges({...daily,rows:[...daily.rows,{id:'scrap:1',title:'Scrap Game',appid:'777',sources:['scrap']}]},['new'],[{id:'new',title:'Other',appid:'777',sources:['ways']}]);return false;}catch(e){return e.message==='manual_scrap_reconciliation_required';}});
 await test('out-of-scope-row-stops',()=>{try{collectScopedChanges(daily,['fixture-1'],[daily.rows[1]]);return false;}catch(e){return e.message==='manual_scope_invalid';}});
 return {ok:checks.every(x=>x.pass),checks};
}
