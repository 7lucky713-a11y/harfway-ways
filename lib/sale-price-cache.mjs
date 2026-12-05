import {dailyView} from './sale-daily-view.js';
const SCHEMA='sale-price-cache-v1';
const validTime=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&now-Date.parse(v)<=26*3600000;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function makePriceCache(daily,metadata,now=Date.now()){
 if(metadata?.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.scrapsBackendOk!==true||metadata.failedChecks!==0)throw Error('price_cache_incomplete');
 const v=dailyView(daily,now),ids=[...new Set(v.rows.map(r=>r.appid).filter(Boolean))].sort();
 if(!ids.length||ids.length>600||ids.some(id=>!Object.hasOwn(v.prices,id)))throw Error('price_cache_coverage');
 return {schema:SCHEMA,generatedAt:v.updatedAt,ids,prices:v.prices,products:v.products};
}
export function parsePriceCache(raw,now=Date.now(),requireFresh=true){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2*1024*1024)throw Error('price_cache_invalid');
 const p=JSON.parse(raw);
 if(p?.schema!==SCHEMA||!Array.isArray(p.ids)||!p.ids.length||p.ids.length>600||new Set(p.ids).size!==p.ids.length||p.ids.some(id=>typeof id!=='string'||!/^\d{1,12}$/.test(id))||!object(p.prices)||!object(p.products)||!Number.isFinite(Date.parse(p.generatedAt))||Date.parse(p.generatedAt)>now||(requireFresh&&!validTime(p.generatedAt,now)))throw Error('price_cache_invalid');
 if(Object.keys(p.prices).length!==p.ids.length||p.ids.some(id=>!Object.hasOwn(p.prices,id)||p.prices[id]?.appid!==id||p.prices[id]?.ok!==true)||Object.keys(p.products).some(id=>!p.ids.includes(id)||p.products[id]?.appid!==id))throw Error('price_cache_invalid');
 return p;
}
export async function publishPriceCache(storage,daily,metadata,now=Date.now()){
 const p=makePriceCache(daily,metadata,now),raw=JSON.stringify(p);parsePriceCache(raw,now);
 const old=await storage.readVersionOrMissing();
 if(old){
  const prev=parsePriceCache(old.raw,now,false);
  if(Date.parse(prev.generatedAt)>Date.parse(p.generatedAt))throw Error('price_cache_newer_exists');
  if(prev.generatedAt===p.generatedAt){if(old.raw!==raw)throw Error('price_cache_same_revision_conflict');return {status:'unchanged',count:p.ids.length,bytes:Buffer.byteLength(raw,'utf8')};}
 }
 const etag=await storage.putConditional(raw,old?.etag??null),hit=await storage.readVersion();
 if(!etag||hit.etag!==etag||hit.raw!==raw)throw Error('price_cache_readback');
 return {status:'saved',count:p.ids.length,bytes:Buffer.byteLength(raw,'utf8'),generatedAt:p.generatedAt};
}
