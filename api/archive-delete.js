import {runArticleMutation} from './_sale-article-mutation.js';
import {deleteArchiveArticleAtomic} from '../lib/archive-article-transaction.mjs';
import { neon } from '@neondatabase/serverless';
import { archiveDatabaseConfig, authorizeArchiveRequest, archiveCors } from './archive-core.js';

function cleanString(value,max=4000){return String(value||'').trim().slice(0,max)}

export const config={maxDuration:240};
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  archiveCors(res);
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});

  const auth=await authorizeArchiveRequest(req);
  if(!auth.ok)return res.status(auth.status||401).json({ok:false,error:auth.error,authRequired:auth.authRequired});
  const config=auth.config||archiveDatabaseConfig();
  if(!config.url)return res.status(503).json({ok:false,error:config.production?'core_database_not_configured':'preview_database_not_configured',writeMode:config.mode});

  try{
    const payload=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    const url=cleanString(payload.url);
    if(!url)return res.status(400).json({ok:false,error:'url_required'});
    const parsed=new URL(url);
    if(!/(^|\.)harf-way\.com$/i.test(parsed.hostname))return res.status(400).json({ok:false,error:'harf_way_url_only'});

    const sql=neon(config.url);
    const {mutation:row,publication:salePublication}=await runArticleMutation(sql,config.production,options=>deleteArchiveArticleAtomic(sql,url,options),{url});
    if(!row)return res.status(404).json({ok:false,error:'archive_not_found'});
    return res.status(200).json({ok:true,writeMode:config.mode,authRequired:auth.authRequired,salePublication,deleted:{id:row.id,title:row.title,url:row.url,links:row.links||0,assets:row.assets||0}});
  }catch(error){if(error?.sourceResult)return res.status(503).json({ok:false,error:'sale_publication_unconfirmed',sourceResult:error.sourceResult});
    console.error('[archive-delete]',error);
    return res.status(500).json({ok:false,error:'archive_delete_failed'});
  }
}
