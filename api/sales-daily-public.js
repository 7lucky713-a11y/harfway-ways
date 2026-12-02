import {readPublication,previewPublication} from '../lib/sale-publication.js';
import {createPublicationStorage} from './_sale-publication-r2.js';
export default async function handler(req,res){
 res.setHeader('Access-Control-Allow-Origin','*');
 res.setHeader('Cache-Control','no-store');
 res.setHeader('X-Robots-Tag','noindex');
 if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, OPTIONS');return res.status(204).end();}
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 try{
   const preview=process.env.VERCEL_ENV!=='production';
   const read=preview?async()=>previewPublication():async()=>(await createPublicationStorage().readVersion()).raw;
   const data=await readPublication({read});
   return res.status(200).json({...data,...(preview?{preview:true}:{})});
 }catch{return res.status(503).json({ok:false,error:'daily_publication_not_ready'});}
}
