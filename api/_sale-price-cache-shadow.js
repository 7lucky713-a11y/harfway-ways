import {createDailySaleViewStorage,createDailyPriceCacheStorage} from './_ways-publication-storage.js';
import {publishPriceCache} from '../lib/sale-price-cache.mjs';
import {publishDailyView} from '../lib/sale-daily-publication.mjs';
export async function shadowDailyPriceCache(snapshot,metadata,startedAt){
 if(process.env.VERCEL_ENV!=='production'||metadata.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.failedChecks!==0||metadata.scrapsBackendOk!==true)return {status:'skipped'};
 // Preserve the existing cron deadline and successful Neon result.
 if(Date.now()-startedAt>250000)return {status:'skipped_budget'};
 let storage,viewStorage;
 try{storage=createDailyPriceCacheStorage();viewStorage=createDailySaleViewStorage();const settled=await Promise.allSettled([publishPriceCache(storage,snapshot.daily,metadata),publishDailyView(viewStorage,snapshot.daily,metadata)]);for(const r of settled)if(r.status==='rejected')console.warn('[sale-price-cache-shadow]',String(r.reason?.message||'failed').slice(0,120));return {price: settled[0].status==='fulfilled'?settled[0].value:{status:'unconfirmed'},dailyView:settled[1].status==='fulfilled'?settled[1].value:{status:'unconfirmed'}}}
 catch(e){console.warn('[sale-price-cache-shadow]',String(e?.message||'failed').slice(0,120));return {status:'unconfirmed'}}
 finally{storage?.close();viewStorage?.close()}
}
