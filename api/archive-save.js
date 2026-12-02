import { commitSaleRelevantEdit } from './_sale-manual-reconcile.js';
import { neon } from '@neondatabase/serverless';
import { createHash } from 'node:crypto';
import { archiveDatabaseConfig, authorizeArchiveRequest, archiveCors } from './archive-core.js';

export const config = { maxDuration: 120 };
function makeId(prefix,value){const hash=createHash('sha256').update(String(value||'')).digest('hex').slice(0,20);return `${prefix}:${hash}`}
function cleanString(value,max=150000){return String(value||'').trim().slice(0,max)}
function parseDate(value){const raw=cleanString(value,200);if(!raw)return null;const date=new Date(raw);return Number.isNaN(date.getTime())?null:date.toISOString()}
function cleanCandidate(x){return {name:cleanString(x?.name,500),url:cleanString(x?.url,4000),source:cleanString(x?.source,200),confidence:Math.max(0,Math.min(100,Number(x?.confidence)||0))}}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  archiveCors(res);
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
  if(req.method==='OPTIONS')return res.status(204).end();
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});

  const auth=await authorizeArchiveRequest(req);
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
    const gameIds=[...new Set(links.map(link=>cleanString(link?.gameId,500)).filter(Boolean))];
    const queries=[sql`
      SELECT 1 / CASE WHEN EXISTS (
        SELECT 1 FROM core.contents WHERE url=${url}
          AND (content_type IS DISTINCT FROM 'article' OR source IS DISTINCT FROM 'archive-salvager')
      ) THEN 0 ELSE 1 END AS archive_scope_guard
    `,sql`
      INSERT INTO core.contents (id,content_type,title,url,published_at,excerpt,body_text,featured_image_url,status,source,metadata,updated_at)
      VALUES (${contentId},'article',${title},${url},${publishedAt},${excerpt},${bodyText},${featuredImageUrl},${status},'archive-salvager',${JSON.stringify(metadata)}::jsonb,now())
      ON CONFLICT (url) DO UPDATE SET title=EXCLUDED.title,published_at=EXCLUDED.published_at,excerpt=EXCLUDED.excerpt,body_text=EXCLUDED.body_text,featured_image_url=EXCLUDED.featured_image_url,status=EXCLUDED.status,source=EXCLUDED.source,metadata=EXCLUDED.metadata,updated_at=now()
    `,
    sql`DELETE FROM core.content_game_links WHERE content_id=(SELECT id FROM core.contents WHERE url=${url} AND content_type='article' AND source='archive-salvager')`];
    for(const link of links){const gameId=cleanString(link?.gameId,500);if(!gameId)continue;queries.push(sql`
      INSERT INTO core.content_game_links (content_id,game_id,relation_type,mention_text,note,confidence,source,metadata,updated_at)
      VALUES ((SELECT id FROM core.contents WHERE url=${url} AND content_type='article' AND source='archive-salvager'),${gameId},'mentioned',${cleanString(link.excerpt,8000)},'',${Math.max(0,Math.min(100,Number(link.score)||0))},'archive-salvager',${JSON.stringify({matchSource:link.source||''})}::jsonb,now())
      ON CONFLICT (content_id,game_id) DO UPDATE SET mention_text=EXCLUDED.mention_text,confidence=EXCLUDED.confidence,metadata=EXCLUDED.metadata,updated_at=now()
    `)}
    queries.push(sql`DELETE FROM core.content_assets WHERE content_id=(SELECT id FROM core.contents WHERE url=${url} AND content_type='article' AND source='archive-salvager')`);
    for(let i=0;i<assets.length;i++){const asset=assets[i]||{},sourceUrl=cleanString(asset.url||asset.sourceUrl,4000);if(!sourceUrl)continue;const assetId=makeId('asset',`${url}|${sourceUrl}`);queries.push(sql`
      INSERT INTO core.content_assets (id,content_id,game_id,asset_type,source_url,alt_text,sort_order,metadata)
      VALUES (${assetId},(SELECT id FROM core.contents WHERE url=${url} AND content_type='article' AND source='archive-salvager'),NULL,${asset.featured?'featured_image':'image'},${sourceUrl},${cleanString(asset.alt,2000)},${i},${JSON.stringify({featured:Boolean(asset.featured)})}::jsonb)
      ON CONFLICT (content_id,source_url) DO UPDATE SET asset_type=EXCLUDED.asset_type,alt_text=EXCLUDED.alt_text,sort_order=EXCLUDED.sort_order,metadata=EXCLUDED.metadata
    `)}
    const saleWatch=await commitSaleRelevantEdit(sql,queries,gameIds,config.production,{articleUrl:url});
    const rows=await sql`SELECT id,title,url,status,games,assets,metadata,updated_at FROM core.content_catalog WHERE url=${url} LIMIT 1`;
    return res.status(200).json({ok:true,writeMode:config.mode,authRequired:auth.authRequired,content:rows[0]||null,saleWatch});
  }catch(error){console.error('[archive-save]',error);return res.status(500).json({ok:false,error:'archive_save_failed'});}
}
