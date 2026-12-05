import {createDailySaleStripStorage,createDailySaleViewStorage,createDailyPriceCacheStorage} from './_ways-publication-storage.js';
import {publishPriceCache} from '../lib/sale-price-cache.mjs';
import {publishDailyView} from '../lib/sale-daily-publication.mjs';
import {publishStripView} from '../lib/sale-strip-publication.mjs';
async function mirror(create,save){let storage;try{storage=create();return await save(storage)}catch(e){console.warn('[sale-price-cache-shadow]',String(e?.message||'failed').slice(0,120));return {status:'unconfirmed'}}finally{storage?.close()}}
export async function shadowDailyPriceCache(snapshot,metadata,startedAt){
 if(process.env.VERCEL_ENV!=='production'||metadata.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.failedChecks!==0||metadata.scrapsBackendOk!==true)return {status:'skipped'};
 if(Date.now()-startedAt>250000)return {status:'skipped_budget'};
 const [price,dailyView,strip]=await Promise.all([
 mirror(createDailyPriceCacheStorage,s=>publishPriceCache(s,snapshot.daily,metadata)),
 mirror(createDailySaleViewStorage,s=>publishDailyView(s,snapshot.daily,metadata)),
 mirror(createDailySaleStripStorage,s=>publishStripView(s,snapshot,metadata))]);
 return {price,dailyView,strip};
}
