// INFRA-001 A75b — candidate only; A74 revision contract, no automatic clearing.
import {randomUUID} from 'node:crypto';
const SNAPSHOT_ID='runtime-sale-watch-live-v1';
export function sourceFenceQuery(sql, revision){
  if(typeof revision!=='string'||!/^[-a-f0-9]{36}$/.test(revision))throw Error('sale_source_revision_invalid');
  return sql`WITH fence AS (
    UPDATE core.contents SET metadata=(COALESCE(metadata,'{}'::jsonb)-'manualSaleFinishedRevision')||jsonb_build_object('saleSourceRevision',${revision}::text,'saleSourceDirty',true,'manualSaleStartedAt',now()::text,'manualInheritedDirty',COALESCE(metadata->'saleSourceDirty','false'::jsonb))
    WHERE id=${SNAPSHOT_ID} AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
      AND COALESCE(metadata->'saleSourceDirty','false'::jsonb) IN ('false'::jsonb,'true'::jsonb)
      AND (COALESCE(metadata->'saleSourceDirty','false'::jsonb)='false'::jsonb
        OR metadata->>'manualSaleFinishedRevision'=metadata->>'saleSourceRevision'
        OR (metadata->>'manualSaleStartedAt')::timestamptz < now()-interval '330 seconds')
      AND (metadata->>'dailyAttemptStartedAt' IS NULL
        OR metadata->>'dailyFinishedAttemptStartedAt'=metadata->>'dailyAttemptStartedAt'
        OR (metadata->>'dailyAttemptStartedAt')::timestamptz < now()-interval '330 seconds')
    RETURNING id
  ) SELECT 1 / CASE WHEN count(*)=1 THEN 1 ELSE 0 END AS sale_source_guard FROM fence`;
}
export async function archiveTransaction(sql, queries, {production,revision=randomUUID()}={}){
  if(typeof production!=='boolean')throw Error('archive_environment_required');
  if(!Array.isArray(queries)||!queries.length)throw Error('archive_queries_required');
  const results=await sql.transaction(production?[sourceFenceQuery(sql,revision),...queries]:queries);
  return production?results.slice(1):results;
}
export async function saveArchiveArticleAtomic(sql, a, links, assets, options) {
  const q = [sql`
    INSERT INTO core.contents (id,content_type,title,url,published_at,excerpt,body_text,featured_image_url,status,source,metadata,updated_at)
    VALUES (${a.contentId},'article',${a.title},${a.url},${a.publishedAt},${a.excerpt},${a.bodyText},${a.featuredImageUrl},${a.status},'archive-salvager',${JSON.stringify(a.metadata)}::jsonb,now())
    ON CONFLICT (url) DO UPDATE SET title=EXCLUDED.title,published_at=EXCLUDED.published_at,excerpt=EXCLUDED.excerpt,body_text=EXCLUDED.body_text,featured_image_url=EXCLUDED.featured_image_url,status=EXCLUDED.status,metadata=EXCLUDED.metadata,updated_at=now()
    WHERE core.contents.content_type='article' AND core.contents.source='archive-salvager'
  `,sql`
    SELECT 1 / CASE WHEN EXISTS (SELECT 1 FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager') THEN 1 ELSE 0 END AS archive_scope_guard
  `,sql`
    DELETE FROM core.content_game_links WHERE content_id=(SELECT id FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager')
  `];
  for (const l of links) q.push(sql`
    INSERT INTO core.content_game_links (content_id,game_id,relation_type,mention_text,note,confidence,source,metadata,updated_at)
    VALUES ((SELECT id FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager'),${l.gameId},'mentioned',${l.excerpt},'',${l.score},'archive-salvager',${JSON.stringify({matchSource:l.source})}::jsonb,now())
    ON CONFLICT (content_id,game_id) DO UPDATE SET mention_text=EXCLUDED.mention_text,confidence=EXCLUDED.confidence,metadata=EXCLUDED.metadata,updated_at=now()
  `);
  q.push(sql`DELETE FROM core.content_assets WHERE content_id=(SELECT id FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager')`);
  for (const x of assets) q.push(sql`
    INSERT INTO core.content_assets (id,content_id,game_id,asset_type,source_url,alt_text,sort_order,metadata)
    VALUES (${x.id},(SELECT id FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager'),NULL,${x.featured?'featured_image':'image'},${x.url},${x.alt},${x.sortOrder},${JSON.stringify({featured:x.featured})}::jsonb)
    ON CONFLICT (content_id,source_url) DO UPDATE SET asset_type=EXCLUDED.asset_type,alt_text=EXCLUDED.alt_text,sort_order=EXCLUDED.sort_order,metadata=EXCLUDED.metadata
  `);
  q.push(sql`SELECT id,title,url,status,games,assets,metadata,updated_at FROM core.content_catalog WHERE id=(SELECT id FROM core.contents WHERE url=${a.url} AND content_type='article' AND source='archive-salvager') LIMIT 1`);
  if(options?.captureAffected)q.unshift(sql`SELECT l.game_id FROM core.content_game_links l JOIN core.contents c ON c.id=l.content_id WHERE c.url=${a.url} AND c.content_type='article' AND c.source='archive-salvager'`);
  const results = await archiveTransaction(sql,q,options),content=results.at(-1)?.[0]??null;
  if(options?.captureAffected)return {content,affectedIds:[...new Set([...(results[0]||[]).map(x=>String(x.game_id||'')),...links.map(x=>x.gameId)].filter(Boolean))]};
  return content;
}

// Scope deletion to archive-owned articles; lock before obtaining dependent counts.
// Requires actual FK cascade semantics to be verified before integration.
export async function deleteArchiveArticleAtomic(sql, url, options) {
  const result = await archiveTransaction(sql,[
    sql`WITH target AS MATERIALIZED (
      SELECT id,title,url FROM core.contents WHERE url=${url} AND content_type='article' AND source='archive-salvager' FOR UPDATE
    ), counts AS MATERIALIZED (
      SELECT t.id, (SELECT COALESCE(jsonb_agg(l.game_id),'[]'::jsonb) FROM core.content_game_links l WHERE l.content_id=t.id) AS game_ids, (SELECT count(*)::int FROM core.content_game_links l WHERE l.content_id=t.id) AS links, (SELECT count(*)::int FROM core.content_assets x WHERE x.content_id=t.id) AS assets FROM target t
    ), removed AS (
      DELETE FROM core.contents a USING target t WHERE a.id=t.id AND a.content_type='article' AND a.source='archive-salvager' RETURNING a.id,a.title,a.url
    ) SELECT r.id,r.title,r.url,c.links,c.assets,c.game_ids FROM removed r JOIN counts c ON c.id=r.id`
  ],options);
  const row=result[0]?.[0]??null;
  if(!row)return options?.captureAffected?{content:null,affectedIds:[]}:null;
  const {game_ids,...content}=row;
  return options?.captureAffected?{content,affectedIds:Array.isArray(game_ids)?game_ids.map(String):[]}:content;
}
