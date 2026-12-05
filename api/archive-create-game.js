import { neon } from '@neondatabase/serverless';
import { archivePublicationReply } from './_ways-local-owner.js';
import { archiveSaleRunner } from './_sale-manual-owner.js';
import { createHash } from 'node:crypto';
import { archiveDatabaseConfig, authorizeArchiveRequest, archiveCors } from './archive-core.js';
import { normalizeGameLinks, choosePrimaryLink } from './game-link-utils.js';

function clean(v,max=4000){return String(v||'').trim().slice(0,max)}
function normalizeTitle(v=''){
  return String(v).normalize('NFKC').toLowerCase()
    .replace(/[\s:：・!！?？'"“”‘’()（）\[\]【】_\-–—～~]+/g,'');
}
function slugify(v=''){
  return String(v).normalize('NFKC').toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff]+/g,'-')
    .replace(/^-+|-+$/g,'').slice(0,64)||'game';
}
function shortHash(v=''){return createHash('sha256').update(String(v)).digest('hex').slice(0,8)}
function canonicalStore(url=''){
  if(!url)return '';
  try{const u=new URL(url);return `${u.origin}${u.pathname.replace(/\/$/,'')}`.toLowerCase()}catch{return String(url).trim().toLowerCase()}
}
function looksSameTitle(a='',b=''){
  const x=normalizeTitle(a),y=normalizeTitle(b);if(!x||!y)return false;
  if(x===y)return true;
  const shorter=x.length<=y.length?x:y;const longer=x.length>y.length?x:y;
  return shorter.length>=5&&longer.includes(shorter);
}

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
    const payload=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    const title=clean(payload.title,500);
    const articleUrl=clean(payload.articleUrl,4000);
    const legacyStore=clean(payload.storeUrl,4000);
    const rawLinks=[...(Array.isArray(payload.links)?payload.links:[]),...(legacyStore?[{url:legacyStore,primary:true,source:'legacy-store-url'}]:[])];
    const links=normalizeGameLinks(rawLinks);
    const explicitPrimary=clean(payload.primaryUrl,4000);
    const primary=links.find(x=>x.url===explicitPrimary)||choosePrimaryLink(links);
    if(primary)links.forEach(x=>x.primary=x.url===primary.url);
    const storeUrl=primary?.url||legacyStore||'';
    const steam=links.find(x=>x.service==='steam')||null;

    if(!title)return res.status(400).json({ok:false,error:'title_required'});
    if(articleUrl){const u=new URL(articleUrl);if(!/(^|\.)harf-way\.com$/i.test(u.hostname))return res.status(400).json({ok:false,error:'harf_way_article_only'})}

    if(!config.url&&!config.production){
      const base=steam?`steam-${steam.externalId}`:`${slugify(title)}-${shortHash(`${title}|${storeUrl}|${articleUrl}`)}`;
      const gameId=`preview-game-salvage-${base}`;
      return res.status(200).json({
        ok:true,created:true,simulated:true,previewOnly:true,steamAppId:steam?.externalId||null,
        writeMode:'preview-dry-run',links,
        game:{id:gameId,title,store_url:storeUrl,article_url:articleUrl,category:'',status:'active',source_of_truth:'archive-salvager-preview'}
      });
    }

    if(!config.url)return res.status(503).json({ok:false,error:'core_database_not_configured',writeMode:config.mode});
    const sql=neon(config.url);
    return await archivePublicationReply(sql,res,async (reply,sql)=>{

    for(const link of links){
      const refHit=await sql`
        SELECT g.id,g.title,g.store_url,g.article_url,g.category,g.status,g.source_of_truth
        FROM core.game_refs r JOIN core.games g ON g.id=r.game_id
        WHERE r.service=${link.service} AND r.external_id=${link.externalId} LIMIT 1
      `;
      if(refHit[0])return reply(200,{ok:true,created:false,game:refHit[0],duplicateBy:`${link.service}_ref`,writeMode:config.mode,links});
    }

    const exactTitle=await sql`
      SELECT id,title,store_url,article_url,category,status,source_of_truth
      FROM core.games WHERE lower(title)=lower(${title}) LIMIT 1
    `;
    if(exactTitle[0])return reply(200,{ok:true,created:false,game:exactTitle[0],duplicateBy:'title',writeMode:config.mode,links});

    if(storeUrl){
      const storeHit=await sql`
        SELECT id,title,store_url,article_url,category,status,source_of_truth
        FROM core.games WHERE store_url<>'' LIMIT 1000
      `;
      const canonical=canonicalStore(storeUrl);
      const duplicate=storeHit.find(g=>canonicalStore(g.store_url)===canonical||looksSameTitle(g.title,title));
      if(duplicate)return reply(200,{ok:true,created:false,game:duplicate,duplicateBy:canonicalStore(duplicate.store_url)===canonical?'store_url':'normalized_title',writeMode:config.mode,links});
    }else{
      const titlePool=await sql`
        SELECT id,title,store_url,article_url,category,status,source_of_truth
        FROM core.games LIMIT 1000
      `;
      const duplicate=titlePool.find(g=>looksSameTitle(g.title,title));
      if(duplicate)return reply(200,{ok:true,created:false,game:duplicate,duplicateBy:'normalized_title',writeMode:config.mode,links});
    }

    const base=steam?`steam-${steam.externalId}`:`${slugify(title)}-${shortHash(`${title}|${storeUrl}|${articleUrl}`)}`;
    let gameId=`game-salvage-${base}`;
    const idHit=await sql`SELECT id FROM core.games WHERE id=${gameId} LIMIT 1`;
    if(idHit[0])gameId=`${gameId}-${shortHash(Date.now())}`;

    const rows=await sql`
      INSERT INTO core.games (id,title,description,store_url,article_url,category,status,source_of_truth,updated_at)
      VALUES (${gameId},${title},'',${storeUrl},${articleUrl},'','active','archive-salvager',now())
      RETURNING id,title,store_url,article_url,category,status,source_of_truth,created_at,updated_at
    `;

    for(const link of links){
      await sql`
        INSERT INTO core.game_refs (service,external_id,game_id,external_url,metadata,updated_at)
        VALUES (
          ${link.service},${link.externalId},${gameId},${link.url},
          ${JSON.stringify({source:'archive-salvager',label:link.label,name:link.name||'',primary:!!link.primary})}::jsonb,now()
        )
        ON CONFLICT (service,external_id) DO UPDATE SET
          game_id=EXCLUDED.game_id,external_url=EXCLUDED.external_url,metadata=EXCLUDED.metadata,updated_at=now()
      `;
    }

    return reply(200,{ok:true,created:true,game:rows[0],steamAppId:steam?.externalId||null,links,writeMode:config.mode});
    },archiveSaleRunner(config.production));
  }catch(error){
    if(error?.sourceResult)return res.status(503).json({ok:false,error:'publication_unconfirmed',sourceResult:error.sourceResult});
    console.error('[archive-create-game]',error);
    return res.status(500).json({ok:false,error:'archive_create_game_failed'});
  }
}
