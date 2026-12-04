import {randomUUID} from 'node:crypto';
import {buildWaysCatalog,validateWaysEnvelope} from './ways-public-catalog.js';
const SCHEMA='ways-catalog-public-v1',MAX=2*1024*1024;
const revOk=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(v);
function closed(revision){if(!revOk(revision))throw Error('ways_update_revision_invalid');return JSON.stringify({schema:SCHEMA,status:'closed',revision})}
function inspect(raw){if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX)throw Error('ways_update_object_invalid');const v=JSON.parse(raw);if(v?.schema!==SCHEMA||!revOk(v.revision)||!['ready','closed'].includes(v.status))throw Error('ways_update_object_invalid');return v}
async function exact(storage,raw,etag){const v=await storage.readVersion();if(!etag||v?.raw!==raw||v.etag!==etag)throw Error('ways_update_readback_mismatch')}
// Conservative change classifier. Source owner must pass full before/after editor
// arrays from its own transaction, never client-provided "unchanged" flags.
export function editorPublicChanged(before,after){
 function project(games){
   if(!Array.isArray(games)||games.length>2000||games.some(g=>!g||typeof g.id!=='string'||!['draft','published'].includes(g.status))||new Set(games.map(g=>g.id)).size!==games.length)throw Error('ways_update_editor_incomplete');
   return games.map((g,index)=>({g,index})).filter(({g})=>g.status==='published'&&(g.video||g.video_url)).map(({g,index})=>({
    effectiveSort:Number.isFinite(Number(g.sortOrder??g.sort_order))?Number(g.sortOrder??g.sort_order):index,
    id:g.id,title:g.title,description:g.description,video:g.video,video_url:g.video_url,tags:g.tags,labels:g.labels,contentType:g.contentType,content_type:g.content_type,
    articleUrl:g.articleUrl,article_url:g.article_url,storeUrl:g.storeUrl,store_url:g.store_url,category:g.category,thumbnailUrl:g.thumbnailUrl,thumbnail:g.thumbnail,thumbnail_url:g.thumbnail_url,
    fastStart:g.fastStart,fast_start:g.fast_start,videoWidth:g.videoWidth,video_width:g.video_width,videoHeight:g.videoHeight,video_height:g.video_height,
    videoDuration:g.videoDuration,video_duration:g.video_duration,videoOrientation:g.videoOrientation,video_orientation:g.video_orientation,videoLayoutMode:g.videoLayoutMode,video_layout_mode:g.video_layout_mode,
    sponsored:g.sponsored,sponsorName:g.sponsorName,sponsor_name:g.sponsor_name,sortOrder:g.sortOrder,sort_order:g.sort_order
   }));
 }
 return JSON.stringify(project(before))!==JSON.stringify(project(after));
}
export async function prepareWaysOwner({storage,revision}){
 if(!revOk(revision))throw Error('ways_update_revision_invalid');
 const old=await storage.readVersionOrMissing();
 if(!old)throw Error('ways_update_bootstrap_required');
 const previous=inspect(old.raw);
 if(previous.status==='closed')throw Error('ways_update_owner_pending');
 validateWaysEnvelope(JSON.parse(old.raw));
 if(previous.revision===revision||!old.etag)throw Error('ways_update_revision_conflict');
 const raw=closed(revision),etag=await storage.putConditional(raw,old.etag);
 await exact(storage,raw,etag);
 return {revision,etag};
}
export async function finalizeWaysOwner({storage,owner,readSources,requireReceipt=false,clock=Date.now}){
 const {revision,etag}=owner??{};
 if(!revOk(revision)||typeof etag!=='string'||!etag)throw Error('ways_update_owner_invalid');
 const raw=closed(revision);await exact(storage,raw,etag);
 const sources=await readSources();
 if(requireReceipt&&(sources.editorOwner?.revision!==revision||sources.editorOwner?.etag!==etag))throw Error('ways_update_receipt_missing');
 const v=buildWaysCatalog({...sources,revision,generatedAt:new Date(clock()).toISOString()});
 const payload=JSON.stringify(validateWaysEnvelope(v,clock()));
 if(Buffer.byteLength(payload,'utf8')>MAX)throw Error('ways_update_size');
 const next=await storage.putConditional(payload,etag);await exact(storage,payload,next);
 return {status:'published',revision,count:v.entries.length};
}
export async function runWaysCatalogUpdate({storage=null,mutate,readSources,revision=randomUUID(),clock=Date.now}){
 if(typeof mutate!=='function')throw Error('ways_update_mutation_required');
 if(!storage)return {mutation:await mutate(),publication:{status:'disabled'}};
 if(typeof readSources!=='function'||!revOk(revision))throw Error('ways_update_operation_invalid');
 const owner=await prepareWaysOwner({storage,revision});
 // A single shared ownership interval before any mutation.
 const mutation=await mutate(owner);
 try{return {mutation,publication:await finalizeWaysOwner({storage,owner,readSources,clock})}}
 catch{return {mutation,publication:{status:'publication_unconfirmed',revision}}}
}

// Offline maintenance only. No public/admin route calls these functions.
// All source writers must be externally stopped and drained, including other
// projects and direct SQL. The trusted maintenance caller must verify this;
// a client-provided boolean or a timeout is not evidence of quiescence.
function requireMaintenance(maintenance){
 if(maintenance?.writersQuiesced!==true||typeof maintenance.evidence!=='string'||!maintenance.evidence.trim())throw Error('ways_maintenance_quiescence_required');
}
export async function bootstrapWaysCatalog({storage,readSources,maintenance,revision=randomUUID(),clock=Date.now}){
 requireMaintenance(maintenance);
 if(!revOk(revision)||typeof readSources!=='function')throw Error('ways_maintenance_invalid');
 const old=await storage.readVersionOrMissing();
 if(old!==null)throw Error('ways_bootstrap_already_exists');
 const raw=closed(revision),etag=await storage.putConditional(raw,null);
 await exact(storage,raw,etag);
 return finalizeWaysOwner({storage,owner:{revision,etag},readSources,clock});
}
export async function recoverWaysCatalog({storage,readSources,maintenance,expectedOwner,revision=randomUUID(),clock=Date.now}){
 requireMaintenance(maintenance);
 if(!revOk(revision)||!revOk(expectedOwner?.revision)||revision===expectedOwner.revision||typeof expectedOwner.etag!=='string'||!expectedOwner.etag||typeof readSources!=='function')throw Error('ways_recovery_invalid');
 const oldRaw=closed(expectedOwner.revision);
 await exact(storage,oldRaw,expectedOwner.etag);
 // Fence abandoned ownership with a fresh revision; stale finalize cannot
 // succeed against the replacement ETag. Never restore an older snapshot.
 const raw=closed(revision),etag=await storage.putConditional(raw,expectedOwner.etag);
 await exact(storage,raw,etag);
 return finalizeWaysOwner({storage,owner:{revision,etag},readSources,clock});
}
