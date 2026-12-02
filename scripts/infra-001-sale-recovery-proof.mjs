import assert from 'node:assert/strict';
import {inspectRecovery,recoverCommittedPublication} from '../lib/sale-publication-recovery.js';
import {previewInput} from '../lib/sale-daily-view.js';
import {closedPublication,encodePublication,projectPublication} from '../lib/sale-publication.js';
const now=Date.now(),clock=()=>now,revision='recovery-test';
function fixture(){
 const snapshot={daily:previewInput(now),metadata:{publicationRevision:revision,publicationKind:'daily',manualDirtyIds:[],waysDirtyIds:[],scrapDirtyIds:[]}};
 let object={raw:encodePublication(closedPublication(revision)),etag:'e0'},writes=0;
 const storage={readVersionOrMissing:async()=>object&&({...object}),readVersion:async()=>({...object}),putConditional:async(raw,expected)=>{writes++;assert.equal(expected,object.etag);object={raw,etag:'e1'};return object.etag}};
 const plan=()=>inspectRecovery({object,snapshot,now});
 const run=(approved=plan(),extra={})=>recoverCommittedPublication({storage,readCommitted:async()=>snapshot,approved,verifyQuiescence:async()=>true,clock,...extra});
 return {snapshot,storage,plan,run,writes:()=>writes,setObject:v=>{object=v}};
}
let f=fixture();assert.equal(f.plan().status,'candidate');assert.equal((await f.run()).status,'recovered');assert.equal(f.writes(),1);assert.equal(f.plan().status,'already_published');
f=fixture();await assert.rejects(()=>f.run(f.plan(),{verifyQuiescence:async()=>false}),/not_quiescent/);assert.equal(f.writes(),0);
f=fixture();let p=f.plan();f.snapshot.metadata.manualDirtyIds=['x'];await assert.rejects(()=>f.run(p),/plan_changed/);assert.equal(f.writes(),0);
f=fixture();p=f.plan();f.snapshot.daily.rows[0].title='new';await assert.rejects(()=>f.run(p),/plan_changed/);assert.equal(f.writes(),0);
f=fixture();p=f.plan();f.setObject({raw:encodePublication(closedPublication(revision)),etag:'changed'});await assert.rejects(()=>f.run(p),/plan_changed/);assert.equal(f.writes(),0);
f=fixture();f.snapshot.metadata.publicationRevision='other';assert.equal(f.plan().reason,'commit_not_confirmed');
f=fixture();f.setObject(null);assert.equal(f.plan().reason,'explicit_bootstrap_required');
f=fixture();f.snapshot.daily.generatedAt=new Date(now-27*3600000).toISOString();assert.equal(f.plan().reason,'source_pending_or_expired');
f=fixture();f.setObject({raw:encodePublication(projectPublication({...f.snapshot,daily:{...f.snapshot.daily,rows:[]}},revision,now)),etag:'e1'});assert.equal(f.plan().reason,'ready_body_mismatch');
console.log('SALE_RECOVERY_PROOF 9/9 PASS');
