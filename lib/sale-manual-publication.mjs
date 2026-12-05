import {projectSaleStrip} from './sale-publication-reader.mjs';
 const valid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
 const etag=v=>typeof v==="string"&&v.length>0&&v.length<=512;
 const bytes=s=>{let n=0;for(const c of s){const p=c.codePointAt(0);n+=p<=127?1:p<=2047?2:p<=65535?3:4;}return n;};
 const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const encode=v=>{const raw=JSON.stringify(v);if(bytes(raw)>2*1024*1024)throw Error("publication_size_limit");return raw;};
 const inspect=hit=>{if(!etag(hit?.etag)||typeof hit.raw!=="string"||bytes(hit.raw)>2*1024*1024)throw Error("publication_object_invalid");const p=JSON.parse(hit.raw);if(p.schema!=="sale-publication-v1"||typeof p.revision!=="string"||!["ready","closed"].includes(p.status))throw Error("publication_object_invalid");return p;};
 const exact=async(storage,raw,e)=>{const hit=await storage.readVersion();if(hit?.raw!==raw||hit.etag!==e)throw Error("publication_readback_mismatch");};

export async function acquireSaleOwner({storage,revision,ownersVerified}){
 if(ownersVerified!==true||!valid(revision))throw Error('publication_gate');
 const before=await storage.readVersionOrMissing();
 if(before===null)throw Error("publication_bootstrap_required");
 const existing=inspect(before);
 if(existing.status!=="ready"||existing.revision===revision)throw Error("publication_owner_pending");
 const closed=encode({schema:"sale-publication-v1",revision,status:"closed"});
 const owner=await storage.putConditional(closed,before.etag);
 if(!etag(owner))throw Error("publication_close_unconfirmed");
 await exact(storage,closed,owner);
 return {revision,etag:owner};
}
export async function assertSaleOwner(storage,owner){if(!valid(owner?.revision)||!etag(owner?.etag))throw Error('publication_owner_invalid');await exact(storage,encode({schema:'sale-publication-v1',revision:owner.revision,status:'closed'}),owner.etag);}
export async function finalizeSaleOwner({storage,owner:token,ownersVerified,receipt,readCommitted,project,clock=Date.now,kind='manual'}){
 const revision=token?.revision,owner=token?.etag;if(ownersVerified!==true||!valid(revision))throw Error('publication_gate');
 if(!['manual','daily'].includes(kind)||!etag(owner)||typeof readCommitted!=='function'||typeof project!=='function'||receipt?.committed!==true||receipt.revision!==revision||receipt.kind!==kind||!receipt.daily||!receipt.states)throw Error('publication_commit_unconfirmed');
 const closed=encode({schema:'sale-publication-v1',revision,status:'closed'});
 await exact(storage,closed,owner);
 const snapshot=await readCommitted(),m=snapshot?.metadata;
 if(m?.saleSourceRevision!==revision||m.saleSourceDirty!==false||m.publicationRevision!==revision||m.publicationKind!==kind||m.publicationOwnerETag!==owner||["manualDirtyIds","waysDirtyIds","scrapDirtyIds"].some(k=>m[k]!==undefined&&(!Array.isArray(m[k])||m[k].length)))throw Error("publication_source_pending");
 if(canonical(snapshot.daily)!==canonical(receipt.daily)||canonical(snapshot.states)!==canonical(receipt.states))throw Error("publication_commit_body_mismatch");
 const daily=project(snapshot.daily,clock());
 if(!daily||daily.generatedAt!==snapshot.daily.generatedAt||!Array.isArray(daily.rows)||!daily.prices||!daily.products)throw Error("publication_projection_invalid");
 const raw=encode({schema:"sale-publication-v1",revision,status:"ready",daily,strip:projectSaleStrip(snapshot,clock())});
 const opened=await storage.putConditional(raw,owner);
 if(!etag(opened))throw Error("publication_open_unconfirmed");
 await exact(storage,raw,opened);
 return {status:"published",revision,etag:opened};
}
export async function publishManual({storage,revision,ownersVerified,commit,readCommitted,project,clock=Date.now,kind='manual'}){
 if(!['manual','daily'].includes(kind)||typeof commit!=='function'||typeof readCommitted!=='function'||typeof project!=='function')throw Error('publication_gate');
 const owner=await acquireSaleOwner({storage,revision,ownersVerified});const receipt=await commit(owner);return finalizeSaleOwner({storage,owner,ownersVerified,receipt,readCommitted,project,clock,kind});
}
