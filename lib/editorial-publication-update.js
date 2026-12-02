import {randomUUID} from 'node:crypto';
import {buildEditorialPublication,parseEditorialPublication} from './editorial-publication.js';
const SCHEMA='editorial-public-v1',MAX=2*1024*1024;
const revOk=r=>typeof r==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(r);
function inspect(raw){if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX)throw Error('editorial_object_invalid');const v=JSON.parse(raw);if(v?.schema!==SCHEMA||!revOk(v.revision)||!['ready','closed'].includes(v.status))throw Error('editorial_object_invalid');return v}
async function exact(storage,raw,etag){const v=await storage.readVersion();if(!etag||v?.etag!==etag||v.raw!==raw)throw Error('editorial_readback_mismatch')}
export async function runEditorialUpdate({storage=null,mutate,readSources,revision=randomUUID(),clock=Date.now}){
 if(typeof mutate!=='function')throw Error('editorial_mutation_required');
 if(!storage)return {mutation:await mutate(),publication:{status:'disabled'}};
 if(!revOk(revision)||typeof readSources!=='function')throw Error('editorial_operation_invalid');
 const old=await storage.readVersionOrMissing();
 if(!old)throw Error('editorial_bootstrap_required');
 const before=inspect(old.raw);
 if(before.status==='closed')throw Error('editorial_owner_pending');
 if(before.revision===revision||!old.etag)throw Error('editorial_revision_conflict');
 const raw=JSON.stringify({schema:SCHEMA,status:'closed',revision}),etag=await storage.putConditional(raw,old.etag);
 await exact(storage,raw,etag);
 const mutation=await mutate();
 try{
  await exact(storage,raw,etag);
  const snapshot=buildEditorialPublication({...await readSources(),revision,generatedAt:new Date(clock()).toISOString()});
  const payload=JSON.stringify(snapshot);
  parseEditorialPublication(payload,clock());
  const next=await storage.putConditional(payload,etag);
  await exact(storage,payload,next);
  return {mutation,publication:{status:'published',revision,notes:snapshot.notes.length,words:snapshot.words.length}};
 }catch{return {mutation,publication:{status:'publication_unconfirmed',revision}}}
}
