// Public text snapshot only. No database, private source or network imports.
import {validatePlayNotesPageSettings,DEFAULT_PLAY_NOTES_PAGE_SETTINGS} from './play-notes-page-settings.js';
import {safeNoteStoreUrl} from './note-store-link.js';
const SCHEMA='editorial-public-v1',MAX=2*1024*1024,MAX_ITEMS=2000;
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const id=v=>typeof v==='string'&&v.length>0&&v.length<=180&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const seq=(v,n,len)=>Array.isArray(v)?[...new Set(v.filter(x=>typeof x==='string').map(x=>text(x,len)).filter(Boolean))].slice(0,n):[];
const date=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
function slug(v){return String(v??'').normalize('NFKC').toLowerCase().trim().replace(/[\/?#%]+/g,'-').replace(/\s+/g,'-').replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/-+/g,'-').replace(/^[-_]+|[-_]+$/g,'')}
function canonical(item,word){
 const s=item.publicSlug?slug(item.publicSlug).slice(0,word?150:110):
 ((slug(item.gameName)||'game').slice(0,110)+'-'+(slug(word?item.term:item.title)||(word?'word':'play-note')).slice(0,110)).slice(0,150);
 if(!s)throw Error('editorial_slug_invalid');
 return s;
}
function common(x,word){
 if(!obj(x)||!id(x.id))throw Error('editorial_id_invalid');
 const item={id:x.id,gameName:text(x.gameName,220),excerpt:text(x.excerpt,30000),tags:seq(x.tags,24,80),relatedWaysIds:seq(x.relatedWaysIds,60,220),
 publishedAt:date(x.publishedAt),snapshotUpdatedAt:date(x.snapshotUpdatedAt),sourceCreatedAt:date(x.sourceCreatedAt),slugHistory:seq(x.slugHistory,40,150)};
 if(word)Object.assign(item,{term:text(x.term,280),description:text(x.description,30000),category:text(x.category,100),relatedPublicNoteIds:seq(x.relatedPublicNoteIds,40,180),relatedPublicGlossaryIds:seq(x.relatedPublicGlossaryIds,40,180)});
 else {
   if(!Array.isArray(x.mediaAssetIds)||x.mediaAssetIds.length)throw Error('editorial_media_release_gate');
   Object.assign(item,{title:text(x.title,280),body:text(x.body,30000),typeName:text(x.typeName,160),seoTitle:text(x.seoTitle,90),storeUrl:safeNoteStoreUrl(x.storeUrl),mediaAssetIds:[]});
 }
 item.publicSlug=canonical({...item,publicSlug:text(x.publicSlug,150)},word);
 item.url=(word?'/words/':'/notes/')+encodeURIComponent(item.publicSlug)+'/';
 return item;
}
function items(v,word){
 if(!Array.isArray(v)||v.length>MAX_ITEMS)throw Error('editorial_list_invalid');
 const out=v.map(x=>common(x,word)),ids=new Set(),aliases=new Map();
 for(const x of out){
   if(ids.has(x.id))throw Error('editorial_duplicate_id');ids.add(x.id);
   for(const a of [x.publicSlug,...x.slugHistory]){
     const k=word?slug(a).slice(0,150):a;
     if(!k||aliases.has(k)&&aliases.get(k)!==x.id)throw Error('editorial_duplicate_slug');
     aliases.set(k,x.id);
   }
 }
 // Reject ID/slug ambiguity because existing routes accept both.
 for(const [a,i] of aliases)if(ids.has(a)&&a!==i)throw Error('editorial_duplicate_slug');
 return out;
}
export function buildEditorialPublication({notes,words,settings,complete,revision,generatedAt=new Date().toISOString()}){
 if(complete?.notes!==true||complete?.words!==true||complete?.settings!==true)throw Error('editorial_source_incomplete');
 return validateEditorialPublication({schema:SCHEMA,status:'ready',notes,words,settings,revision,generatedAt});
}
export function validateEditorialPublication(v,now=Date.now()){
 if(!obj(v)||v.schema!==SCHEMA||v.status!=='ready'||!id(v.revision)||!date(v.generatedAt)||Date.parse(v.generatedAt)>now+60000)throw Error('editorial_publication_not_ready');
 return {schema:SCHEMA,status:'ready',revision:v.revision,generatedAt:date(v.generatedAt),notes:items(v.notes,false),words:items(v.words,true),settings:validatePlayNotesPageSettings(v.settings)};
}
export function parseEditorialPublication(raw,now=Date.now()){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX)throw Error('editorial_publication_size');
 let v;try{v=JSON.parse(raw)}catch{throw Error('editorial_publication_json')}
 return validateEditorialPublication(v,now);
}
export async function readEditorialPublication(read){return parseEditorialPublication(await read())}
export function fixtureEditorialPublication(now=Date.now()){
 const stamp=new Date(now).toISOString();
 return JSON.stringify(buildEditorialPublication({notes:[{id:'fixture-note',title:'合成プレイノート',body:'公開配信の検証用テキストです。',gameName:'Sample',typeName:'メモ',publicSlug:'sample-note',slugHistory:['sample-note-old'],mediaAssetIds:[],publishedAt:stamp,relatedWaysIds:['sample-discover']}],words:[{id:'fixture-word',term:'合成用語',description:'検証用の用語解説です。',gameName:'Sample',category:'試験',publicSlug:'sample-word',relatedPublicNoteIds:['fixture-note'],publishedAt:stamp}],settings:DEFAULT_PLAY_NOTES_PAGE_SETTINGS,complete:{notes:true,words:true,settings:true},revision:'fixture-editorial',generatedAt:stamp}));
}
