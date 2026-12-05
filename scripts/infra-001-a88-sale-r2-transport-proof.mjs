import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createSaleTransportProofStorage} from '../api/_ways-publication-storage.js';
import {previewInput} from '../lib/sale-daily-view.js';
import {parseSalePublication,projectSaleStrip} from '../lib/sale-publication-reader.mjs';
// The only branch allowed to execute network effects. No public endpoint.
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a88-r2-transport-proof-20261205'){
 console.log('A88 R2 transport proof SKIPPED outside isolated preview');
 process.exit(0);
}
const revision=randomUUID(),storage=createSaleTransportProofStorage('a88-'+revision),now=Date.now(),at=new Date(now).toISOString();
const closed=JSON.stringify({schema:'sale-publication-v1',revision,status:'closed'});
const ready=JSON.stringify({schema:'sale-publication-v1',revision,status:'ready',daily:previewInput(now),strip:projectSaleStrip({generatedAt:at,states:{'1':{appid:'1',title:'SAMPLE',onSale:true,checkedAt:at,discount:50}}},now)});
let created=false;
try{
 assert.equal(await storage.readVersionOrMissing(),null);
 const e1=await storage.putConditional(closed,null);created=true;
 let hit=await storage.readVersion();assert.equal(hit.raw,closed);assert.equal(hit.etag,e1);
 assert.throws(()=>parseSalePublication(hit.raw,now));
 await assert.rejects(()=>storage.putConditional(ready,null),e=>e?.$metadata?.httpStatusCode===412);
 const e2=await storage.putConditional(ready,e1);assert.notEqual(e2,e1);
 hit=await storage.readVersion();assert.equal(hit.raw,ready);assert.equal(hit.etag,e2);
 const parsed=parseSalePublication(hit.raw,now);assert.equal(parsed.daily.rows.length,3);assert.equal(parsed.strip.items.length,1);
 await assert.rejects(()=>storage.putConditional(closed,e1),e=>e?.$metadata?.httpStatusCode===412);
 hit=await storage.readVersion();assert.equal(hit.raw,ready);assert.equal(hit.etag,e2);
 console.log('A88 R2 transport PASS conditional-create, close-read, duplicate-rejected, CAS-ready, parse, stale-rejected, exact-readback');
}finally{
 try{if(created){await storage.cleanupProof();assert.equal(await storage.readVersionOrMissing(),null);console.log('A88 R2 transport cleanup PASS')}}finally{storage.close()}
}
