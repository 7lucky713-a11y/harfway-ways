import {publicationFields,publicationSequence,comparePublication} from './sale-publication-order.mjs';
import {dailyView} from './sale-daily-view.js';
const SCHEMA='sale-price-cache-v1';
const validTime=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&now-Date.parse(v)<=26*3600000;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function makePriceCache(daily,metadata,now=Date.now()){
 if(metadata?.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.scrapsBackendOk!==true||metadata.failedChecks!==0)throw Error('price_cache_incomplete');
 const v=dailyView(daily,now),ids=[...new Set(v.rows.map(r=>r.appid).filter(Boolean))].sort();
 if(!ids.length||ids.length>600)throw Error('price_cache_coverage');
 const unavailableIds=ids.filter(id=>!Object.hasOwn(v.prices,id));
 if(unavailableIds.length&&(metadata.publicationKind!=='manual'||unavailableIds.some(id=>{
 const p=daily.prices?.[id],t=Date.parse(p?.checkedAt),e=Date.parse(p?.saleEndsAt);
 return p?.ok!==true||p.appid!==id||!Number.isFinite(t)||t>now||!(now-t>26*3600000||p.onSale===true&&Number.isFinite(e)&&e<=now);
 })))throw Error('price_cache_coverage');
 return {schema:SCHEMA,generatedAt:v.updatedAt,...publicationFields(metadata),ids,prices:v.prices,products:v.products,...(unavailableIds.length?{unavailableIds}:{})};
}
export function parsePriceCache(raw,now=Date.now(),requireFresh=true){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2*1024*1024)throw Error('price_cache_invalid');
 const p=JSON.parse(raw);publicationSequence(p?.publicationSequence);
 if(p?.schema!==SCHEMA||!Array.isArray(p.ids)||!p.ids.length||p.ids.length>600||new Set(p.ids).size!==p.ids.length||p.ids.some(id=>typeof id!=='string'||!/^\d{1,12}$/.test(id))||!object(p.prices)||!object(p.products)||!Number.isFinite(Date.parse(p.generatedAt))||Date.parse(p.generatedAt)>now||(requireFresh&&!validTime(p.generatedAt,now)))throw Error('price_cache_invalid');
 const missing=p.unavailableIds??[];
 if(!Array.isArray(missing)||new Set(missing).size!==missing.length||missing.some(id=>!p.ids.includes(id)||Object.hasOwn(p.prices,id))||Object.keys(p.prices).length+missing.length!==p.ids.length||p.ids.some(id=>!missing.includes(id)&&(!Object.hasOwn(p.prices,id)||p.prices[id]?.appid!==id||p.prices[id]?.ok!==true))||Object.keys(p.products).some(id=>!p.ids.includes(id)||p.products[id]?.appid!==id))throw Error('price_cache_invalid');
 return p;
}
export async function publishPriceCache(storage,daily,metadata,now=Date.now()){
 const p=makePriceCache(daily,metadata,now),raw=JSON.stringify(p);parsePriceCache(raw,now);
 const old=await storage.readVersionOrMissing();
 if(old){
  const prev=parsePriceCache(old.raw,now,false);
  const order=comparePublication(prev,p);
  if(order<0)throw Error('price_cache_newer_exists');
  if(order===0){if(old.raw!==raw)throw Error('price_cache_same_revision_conflict');return {status:'unchanged',count:p.ids.length,bytes:Buffer.byteLength(raw,'utf8')};}
 }
 const etag=await storage.putConditional(raw,old?.etag??null),hit=await storage.readVersion();
 if(!etag||hit.etag!==etag||hit.raw!==raw)throw Error('price_cache_readback');
 return {status:'saved',count:p.ids.length,bytes:Buffer.byteLength(raw,'utf8'),generatedAt:p.generatedAt};
}

// WAYS badges need only currently valid sale prices, not every game or description.
export function priceBadgeView(raw,now=Date.now()){
 const p=parsePriceCache(raw,now);
 const v=dailyView({generatedAt:p.generatedAt,rows:p.ids.map(appid=>({id:appid,appid,sources:['ways']})),prices:p.prices,products:p.products},now);
 const prices={},products={};
 for(const [id,s] of Object.entries(v.prices))if(s.ok&&s.priceAvailable&&s.currency==='JPY'&&s.onSale&&s.discountPercent>0)prices[id]={ok:true,priceAvailable:true,currency:'JPY',onSale:true,finalYen:s.finalYen,discountPercent:s.discountPercent,checkedAt:s.checkedAt,saleEndsAt:s.saleEndsAt};
 for(const [id,x] of Object.entries(v.products))if(x.ok&&x.onSale&&x.discountPercent>0)products[id]={ok:true,currency:'JPY',onSale:true,inStock:x.inStock,price:x.price,discountPercent:x.discountPercent,affiliateUrl:x.affiliateUrl,priceRequiresCoupon:x.priceRequiresCoupon,couponCode:x.couponCode,validUntil:x.validUntil,checkedAt:x.checkedAt};
 return {ok:true,schema:'ways-price-badges-v1',updatedAt:v.updatedAt,prices,products};
}
