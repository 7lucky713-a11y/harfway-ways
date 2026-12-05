import {publicationFields,publicationSequence,comparePublication} from './sale-publication-order.mjs';
const SCHEMA='sale-strip-publication-v1',AGE=26*3600000;
const timestamp=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
const validItem=x=>x&&typeof x==='object'&&/^\d{1,12}$/.test(x.appid)&&x.onSale===true&&Number.isFinite(x.discount)&&x.discount>=0&&x.discount<=100&&timestamp(x.checkedAt)&&['title','image','initial','final','store'].every(k=>typeof x[k]==='string'&&x[k].length<=4000);
export function makeStripPublication(snapshot,metadata,now=Date.now()){
 if(metadata?.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.scrapsBackendOk!==true||metadata.failedChecks!==0||!timestamp(snapshot?.generatedAt)||Date.parse(snapshot.generatedAt)>now||now-Date.parse(snapshot.generatedAt)>AGE||!snapshot.states||typeof snapshot.states!=='object')throw Error('strip_publication_incomplete');
 const items=Object.values(snapshot.states).filter(x=>x?.onSale===true);
 if(items.length>600||items.some(x=>!validItem(x)||Date.parse(x.checkedAt)>now)||new Set(items.map(x=>x.appid)).size!==items.length)throw Error('strip_publication_invalid');
 return {schema:SCHEMA,generatedAt:snapshot.generatedAt,...publicationFields(metadata),items:items.map(({appid,title,image,initial,final,discount,store,onSale,checkedAt})=>({appid,title,image,initial,final,discount,store,onSale,checkedAt}))};
}
export function readStripPublication(raw,now=Date.now(),fresh=true){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2*1024*1024)throw Error('strip_publication_invalid');
 const p=JSON.parse(raw);publicationSequence(p?.publicationSequence);
 if(p?.schema!==SCHEMA||!timestamp(p.generatedAt)||Date.parse(p.generatedAt)>now||(fresh&&now-Date.parse(p.generatedAt)>AGE)||!Array.isArray(p.items)||p.items.length>600||p.items.some(x=>!validItem(x)||Date.parse(x.checkedAt)>now)||new Set(p.items.map(x=>x.appid)).size!==p.items.length)throw Error('strip_publication_invalid');
 return {generatedAt:p.generatedAt,...publicationFields(p),states:p.items.filter(x=>now-Date.parse(x.checkedAt)<=AGE)};
}
export async function publishStripView(storage,snapshot,metadata,now=Date.now()){
 const p=makeStripPublication(snapshot,metadata,now),raw=JSON.stringify(p);readStripPublication(raw,now);
 const old=await storage.readVersionOrMissing();
 if(old){const prior=readStripPublication(old.raw,now,false);
 const order=comparePublication(prior,p);
 if(order<0)throw Error('strip_publication_newer');
 if(order===0){if(old.raw!==raw)throw Error('strip_publication_conflict');return {status:'unchanged',bytes:Buffer.byteLength(raw)}}}
 const etag=await storage.putConditional(raw,old?.etag??null),hit=await storage.readVersion();
 if(!etag||hit.etag!==etag||hit.raw!==raw)throw Error('strip_publication_readback');
 return {status:'saved',count:p.items.length,bytes:Buffer.byteLength(raw),generatedAt:p.generatedAt};
}
