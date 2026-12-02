import {createSaleProofStorage} from './_sale-publication-r2.js';
import {readPublication} from '../lib/sale-publication.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');
 if(req.method!=='GET')return res.status(405).json({ok:false});
 try{const storage=createSaleProofStorage();const data=await readPublication({read:async()=>(await storage.readVersion()).raw});return res.status(200).json({...data,preview:true,synthetic:true});}
 catch{return res.status(503).json({ok:false,error:'daily_publication_not_ready'});}
}
