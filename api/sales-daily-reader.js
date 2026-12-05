import {createDailySaleViewStorage} from './_ways-publication-storage.js';
import {readDailyPublication} from '../lib/sale-daily-publication.mjs';
import {previewDailyView} from '../lib/sale-daily-view.js';
import {readSnapshot} from './_sales-snapshot-store.js';
import {readDaily} from '../lib/sale-daily-generator.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(process.env.VERCEL_ENV!=='production')return res.status(200).json(previewDailyView());
 if(process.env.SALE_DAILY_R2_ENABLED==='1'){
  let storage;
  try{storage=createDailySaleViewStorage();const h=await storage.readVersion();if(!h?.etag)throw Error('daily_publication_unconfirmed');const data=readDailyPublication(h.raw);res.setHeader('Cache-Control','public, max-age=0, s-maxage=60');return res.status(200).json(data)}
  catch{return res.status(503).json({ok:false,error:'daily_reader_not_ready'})}
  finally{storage?.close()}
 }
 if(process.env.SALE_DAILY_PAGE_ENABLED!=='1')return res.status(503).json({ok:false,error:'daily_reader_disabled'});
 try{const snapshot=await readSnapshot();if(['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>snapshot?.metadata?.[k]!==undefined&&(!Array.isArray(snapshot.metadata[k])||snapshot.metadata[k].length)))throw Error('daily_reader_pending');return res.status(200).json(readDaily(snapshot));}
 catch{return res.status(503).json({ok:false,error:'daily_reader_not_ready'});}
}
