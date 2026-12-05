import {createDailyPriceCacheReader} from './_ways-publication-storage.js';
import {priceBadgeView,makePriceCache} from '../lib/sale-price-cache.mjs';
import {previewInput} from '../lib/sale-daily-view.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(process.env.VERCEL_ENV!=='production'){
  const now=Date.now(),cache=makePriceCache(previewInput(now),{dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0},now);
  return res.status(200).json({...priceBadgeView(JSON.stringify(cache),now),preview:true});
 }
 if(process.env.WAYS_PRICE_CACHE_ENABLED!=='1')return res.status(503).json({ok:false,error:'price_badges_disabled'});
 let storage;
 try{
  storage=createDailyPriceCacheReader();const hit=await storage.readVersion();if(!hit?.etag)throw Error('price_cache_unconfirmed');
  const result=priceBadgeView(hit.raw);
  // Client enforces per-offer expiry; no stale-on-error cache policy.
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=60');
  return res.status(200).json(result);
 }catch{return res.status(503).json({ok:false,error:'price_badges_unavailable'})}
 finally{storage?.close()}
}
