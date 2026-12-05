import {createDailyPriceCacheReader} from './_ways-publication-storage.js';
import {legacyPriceResponse} from '../lib/sale-legacy-price-response.mjs';
import {previewInput} from '../lib/sale-daily-view.js';
import {makePriceCache} from '../lib/sale-price-cache.mjs';
export function legacyPriceCacheEnabled(env=process.env){return env.VERCEL_ENV!=='production'||env.SALE_LEGACY_PRICE_R2_ENABLED==='1'}
export async function serveLegacyPriceCache(res,appids,kind){
 res.setHeader('Cache-Control','no-store');
 let storage;
 try{
  let raw;
  if(process.env.VERCEL_ENV!=='production'){
    const now=Date.now();raw=JSON.stringify(makePriceCache(previewInput(now),{dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0},now));
  }else{storage=createDailyPriceCacheReader();const hit=await storage.readVersion();if(!hit?.etag)throw Error('price_cache_unconfirmed');raw=hit.raw}
  const data=legacyPriceResponse(raw,appids,kind);
  if(process.env.VERCEL_ENV!=='production')data.preview=true;
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=60');
  return res.status(200).json(data);
 }catch{return res.status(503).json({ok:false,error:'daily_price_cache_unavailable'})}
 finally{storage?.close()}
}
