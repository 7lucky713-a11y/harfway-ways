import {randomUUID,createHash} from 'node:crypto';
import {createWaysRuntimeProbeStorage} from './_ways-publication-storage.js';
import {readMaintenanceGuard} from '../lib/ways-maintenance-guard.js';
import {guardSql} from './_ways-db-owner.js';
import {validateWaysEnvelope} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
export async function runtimeStorageProbe(transport,write=false){
 if(!['default','path'].includes(transport)||typeof write!=='boolean')throw Error('ways_probe_input');
 const c=await readMaintenanceGuard(guardSql());
 if(c.frozen||c.enforced||c.ownerRevision!==null||c.ownerETag!==null||process.env.WAYS_PUBLICATION_ENABLED==='1')throw Error('ways_probe_not_dormant');
 const report={transport,operations:[]};let current,isolated,attempted=false,created=false,raw,phase='current_get';
 async function op(name,fn){phase=name;const start=Date.now();try{const x=await fn();report.operations.push({name,ok:true,ms:Date.now()-start});return x}catch(e){report.operations.push({name,ok:false,ms:Date.now()-start,error:e?.name||'Error',status:Number(e?.$metadata?.httpStatusCode)||0});throw e}}
 try{
  current=createWaysRuntimeProbeStorage({transport});
  const v=await op('current_get',()=>current.readVersion());const obj=JSON.parse(v.raw);report.current={status:obj.status,revision:obj.revision};
  if(obj.status==='ready'){const catalog=validateWaysEnvelope(obj);report.current.count=catalog.entries.length;report.current.digest=catalogDigest(catalog)}
  if(write){
   isolated=createWaysRuntimeProbeStorage({transport,revision:'a41-'+randomUUID()});
   raw=JSON.stringify({probe:'a41',nonce:randomUUID()});
   attempted=true;const etag=await op('isolated_create',()=>isolated.putConditional(raw,null));created=true;
   const got=await op('isolated_get',()=>isolated.readVersion());if(got.raw!==raw||got.etag!==etag)throw Error('ways_probe_mismatch');
  }
  report.ok=true;
 }catch{report.ok=false;report.failedPhase=phase}
 finally{
  if(isolated&&attempted){try{const hit=await op('cleanup_check',()=>isolated.readVersionOrMissing());if(hit&&hit.raw!==raw)throw Error('ways_probe_ownership');if(hit)await op('cleanup_delete',()=>isolated.cleanupProof());const absent=await op('cleanup_verify',()=>isolated.readVersionOrMissing());if(absent!==null)throw Error('ways_probe_cleanup');report.cleanup=true}catch{report.cleanup=false;report.ok=false}}
  current?.close();isolated?.close();
 }
 return report;
}
