import assert from 'node:assert/strict';
import {neon} from '@neondatabase/serverless';
import {createStripSeedStorage} from '../api/_ways-publication-storage.js';
import {makeStripPublication,readStripPublication} from '../lib/sale-strip-publication.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a101-strip-seed-20261205'){console.log('A101 strip seed SKIPPED outside scoped preview');process.exit(0)}
const storage=createStripSeedStorage();
try{
 const old=await storage.readVersionOrMissing();
 if(old){const v=readStripPublication(old.raw);console.log('A101 strip seed EXISTING '+JSON.stringify({generatedAt:v.generatedAt,count:v.states.length,bytes:Buffer.byteLength(old.raw)}))}
 else{
 const sql=neon(process.env.DATABASE_URL),rows=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,body_text::json->>'generatedAt' AS generated_at,(SELECT json_agg(value ORDER BY ord) FROM json_each(body_text::json->'states') WITH ORDINALITY AS s(key,value,ord) WHERE value->'onSale' IS NOT NULL AND (value->'onSale')::jsonb='true'::jsonb) AS states,metadata FROM core.contents WHERE id='runtime-sale-watch-live-v1' AND source='sale-watch' AND content_type='sale_snapshot' AND status='active' LIMIT 2`;
 if(rows.length!==1||rows[0].project_id!=='wispy-recipe-34518010'||rows[0].branch_id!=='br-noisy-boat-awncea92')throw Error('strip_seed_db_identity');
 const {generated_at,states,metadata}=rows[0];
 if(generated_at!=='2026-12-04T21:12:18.366Z'||metadata?.dailyAttemptDay!=='2026-12-05'||metadata.saleSourceDirty===true||['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>metadata[k]!==undefined&&(!Array.isArray(metadata[k])||metadata[k].length)))throw Error('strip_seed_revision_pending');
 const p=makeStripPublication({generatedAt:generated_at,states},metadata),raw=JSON.stringify(p),v=readStripPublication(raw);assert.equal(v.states.length,103);
 assert.deepEqual(v.states,states);
 const tag=await storage.putConditional(raw,null),hit=await storage.readVersion();assert.equal(hit.etag,tag);assert.equal(hit.raw,raw);
 console.log('A101 strip seed PASS '+JSON.stringify({generatedAt:v.generatedAt,count:v.states.length,bytes:Buffer.byteLength(raw),exact:true,sourceParity:true}));
 }
}finally{storage.close()}
