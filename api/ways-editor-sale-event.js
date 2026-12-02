import {createPublicationStorage} from './_sale-publication-r2.js';
import {prepareEditorPublication,acceptEditorPublication,saveEditorPublication} from '../lib/sale-editor-publication.js';
import { timingSafeEqual } from 'node:crypto';
import { getSql,readSnapshot,lockManualSnapshotQuery,claimWaysEditorEventQuery,reserveWaysEditorEventQuery,saveManualDaily } from './_sales-snapshot-store.js';
import { normalizeWay,buildWaysLinkQueries } from './ways-core-sync.js';
import { loadScopedRows } from './_sale-manual-reconcile.js';
import { validateWaysState } from '../lib/sale-ways-delta.js';
import { editorEventScope,planEditorEvent } from '../lib/sale-ways-editor-event.js';
import { collectScopedChanges } from '../lib/sale-manual-coordinator.js';
import { executeManualDelta } from '../lib/sale-manual-delta.js';
import { getSteamPrices } from './_steam-sale-core.js';
import { getDailyFanatical } from './fanatical-prices-public.js';

export const config={maxDuration:60};
function authorized(req){
 const expected=String(process.env.SALE_WATCH_EVENT_SECRET||''),got=String(req.headers?.authorization||'');
 if(!expected||!got.startsWith('Bearer '))return false;
 const a=Buffer.from(got.slice(7)),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);
}
async function loadEventSource(sql,scope,revision){
 // The owner commits the revision and state in one transaction. Never trust
 // caller-supplied game rows, prices, or IDs.
 const source=await sql`SELECT theme_json->'games' AS games FROM public.showcases
   WHERE id='_manager_preview_state' AND theme_json->'_meta'->>'saleWatchRevision'=${revision} LIMIT 1`;
 if(source.length!==1)throw Error('ways_editor_state_revision_mismatch');
 const raw=validateWaysState({games:source[0].games});
 const games=raw.map(normalizeWay),ids=new Set(scope.ids);
 const appids=[...new Set(games.filter(g=>ids.has(g.id)&&g.status==='published'&&g.videoUrl&&g.steamAppId).map(g=>g.steamAppId))];
 const patterns=appids.map(id=>'^https://store[.]steampowered[.]com/app/'+id+'(/|$)');
 const rows=await sql`SELECT g.id,g.title,g.store_url,g.status,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'externalId',r.external_id))
    FROM core.game_refs r WHERE r.game_id=g.id),'[]'::jsonb) AS refs
   FROM core.games g WHERE g.status='active' AND (
     EXISTS(SELECT 1 FROM core.game_refs r WHERE r.game_id=g.id
       AND ((r.service='ways' AND r.external_id=ANY(${scope.ids}::text[]))
         OR (r.service='steam' AND r.external_id=ANY(${appids}::text[]))))
     OR g.store_url ~* ANY(${patterns}::text[])
   ) LIMIT 101`;
 if(rows.length>100)throw Error('ways_event_candidate_limit');
 return {raw,games,core:rows.map(g=>({id:g.id,title:g.title,storeUrl:g.store_url,status:g.status,refs:g.refs}))};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex');
 if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(process.env.VERCEL_ENV!=='production')return res.status(409).json({ok:false,error:'preview_no_live_events'});
 if(!authorized(req))return res.status(401).json({ok:false,error:'unauthorized_event'});
 // Hard gate remains until all external owners and recovery are verified.
 const publicationEnabled=process.env.SALE_PUBLICATION_ENABLED==='1'||process.env.SALE_PUBLICATION_WRITER_ENABLED==='1';
 const releaseVerified=false;
 if(publicationEnabled&&!releaseVerified)return res.status(503).json({ok:false,error:'editor_publication_release_gate_pending'});
 const revision=String(req.body?.revision||'');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(revision))return res.status(400).json({ok:false,error:'event_revision_invalid'});
 try{
   const storage=publicationEnabled?createPublicationStorage():null;
   if(req.body?.phase==='prepare'){
     if(!storage)return res.status(409).json({ok:false,error:'editor_publication_disabled'});
     const owner=await prepareEditorPublication(storage,revision);
     return res.status(200).json({ok:true,status:'closed',revision:owner.revision,etag:owner.etag});
   }
   if(req.body?.phase!==undefined&&req.body.phase!=='commit')return res.status(400).json({ok:false,error:'event_phase_invalid'});
   const previous=await readSnapshot(),scope=editorEventScope(previous,revision);
   if(scope.status!=='ready')return res.status(200).json({ok:true,...scope});
   const owner=storage?await acceptEditorPublication(storage,previous,revision):null;
   const sql=getSql(),source=await loadEventSource(sql,scope,revision);
   const plan=planEditorEvent({scope,games:source.games,core:source.core});
   await sql.transaction([lockManualSnapshotQuery(sql),claimWaysEditorEventQuery(sql,previous,revision),
     reserveWaysEditorEventQuery(sql,revision),...buildWaysLinkQueries(sql,plan.ways,plan.pending)]);
   let daily=previous.daily,priceRequests=0,steamMissing=0;
   if(plan.affected.length){
     const rows=await loadScopedRows(plan.affected,source.raw,scope.unlinked);
     const changes=collectScopedChanges(daily,plan.affected,rows),deadline=Date.now()+12000;
     const result=await executeManualDelta({daily,changes,fetchSteam:ids=>getSteamPrices(ids,true,deadline),fetchFan:ids=>getDailyFanatical(ids,deadline)});
     daily=result.daily;priceRequests=result.fetchIds.length;steamMissing=result.steamMissing.length;
   }
   const publication=await saveEditorPublication({storage,owner,previous,daily,revision,save:saveManualDaily,readCommitted:readSnapshot});
   return res.status(200).json({ok:true,status:publication.status==='publication_unconfirmed'?'pending_daily_rebuild':'updated',changed:plan.affected.length,priceRequests,steamMissing,...(storage?{publication}: {})});
 }catch(e){
   console.warn('[ways-editor-sale-event]',String(e?.message||'event_failed'));
   return res.status(200).json({ok:true,status:'pending_daily_rebuild',reason:'event_reconciliation_failed'});
 }
}
