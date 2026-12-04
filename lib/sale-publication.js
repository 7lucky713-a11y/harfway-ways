// Public-only fixed-object contract. No database or price provider imports.
import { dailyView, previewInput } from './sale-daily-view.js';
const SCHEMA='sale-publication-v1',LIMIT=2*1024*1024;
export const PUBLICATION_MAX_BYTES=LIMIT;
const revisionOk=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const dirty=m=>['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>m?.[k]!==undefined&&(!Array.isArray(m[k])||m[k].length>0));
function canonicalDaily(input,now){
 const view=dailyView(input,now);
 if(view.rows.some(r=>!r.id)||new Set(view.rows.map(r=>r.id)).size!==view.rows.length)throw Error('publication_row_identity');
 return {generatedAt:view.updatedAt,rows:view.rows,prices:view.prices,products:view.products};
}
export function projectPublication(snapshot,revision,now=Date.now()){
 if(!revisionOk(revision)||!snapshot?.daily||dirty(snapshot.metadata))throw Error('publication_source_pending');
 return {schema:SCHEMA,revision,status:'ready',daily:canonicalDaily(snapshot.daily,now)};
}
export function closedPublication(revision){
 if(!revisionOk(revision))throw Error('publication_revision_invalid');
 return {schema:SCHEMA,revision,status:'closed'};
}
export function encodePublication(envelope){
 const raw=JSON.stringify(envelope);
 if(Buffer.byteLength(raw,'utf8')>LIMIT)throw Error('publication_size_limit');
 return raw;
}
// Writers inspect only envelope identity, not freshness, so an expired ready
// object may be replaced, but a closed object is never silently taken over.
export function inspectPublication(raw){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>LIMIT)throw Error('publication_size_limit');
 let p;try{p=JSON.parse(raw)}catch{throw Error('publication_invalid_json');}
 if(p?.schema!==SCHEMA||!revisionOk(p.revision)||!['ready','closed'].includes(p.status))throw Error('publication_not_ready');
 if(p.status==='closed'&&Object.prototype.hasOwnProperty.call(p,'daily'))throw Error('publication_not_ready');
 return p;
}
export function parsePublication(raw,now=Date.now()){
 const p=inspectPublication(raw);
 if(p.status!=='ready')throw Error('publication_not_ready');
 const data=canonicalDaily(p.daily,now);
 return {...dailyView(data,now),source:'published-snapshot'};
}
export async function readPublication({read,now}){
 // No fallback, no refresh and no side effect. Every failure propagates.
 // Validate freshness after I/O, not before a potentially slow object read.
 const raw=await read();
 return parsePublication(raw,now??Date.now());
}
export function previewPublication(now=Date.now()){
 return encodePublication(projectPublication({daily:previewInput(now),metadata:{}},'synthetic-preview',now));
}
