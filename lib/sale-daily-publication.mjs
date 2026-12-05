import {publicationFields,publicationSequence,comparePublication} from './sale-publication-order.mjs';
import {dailyView} from './sale-daily-view.js';
import {makePriceCache} from './sale-price-cache.mjs';
export function makeDailyPublication(daily,metadata,now=Date.now()){
 const price=makePriceCache(daily,metadata,now),v=dailyView(daily,now);
 return {schema:'sale-daily-publication-v1',generatedAt:price.generatedAt,...publicationFields(metadata),rows:v.rows,prices:price.prices,products:price.products};
}
export function readDailyPublication(raw,now=Date.now()){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2*1024*1024)throw Error('daily_publication_size');
 const p=JSON.parse(raw);publicationSequence(p?.publicationSequence);if(p?.schema!=='sale-daily-publication-v1')throw Error('daily_publication_schema');
 const v=dailyView(p,now);if(!v.rows.length)throw Error('daily_publication_empty');return v;
}
export async function publishDailyView(storage,daily,metadata,now=Date.now()){
 const p=makeDailyPublication(daily,metadata,now),raw=JSON.stringify(p);readDailyPublication(raw,now);
 const old=await storage.readVersionOrMissing();
 if(old){const prior=JSON.parse(old.raw);if(prior?.schema!==p.schema||!Number.isFinite(Date.parse(prior.generatedAt)))throw Error('daily_publication_previous_invalid');
 const order=comparePublication(prior,p);
 if(order<0)throw Error('daily_publication_newer_exists');
 if(order===0){if(old.raw!==raw)throw Error('daily_publication_same_revision_conflict');return {status:'unchanged',bytes:Buffer.byteLength(raw)};}}
 const etag=await storage.putConditional(raw,old?.etag??null),hit=await storage.readVersion();
 if(!etag||hit.etag!==etag||hit.raw!==raw)throw Error('daily_publication_readback');
 return {status:'saved',rows:p.rows.length,bytes:Buffer.byteLength(raw),generatedAt:p.generatedAt};
}
