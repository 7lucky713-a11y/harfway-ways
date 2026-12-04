// Preview-only isolated R2 test: no production key or Neon mutation.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {neon} from '@neondatabase/serverless';
import {createWaysProofStorage} from '../api/_ways-publication-storage.js';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {runWaysMaintenance} from '../lib/ways-maintenance.js';
import {prepareWaysOwner,finalizeWaysOwner} from '../lib/ways-catalog-update.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a31-r2-proof-20261204')throw Error('proof_scope');
const rev='a31-'+randomUUID(),initial=rev+'-initial',abandoned=rev+'-abandoned',recovered=rev+'-recovered';
const owned=new Set([initial,abandoned,recovered]);
let storage,phase='config',attempted=false;
try{
 storage=createWaysProofStorage(rev);
 const sql=neon(process.env.DATABASE_URL);
 phase='source';const sources=await readWaysPublicationSources(sql);
 const deps={storage,readSources:async()=>sources};
 phase='status';const pre=await runWaysMaintenance({...deps,mode:'status'});assert.equal(pre.current.status,'missing');
 if(!pre.count)throw Error('empty_source');
 const manifest={schema:'ways-maintenance-v1',action:'bootstrap',key:pre.key,project:'wispy-recipe-34518010',branch:'br-noisy-boat-awncea92',writersQuiesced:true,reviewedBy:'isolated proof',evidence:'Captured read-only source fixture; no live source mutation or live writer drain claimed',sourceDigest:pre.sourceDigest,expectedCurrent:pre.current};
 phase='bootstrap';attempted=true;
 const boot=await runWaysMaintenance({...deps,mode:'bootstrap',manifest,apply:true,revision:initial});assert.equal(boot.current.digest,pre.sourceDigest);
 const ready=await storage.readVersion();console.log('WAYS_A31_R2_BOOTSTRAP count='+pre.count+' labels='+pre.labels+' bytes='+Buffer.byteLength(ready.raw)+' digestMatch=true');
 phase='owner';const owner=await prepareWaysOwner({storage,revision:abandoned});
 const closed=await storage.readVersion();assert.equal(closed.etag,owner.etag);
 phase='stale_cas';let staleStatus;
 try{await storage.putConditional(ready.raw,ready.etag)}catch(e){staleStatus=e?.$metadata?.httpStatusCode}
 assert.equal(staleStatus,412);
 const afterStale=await storage.readVersion();assert.equal(afterStale.etag,closed.etag);assert.equal(afterStale.raw,closed.raw);
 phase='exists_cas';let existsStatus;
 try{await storage.putConditional(ready.raw,null)}catch(e){existsStatus=e?.$metadata?.httpStatusCode}
 assert.equal(existsStatus,412);
 console.log('WAYS_A31_R2_CAS stale=412 exists=412 unchanged=true');
 phase='recovery';
 const state=await runWaysMaintenance({...deps,mode:'status'});assert.equal(state.current.status,'closed');
 const rec=await runWaysMaintenance({...deps,mode:'recover',manifest:{...manifest,action:'recover',expectedCurrent:state.current},apply:true,revision:recovered});assert.equal(rec.current.digest,pre.sourceDigest);
 await assert.rejects(()=>finalizeWaysOwner({...deps,owner}),/readback_mismatch/);
 console.log('WAYS_A31_R2_RECOVERY count='+rec.count+' digestMatch=true staleFinalizeRejected=true');
}catch(e){console.log('WAYS_A31_R2_FAILED phase='+phase+' status='+(Number(e?.$metadata?.httpStatusCode)||0));process.exitCode=1}
finally{
 if(storage&&attempted){
  try{
   const hit=await storage.readVersionOrMissing();
   if(hit){const value=JSON.parse(hit.raw);if(!owned.has(value.revision))throw Error('proof_ownership_mismatch');await storage.cleanupProof()}
   if(await storage.readVersionOrMissing()!==null)throw Error('proof_cleanup_unconfirmed');
   console.log('WAYS_A31_R2_CLEANUP missing=true');
  }catch{console.log('WAYS_A31_R2_CLEANUP missing=unconfirmed proof='+rev);process.exitCode=1}
 }
 storage?.close();
}
