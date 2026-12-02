import { randomUUID } from 'node:crypto';
import { getSql,lockManualSnapshotQuery,markManualDirtyQuery,readSnapshot,saveManualDaily } from './_sales-snapshot-store.js';
import { projectCoreRows } from './sales-catalog.js';
import { executeManualDelta } from '../lib/sale-manual-delta.js';
import { getSteamPrices } from './_steam-sale-core.js';
import { getDailyFanatical } from './fanatical-prices-public.js';
import { filterVerifiedWays } from '../lib/sale-ways-delta.js';
import { collectScopedChanges, reconcileDirtyDelta } from '../lib/sale-manual-coordinator.js';

// For production only, the mutation and durable dirty marker are atomic.
// Preview retains its existing isolated DB behavior; no live price work.
export async function commitSaleRelevantEdit(sql,queries,gameIds,production,{articleUrl=null,wayId=null,wayIntent=null,verifiedWays=null,captureLast=false}={}){
  if(!production){const r=await sql.transaction(queries);return {status:'preview_not_connected',...(captureLast?{mutationRows:r.at(-1)}:{})};}
  const revision=randomUUID();
  // Serialize connected mutations on the existing snapshot row BEFORE reading old
  // article links. The next statement sees the preceding committed edit.
  // Reservation, old+new dirty IDs and all source writes roll back together.
  const results=await sql.transaction([
    lockManualSnapshotQuery(sql),
    ...(wayIntent?[sql`SELECT 1 / CASE WHEN EXISTS (SELECT 1 FROM core.contents
      WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
      AND jsonb_typeof(COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb))='array'
      AND (${wayIntent}::text='link' OR COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb) ? ${wayId}::text
        OR jsonb_array_length(COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb))<2000)
    ) THEN 1 ELSE 0 END AS ways_intent_guard`]:[]),
    markManualDirtyQuery(sql,gameIds,revision,articleUrl,wayId,wayIntent),...queries
  ]);
  const extra=captureLast?{mutationRows:results.at(-1)}:{};
  if(results[wayIntent?2:1]?.length!==1)return {status:'no_snapshot',...extra};
  try{
    const result=await reconcileDirtyDelta({revision,read:readSnapshot,load:ids=>loadScopedRows(ids,verifiedWays),
      execute:args=>executeManualDelta({...args,fetchSteam:ids=>getSteamPrices(ids,true,Date.now()+45000),fetchFan:ids=>getDailyFanatical(ids,Date.now()+45000)}),
      save:saveManualDaily});
    return {...result,...extra};
  }catch(e){console.warn('[sale-manual-delta]',String(e?.message||'manual_delta_failed'));return {status:'pending_daily_rebuild',reason:String(e?.message||'manual_delta_failed'),...extra};}
}

export async function loadScopedRows(ids,verifiedWays=null,unlinked=[]){
  // One targeted database statement; no complete catalog or scraps fetch.
  const sql=getSql();
  const rows=await sql`
    SELECT c.id,c.title,c.description,c.store_url,c.category,c.status,c.source_of_truth,c.tags,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'externalId',r.external_id,'externalUrl',r.external_url,'metadata',r.metadata) ORDER BY r.service,r.external_id)
        FROM core.game_refs r WHERE r.game_id=c.id AND r.service=ANY(ARRAY['steam','nintendo','playstation','xbox','itch','dlsite','booth','google_play','app_store','epic','gog','gamejolt','unityroom','novelgame','freem','official','web','playlist','ways','playback','yorimichi','scrap','scraps','scrapbook']::text[])), '[]'::jsonb) AS refs,
      (SELECT jsonb_build_object('url',a.url,'title',a.title,'status',a.status)
        FROM core.content_game_links l JOIN core.contents a ON a.id=l.content_id
        WHERE l.game_id=c.id AND a.content_type='article' AND a.source='archive-salvager' AND COALESCE(a.url,'')<>''
        ORDER BY CASE a.status WHEN 'published' THEN 0 WHEN 'reviewed' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END,
          COALESCE(a.published_at,a.updated_at) DESC NULLS LAST,a.updated_at DESC NULLS LAST LIMIT 1) AS article
    FROM core.game_catalog c WHERE c.status='active' AND c.id=ANY(${ids}::text[])
  `;
  const games=rows.map(r=>({id:String(r.id),title:r.title,description:r.description,storeUrl:r.store_url,category:r.category,status:r.status,sourceOfTruth:r.source_of_truth,tags:r.tags,refs:r.refs}));
  const articles=new Map(rows.filter(r=>r.article).map(r=>[String(r.id),r.article]));
  return projectCoreRows(verifiedWays===null?games:filterVerifiedWays(games,verifiedWays,unlinked),new Map(),articles);
}
