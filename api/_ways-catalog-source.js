// One consistent PostgreSQL statement, after source mutation only.
// Not a public route. Requires verified same DB as actual editor owner.
import {getSql} from './_sales-snapshot-store.js';
const MAX=2000;
export function decodeWaysSources(row){
 if(!row||Number(row.editorCount)!==1||!Array.isArray(row.editorGames)||!Array.isArray(row.coreGames)||!Array.isArray(row.definitions)||
    row.editorGames.length>MAX||row.coreGames.length>MAX||row.definitions.length>MAX)throw Error('ways_update_source_incomplete');
 return {editorGames:row.editorGames,coreGames:row.coreGames,definitions:row.definitions,complete:{editor:true,core:true,labels:true}};
}
export async function readWaysCatalogSources(sql=getSql()){
 const rows=await sql\`
 WITH editor AS (SELECT theme_json->'games' AS games FROM public.showcases WHERE id='_manager_preview_state' LIMIT 2),
 core_rows AS (
 SELECT c.id,c.title,c.description,c.store_url AS "storeUrl",c.article_url AS "articleUrl",c.category,c.tags,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'externalId',r.external_id,'externalUrl',r.external_url) ORDER BY r.service,r.external_id)
 FROM core.game_refs r WHERE r.game_id=c.id AND r.service=ANY(ARRAY['steam','nintendo','playstation','xbox','itch','dlsite','booth','google_play','app_store','epic','gog','gamejolt','unityroom','novelgame','freem','official','web']::text[])),'[]'::jsonb) AS refs
 FROM core.game_catalog c WHERE c.status='active' ORDER BY c.updated_at DESC,c.title ASC,c.id LIMIT 2001
 ), label_rows AS (
 SELECT COALESCE(NULLIF(btrim(metadata->>'key'),''),btrim(title)) AS key,btrim(title) AS name,COALESCE(excerpt,'') AS description
 FROM core.contents WHERE content_type='ways_label' AND source='ways-label-editor' AND status='active' ORDER BY updated_at DESC,id LIMIT 2001
 )
 SELECT (SELECT count(*)::int FROM editor) AS "editorCount",(SELECT games FROM editor LIMIT 1) AS "editorGames",
 COALESCE((SELECT jsonb_agg(to_jsonb(c)) FROM core_rows c),'[]'::jsonb) AS "coreGames",
 COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM label_rows l),'[]'::jsonb) AS definitions
 \`;
 if(rows.length!==1)throw Error('ways_update_source_incomplete');
 return decodeWaysSources(rows[0]);
}
