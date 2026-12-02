import {readSnapshot} from './_sales-snapshot-store.js';
import {readDaily} from '../lib/sale-daily-generator.js';
import {previewDailyView} from '../lib/sale-daily-view.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(process.env.VERCEL_ENV!=='production')return res.status(200).json(previewDailyView());
 if(process.env.SALE_DAILY_PAGE_ENABLED!=='1')return res.status(503).json({ok:false,error:'daily_reader_disabled'});
 try{const snapshot=await readSnapshot();
 if(['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>snapshot?.metadata?.[k]!==undefined&&(!Array.isArray(snapshot.metadata[k])||snapshot.metadata[k].length)))throw Error('daily_reader_pending');
 return res.status(200).json(readDaily(snapshot));}
 catch{return res.status(503).json({ok:false,error:'daily_reader_not_ready'});}
}
