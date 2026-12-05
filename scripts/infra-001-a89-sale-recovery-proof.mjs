import assert from 'node:assert/strict';
import {previewInput} from '../lib/sale-daily-view.js';
import {bootstrapSale,recoverCommittedSale} from '../lib/sale-publication-recovery.mjs';
import {commitBootstrapReceipt} from '../lib/sale-bootstrap-receipt.mjs';
const now=Date.now(),revision='12345678-abcd-1234-abcd-123456789abc',at=new Date(now).toISOString(),daily=previewInput(now);
const body=JSON.stringify({version:1,generatedAt:at,daily,states:{'1':{appid:'1',title:'Sample',onSale:true,checkedAt:at}}});
function fixture(){
 let hit=null,n=0,events=[];
 let meta={dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0};
 const read=async()=>({body,snapshot:{...JSON.parse(body),metadata:{...meta}}});
 const storage={readVersionOrMissing:async()=>hit,readVersion:async()=>hit,putConditional:async(raw,expected)=>{if((hit?.etag??null)!==expected)throw Error('CAS');hit={raw,etag:'e'+(++n)};events.push(JSON.parse(raw).status);return hit.etag}};
 const opts={storage,revision,verified:true,verifyFrozen:async()=>{},verifySourceParity:async()=>{},read,clock:()=>now,commit:async({revision,ownerETag})=>{meta={...meta,saleSourceRevision:revision,saleSourceDirty:false,publicationRevision:revision,publicationOwnerETag:ownerETag,publicationKind:'bootstrap'}}};
 return {opts,events,dirty:()=>{meta.saleSourceDirty=true},hit:()=>hit};
}
let f=fixture();assert.equal((await bootstrapSale(f.opts)).status,'published');assert.deepEqual(f.events,['closed','ready']);
await assert.rejects(()=>bootstrapSale(f.opts),/bootstrap_exists/);
f=fixture();await assert.rejects(()=>bootstrapSale({...f.opts,verified:false}),/recovery_gate/);assert.equal(f.events.length,0);
f=fixture();await assert.rejects(()=>bootstrapSale({...f.opts,verifySourceParity:async()=>{throw Error('source_mismatch')}}),/source_mismatch/);assert.equal(f.events.length,0);
f=fixture();await assert.rejects(()=>bootstrapSale({...f.opts,commit:async()=>{throw Error('commit_failed')}}),/commit_failed/);assert.deepEqual(f.events,['closed']);await assert.rejects(()=>recoverCommittedSale(f.opts),/recovery_receipt_missing/);
f=fixture();let verifies=0;await assert.rejects(()=>bootstrapSale({...f.opts,verifySourceParity:async()=>{if(++verifies===2)throw Error('interrupted')}}),/interrupted/);assert.deepEqual(f.events,['closed']);assert.equal((await recoverCommittedSale(f.opts)).kind,'recovery');assert.deepEqual(f.events,['closed','ready']);
f=fixture();verifies=0;await assert.rejects(()=>bootstrapSale({...f.opts,verifySourceParity:async()=>{if(++verifies===2)throw Error('interrupted')}}),/interrupted/);f.dirty();await assert.rejects(()=>recoverCommittedSale(f.opts),/recovery_source_pending/);assert.deepEqual(f.events,['closed']);
const args={previousBody:body,previousMetadata:{dailyStatus:'updated'},revision,ownerETag:'e1',verified:true};let q;
await commitBootstrapReceipt(async(s,...p)=>{q={sql:s.join('?'),p};return [{id:'x'}]},args);assert.ok(q.sql.includes('AND body_text=')&&q.sql.includes('AND metadata='));assert.equal(JSON.parse(q.p[0]).publicationKind,'bootstrap');
await assert.rejects(()=>commitBootstrapReceipt(async()=>[],args),/bootstrap_commit_conflict/);
console.log('A89 bootstrap/recovery PASS: create-only, frozen gate, parity, failed commit closed, committed recovery, dirty refusal, metadata CAS');
