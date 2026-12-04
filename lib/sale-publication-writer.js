// Dependency-injected publication transaction candidate.
// No live route, database, storage SDK or automatic retry.
import {randomUUID} from 'node:crypto';
import {inspectPublication,projectPublication,closedPublication,encodePublication,parsePublication} from './sale-publication.js';
const allowedKinds=new Set(['daily','manual','editor','scraps']);
const validEtag=v=>typeof v==='string'&&v.length>0&&v.length<=512;
function ordered(value){
 return JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
async function readExact(storage,raw,etag){
 const hit=await storage.readVersion();
 if(!hit||hit.raw!==raw||hit.etag!==etag)throw Error('publication_readback_mismatch');
 return hit;
}
// Every writer must honor this exclusive closed-object ownership. A fresh
// revision and exact ETag avoid ABA, stale-writer rebase and blind overwrite.
// Missing object is allowed only for explicit, verified initial bootstrap.
export async function beginPublicationChange({storage,revision=randomUUID(),allowBootstrap=false,expectedPrevious=undefined}){
 const raw=encodePublication(closedPublication(revision));
 const previous=await storage.readVersionOrMissing();
 if(expectedPrevious!==undefined&&(expectedPrevious===null?previous!==null:previous===null||previous.etag!==expectedPrevious.etag||previous.raw!==expectedPrevious.raw))throw Error('publication_base_changed');
 if(previous===null&&!allowBootstrap)throw Error('publication_bootstrap_required');
 if(previous!==null){
   if(!validEtag(previous?.etag))throw Error('publication_etag_invalid');
   const before=inspectPublication(previous.raw);
   if(before.status==='closed')throw Error('publication_owner_pending');
   if(before.revision===revision)throw Error('publication_revision_reused');
 }
 const etag=await storage.putConditional(raw,previous===null?null:previous.etag);
 if(!validEtag(etag))throw Error('publication_close_unconfirmed');
 await readExact(storage,raw,etag);
 return Object.freeze({revision,etag});
}
export function verifyCommitReceipt({kind,revision,receipt,snapshot}){
 if(!allowedKinds.has(kind)||receipt?.committed!==true||receipt.kind!==kind||receipt.revision!==revision||!receipt.daily||!snapshot?.daily||
   snapshot.metadata?.publicationRevision!==revision||snapshot.metadata?.publicationKind!==kind)throw Error('publication_commit_unconfirmed');
 // JSONB may change key order; compare complete daily body, not timestamps,
 // subset counts, user-provided rows, or a pre-commit in-memory snapshot.
 if(ordered(receipt.daily)!==ordered(snapshot.daily))throw Error('publication_commit_body_mismatch');
 return snapshot;
}
export async function finishPublicationChange({storage,owner,kind,receipt,readCommitted,clock=Date.now}){
 if(!owner||!validEtag(owner.etag))throw Error('publication_owner_invalid');
 // Recheck ownership before reading the committed source; never acquire a new
 // ETag for publishing an old result. There is intentionally no takeover path.
 await readExact(storage,encodePublication(closedPublication(owner.revision)),owner.etag);
 const snapshot=verifyCommitReceipt({kind,revision:owner.revision,receipt,snapshot:await readCommitted()});
 const raw=encodePublication(projectPublication(snapshot,owner.revision,clock()));
 parsePublication(raw,clock()); // verify projected output before exposing it
 const etag=await storage.putConditional(raw,owner.etag);
 if(!validEtag(etag))throw Error('publication_open_unconfirmed');
 await readExact(storage,raw,etag);
 return {status:'published',revision:owner.revision};
}
// commit must atomically persist the source result AND publicationRevision /
// publicationKind (using the existing snapshot metadata, not a second write).
// On any failure after close, never reopen a previous version; an operator
// must independently resolve uncertain commit and outstanding writer state.
export async function runPublicationChange({storage,kind,commit,readCommitted,revision=randomUUID(),allowBootstrap=false,clock=Date.now}){
 if(!allowedKinds.has(kind)||typeof commit!=='function'||typeof readCommitted!=='function')throw Error('publication_operation_invalid');
 const owner=await beginPublicationChange({storage,revision,allowBootstrap});
 const receipt=await commit(owner.revision);
 return finishPublicationChange({storage,owner,kind,receipt,readCommitted,clock});
}
