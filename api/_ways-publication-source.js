// The update path reads one consistent source snapshot, never on a public R2 read.
import {neon} from '@neondatabase/serverless';
import {normalizeDefinitions} from './ways-labels.js';
const PROJECT='wispy-recipe-34518010',BRANCH='br-noisy-boat-awncea92',MAX_EDITOR=2000;
export function decodeWaysPublicationSources(row){
 if(row?.project_id!==PROJECT||row?.branch_id!==BRANCH||Number(row.editor_count)!==1||row.editor_version!==2||!Array.isArray(row.editor_games)||!Array.isArray(row.core_games)||!Array.isArray(row.definitions)||row.editor_games.length>MAX_EDITOR||row.core_games.length>=500||row.definitions.length>MAX_EDITOR)throw Error('ways_publication_source_incomplete');
 return {editorOwner:row.editor_owner??null,editorGames:row.editor_games,coreGames:row.core_games.map(r=>({id:String(r.id||''),title:String(r.title||''),description:String(r.description||''),storeUrl:String(r.store_url||''),articleUrl:String(r.article_url||''),category:String(r.category||''),tags:Array.isArray(r.tags)?r.tags:[],refs:Array.isArray(r.refs)?r.refs:[]})),definitions:normalizeDefinitions(row.definitions),complete:{editor:true,core:true,labels:true}};
}
function productionSql(){
 if(process.env.VERCEL_ENV!=='production'||process.env.HARFWAY_CORE_API_URL||process.env.WAYS_EDITOR_URL)throw Error('ways_publication_source_disabled');
 const url=process.env.WAYS_DATABASE_URL||process.env.DATABASE_URL||process.env.NEON_DATABASE_URL||process.env.POSTGRES_URL;
 if(!url)throw Error('ways_publication_source_unconfigured');return neon(url);
}
export async function readWaysPublicationSources(sql=productionSql()){
 const rows=await sql`
 WITH editor AS (SELECT theme_json FROM public.showcases WHERE id='_manager_preview_state' LIMIT 2),
 games AS (
 SELECT c.id,c.title,c.description,c.store_url,c.article_url,c.category,c.tags,c.updated_at,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'externalId',r.external_id) ORDER BY r.service,r.external_id)
 FROM core.game_refs r WHERE r.game_id=c.id AND r.service='steam'),'[]'::jsonb) AS refs
 FROM core.game_catalog c WHERE c.status='active' ORDER BY c.updated_at DESC,c.title ASC LIMIT 500
 ), definitions AS (
 SELECT id,title,excerpt,metadata,updated_at FROM core.contents WHERE content_type='ways_label' AND source='ways-label-editor' AND status='active' ORDER BY updated_at DESC LIMIT 2001
 )
 SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,
 (SELECT count(*)::int FROM editor) AS editor_count,
 (SELECT theme_json#>'{_meta,version}' FROM editor LIMIT 1) AS editor_version,
 (SELECT theme_json->'games' FROM editor LIMIT 1) AS editor_games,
 (SELECT theme_json#>'{_meta,waysPublicationOwner}' FROM editor LIMIT 1) AS editor_owner,
 COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.updated_at DESC,g.title ASC) FROM games g),'[]'::jsonb) AS core_games,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'excerpt',d.excerpt,'metadata',jsonb_build_object('key',d.metadata->>'key')) ORDER BY d.updated_at DESC) FROM definitions d),'[]'::jsonb) AS definitions
 `;
 if(rows.length!==1)throw Error('ways_publication_source_incomplete');
 return decodeWaysPublicationSources(rows[0]);
}
