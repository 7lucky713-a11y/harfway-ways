import {dailyView} from './sale-daily-view.js';
import {projectSaleStrip,parseSalePublication} from './sale-publication-reader.mjs';
import {sourcePending} from './sale-source-fence.js';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const etag=v=>typeof v==='string'&&v.length>0&&v.length<=512;
const canon=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
function evidence(e,now){
 if(typeof e?.body!=='string'||!e.snapshot?.metadata||Array.isArray(e.snapshot.metadata)||typeof e.snapshot.metadata!=='object'||sourcePending(e.snapshot.metadata))throw Error('recovery_source_pending');
 const s=e.snapshot,m=s.metadata;
 if(m.dailyStatus!=='updated'||m.catalogMode!=='complete'||m.scrapsBackendOk!==true||m.failedChecks!==0||s.version!==1)throw Error('recovery_daily_incomplete');
 const raw=JSON.parse(e.body);
 if(canon(raw.daily)!==canon(s.daily)||canon(raw.states)!==canon(s.states)||raw.generatedAt!==s.generatedAt)throw Error('recovery_body_mismatch');
 const d=dailyView(s.daily,now);
 if(!d.rows.length||!d.updatedAt||d.updatedAt!==s.daily.generatedAt)throw Error('recovery_daily_invalid');
 return {s,m,d};
}
function ready(e,revision,now){
 const {s,d}=evidence(e,now);
 const raw=JSON.stringify({schema:'sale-publication-v1',revision,status:'ready',daily:{generatedAt:d.updatedAt,rows:d.rows,prices:d.prices,products:d.products},strip:projectSaleStrip(s,now)});
 parseSalePublication(raw,now);
 return raw;
}
async function exact(storage,raw,tag){
 const v=await storage.readVersion();if(!etag(tag)||v?.raw!==raw||v.etag!==tag)throw Error('recovery_readback_mismatch');
}
function receipt(e,revision,tag,now){
 const {m}=evidence(e,now);
 if(m.saleSourceRevision!==revision||m.saleSourceDirty!==false||m.publicationRevision!==revision||m.publicationOwnerETag!==tag||!['bootstrap','manual','daily'].includes(m.publicationKind))throw Error('recovery_receipt_missing');
}
export async function bootstrapSale({storage,revision,verified,verifyFrozen,verifySourceParity,read,commit,clock=Date.now}){
 if(verified!==true||!uuid(revision))throw Error('recovery_gate');
 await verifyFrozen();
 const first=await read();evidence(first,clock());await verifySourceParity(first);
 if(await storage.readVersionOrMissing()!==null)throw Error('bootstrap_exists');
 const closed=JSON.stringify({schema:'sale-publication-v1',revision,status:'closed'});
 const owner=await storage.putConditional(closed,null);await exact(storage,closed,owner);
 await verifyFrozen();
 await commit({previousBody:first.body,previousMetadata:first.snapshot.metadata,revision,ownerETag:owner});
 const current=await read();
 if(current.body!==first.body)throw Error('bootstrap_body_changed');
 receipt(current,revision,owner,clock());
 await verifySourceParity(current);await verifyFrozen();await exact(storage,closed,owner);
 const raw=ready(current,revision,clock()),opened=await storage.putConditional(raw,owner);await exact(storage,raw,opened);
 return {status:'published',revision,kind:'bootstrap'};
}
export async function recoverCommittedSale({storage,revision,verified,verifyFrozen,verifySourceParity,read,clock=Date.now}){
 if(verified!==true||!uuid(revision))throw Error('recovery_gate');
 await verifyFrozen();
 const hit=await storage.readVersion();const closed=JSON.stringify({schema:'sale-publication-v1',revision,status:'closed'});
 if(hit?.raw!==closed||!etag(hit.etag))throw Error('recovery_owner_mismatch');
 const current=await read();receipt(current,revision,hit.etag,clock());await verifySourceParity(current);
 await verifyFrozen();await exact(storage,closed,hit.etag);
 const next=await read();
 if(next.body!==current.body||canon(next.snapshot.metadata)!==canon(current.snapshot.metadata))throw Error('recovery_source_changed');
 const raw=ready(next,revision,clock()),opened=await storage.putConditional(raw,hit.etag);await exact(storage,raw,opened);
 return {status:'published',revision,kind:'recovery'};
}
