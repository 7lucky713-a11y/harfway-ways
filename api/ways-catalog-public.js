import {readWaysCatalog,fixtureWaysCatalog} from '../lib/ways-public-catalog.js';
import {createPublicationStorage} from './_sale-publication-r2.js';
export default async function handler(req,res){
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 try{
   const preview=process.env.VERCEL_ENV!=='production';
   if(preview)res.setHeader('X-Robots-Tag','noindex');
   // No fallback to live editor, core, labels or static Git list.
   const value=await readWaysCatalog(preview?async()=>fixtureWaysCatalog():async()=>(await createPublicationStorage('ways').readVersion()).raw);
   return res.status(200).json({...value,...(preview?{preview:true}:{})});
 }catch{return res.status(503).json({ok:false,error:'ways_catalog_not_ready'});}
}
