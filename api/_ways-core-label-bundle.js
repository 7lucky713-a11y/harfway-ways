import {neon} from '@neondatabase/serverless';
export async function readCoreLabelBundle(sql){
 const rows=await sql`
 WITH games AS (
 SELECT c.id,c.title,c.description,c.store_url,c.article_url,c.category,c.tags,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'externalId',r.external_id) ORDER BY r.service,r.external_id)
 FROM core.game_refs r WHERE r.game_id=c.id AND r.service='steam'),'[]'::jsonb) AS refs,c.updated_at
 FROM core.game_catalog c WHERE c.status='active' ORDER BY c.updated_at DESC,c.title ASC LIMIT 500
 ), definitions AS (
 SELECT id,title,excerpt,metadata,updated_at FROM core.contents WHERE content_type='ways_label' AND source='ways-label-editor' AND status='active' ORDER BY updated_at DESC
 )
 SELECT COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.updated_at DESC,g.title ASC) FROM games g),'[]'::jsonb) AS games,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'excerpt',d.excerpt,'metadata',jsonb_build_object('key',d.metadata->>'key')) ORDER BY d.updated_at DESC) FROM definitions d),'[]'::jsonb) AS definitions
 `;
 if(rows.length!==1||!Array.isArray(rows[0].games)||!Array.isArray(rows[0].definitions))throw Error('core_label_bundle_invalid');
 return {games:rows[0].games.map(r=>({id:String(r.id||''),title:String(r.title||''),description:String(r.description||''),storeUrl:String(r.store_url||''),articleUrl:String(r.article_url||''),category:String(r.category||''),tags:Array.isArray(r.tags)?r.tags:[],refs:Array.isArray(r.refs)?r.refs:[]})),definitions:rows[0].definitions};
}
export function localCoreBundleAvailable(env=process.env){
 return env.VERCEL_ENV==='production'&&!env.HARFWAY_CORE_API_URL&&!!(env.WAYS_DATABASE_URL||env.DATABASE_URL||env.NEON_DATABASE_URL||env.POSTGRES_URL);
}
export async function loadCoreLabelBundle(){
 const url=process.env.WAYS_DATABASE_URL||process.env.DATABASE_URL||process.env.NEON_DATABASE_URL||process.env.POSTGRES_URL;
 return readCoreLabelBundle(neon(url));
}
