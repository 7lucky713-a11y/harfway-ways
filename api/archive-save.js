import {runArticleMutation} from './_sale-article-mutation.js';
import {saveArchiveArticleAtomic} from '../lib/archive-article-transaction.mjs';
import { neon } from '@neondatabase/serverless';
import { createHash } from 'node:crypto';
import { archiveDatabaseConfig, authorizeArchiveRequest, authorizeWordPressSyncRequest, archiveCors } from './archive-core.js';

function makeId(prefix,value){const hash=createHash('sha256').update(String(value||'')).digest('hex').slice(0,20);return `${prefix}:${hash}`}
function cleanString(value,max=150000){return String(value||'').trim().slice(0,max)}
function parseDate(value){const raw=cleanString(value,200);if(!raw)return null;const date=new Date(raw);return Number.isNaN(date.getTime())?null:date.toISOString()}
function cleanCandidate(x){return {name:cleanString(x?.name,500),url:cleanString(x?.url,4000),source:cleanString(x?.source,200),confidence:Math.max(0,Math.min(100,Number(x?.confidence)||0))}}

export const config={maxDuration:240};
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  archiveCors(res);
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});

  const auth=req.headers['x-harfway-publish-key']
    ? await authorizeWordPressSyncRequest(req)
    : await authorizeArchiveRequest(req);
  if(!auth.ok)return res.status(auth.status||401).json({ok:false,error:auth.error,authRequired:auth.authRequired});
  const config=auth.config||archiveDatabaseConfig();

  try{
    const payload=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});const article=payload.article||{};
    const url=cleanString(article.url,4000),title=cleanString(article.title,1000);if(!url||!title)return res.status(400).json({ok:false,error:'article_required'});
    const parsed=new URL(url);if(!/(^|\.)harf-way\.com$/i.test(parsed.hostname))return res.status(400).json({ok:false,error:'harf_way_url_only'});
    const contentId=makeId('content',url);const links=Array.isArray(payload.links)?payload.links.slice(0,100):[];const unresolved=(Array.isArray(payload.unresolved)?payload.unresolved:[]).slice(0,100).map(cleanCandidate).filter(x=>x.name);
    const assets=Array.isArray(article.images)?article.images.slice(0,100):[];const status=payload.status==='published'?'published':payload.status==='done'?'reviewed':'draft';const publishedAt=parseDate(article.date);
    const bodyText=cleanString(article.text,150000),excerpt=cleanString(article.excerpt||bodyText.slice(0,500),2000),featuredImageUrl=cleanString(article.featuredImage||'',4000);
    const metadata={fetchedUrl:article.url||url,salvageVersion:'1.0',contentSource:article.contentSource||'',unresolvedGames:unresolved,nameHints:(article.nameHints||[]).slice(0,120),storeLinks:(article.storeLinks||[]).slice(0,120),platformLinks:(article.platformLinks||article.storeLinks||[]).slice(0,120)};

    if(!config.url&&!config.production){
      return res.status(200).json({ok:true,simulated:true,previewOnly:true,writeMode:'preview-dry-run',authRequired:false,content:{id:contentId,title,url,status,games:links,assets,metadata}});
    }
    if(!config.url)return res.status(503).json({ok:false,error:'core_database_not_configured',writeMode:config.mode});

    const sql=neon(config.url);
    const normalizedLinks=links.map(link=>({gameId:cleanString(link?.gameId,500),excerpt:cleanString(link?.excerpt,8000),score:Math.max(0,Math.min(100,Number(link?.score)||0)),source:link?.source||''})).filter(link=>link.gameId);
    const normalizedAssets=assets.map((value,i)=>{const asset=value||{},sourceUrl=cleanString(asset.url||asset.sourceUrl,4000);return {id:makeId('asset',`${url}|${sourceUrl}`),url:sourceUrl,alt:cleanString(asset.alt,2000),sortOrder:i,featured:Boolean(asset.featured)}}).filter(asset=>asset.url);
    const {mutation:content,publication:salePublication}=await runArticleMutation(sql,config.production,options=>saveArchiveArticleAtomic(sql,{contentId,title,url,status,publishedAt,bodyText,excerpt,featuredImageUrl,metadata},normalizedLinks,normalizedAssets,options),{url});
    return res.status(200).json({ok:true,writeMode:config.mode,authRequired:auth.authRequired,content,salePublication});
  }catch(error){if(error?.sourceResult)return res.status(503).json({ok:false,error:'sale_publication_unconfirmed',sourceResult:error.sourceResult});console.error('[archive-save]',error);return res.status(500).json({ok:false,error:'archive_save_failed'});}
}
