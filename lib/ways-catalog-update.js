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
   return games.filter(g=>g.status==='published'&&(g.video||g.video_url)).map(g=>({
    id:g.id,title:g.title,description:g.description,video:g.video,video_url:g.video_url,tags:g.tags,labels:g.labels,contentType:g.contentType,content_type:g.content_type,
    articleUrl:g.articleUrl,article_url:g.article_url,storeUrl:g.storeUrl,store_url:g.store_url,category:g.category,thumbnailUrl:g.thumbnailUrl,thumbnail:g.thumbnail,thumbnail_url:g.thumbnail_url,
    fastStart:g.fastStart,fast_start:g.fast_start,videoWidth:g.videoWidth,video_width:g.video_width,videoHeight:g.videoHeight,video_height:g.video_height,
    videoDuration:g.videoDuration,video_duration:g.video_duration,videoOrientation:g.videoOrientation,video_orientation:g.video_orientation,videoLayoutMode:g.videoLayoutMode,video_layout_mode:g.video_layout_mode,
    sponsored:g.sponsored,sponsorName:g.sponsorName,sponsor_name:g.sponsor_name,sortOrder:g.sortOrder,sort_order:g.sort_order
   }));
 }
 return JSON.stringify(project(before))!==JSON.stringify(project(after));
}
export async function runWaysCatalogUpdate({storage=null,mutate,readSources,revision=randomUUID(),clock=Date.now}){
 if(typeof mutate!=='function')throw Error('ways_update_mutation_required');
 if(!storage)return {mutation:await mutate(),publication:{status:'disabled'}};
 if(typeof readSources!=='function'||!revOk(revision))throw Error('ways_update_operation_invalid');
 const old=await storage.readVersionOrMissing();
 if(!old)throw Error('ways_update_bootstrap_required');
 const previous=inspect(old.raw);
 if(previous.status==='closed')throw Error('ways_update_owner_pending');
 if(previous.revision===revision||!old.etag)throw Error('ways_update_revision_conflict');
 const raw=closed(revision),etag=await storage.putConditional(raw,old.etag);
 await exact(storage,raw,etag);
 // All writers must hold this same ownership before any mutation. No rebase,
 // automatic takeover, retry or restoration of older data.
 const mutation=await mutate();
 try{
   await exact(storage,raw,etag);
   const sources=await readSources();
   const v=buildWaysCatalog({...sources,revision,generatedAt:new Date(clock()).toISOString()});
   const payload=JSON.stringify(validateWaysEnvelope(v,clock()));
   if(Buffer.byteLength(payload,'utf8')>MAX)throw Error('ways_update_size');
   const next=await storage.putConditional(payload,etag);
   await exact(storage,payload,next);
   return {mutation,publication:{status:'published',revision,count:v.entries.length}};
 }catch{return {mutation,publication:{status:'publication_unconfirmed',revision}}}
}
