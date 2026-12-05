import {createDailyPriceCacheStorage} from './_ways-publication-storage.js';
import {publishPriceCache} from '../lib/sale-price-cache.mjs';
export async function shadowDailyPriceCache(snapshot,metadata,startedAt){
 if(process.env.VERCEL_ENV!=='production'||metadata.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.failedChecks!==0||metadata.scrapsBackendOk!==true)return {status:'skipped'};
 // Preserve the existing cron deadline and successful Neon result.
 if(Date.now()-startedAt>250000)return {status:'skipped_budget'};
 let storage;
 try{storage=createDailyPriceCacheStorage();return await publishPriceCache(storage,snapshot.daily,metadata)}
 catch(e){console.warn('[sale-price-cache-shadow]',String(e?.message||'failed').slice(0,120));return {status:'unconfirmed'}}
 finally{storage?.close()}
}
