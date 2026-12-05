import assert from 'node:assert/strict';
import {neon} from '@neondatabase/serverless';
import {createDailyViewSeedStorage} from '../api/_ways-publication-storage.js';
import {makeDailyPublication,readDailyPublication} from '../lib/sale-daily-publication.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a98-daily-seed-20261205'){console.log('A98 daily seed SKIPPED outside scoped preview');process.exit(0)}
const storage=createDailyViewSeedStorage();
try{
 const old=await storage.readVersionOrMissing();
 if(old){const v=readDailyPublication(old.raw);console.log('A98 daily seed EXISTING '+JSON.stringify({generatedAt:v.updatedAt,rows:v.rows.length,prices:Object.keys(v.prices).length,products:Object.keys(v.products).length,bytes:Buffer.byteLength(old.raw)}))}
 else{
 const sql=neon(process.env.DATABASE_URL),rows=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,body_text::jsonb->'daily' AS daily,metadata FROM core.contents WHERE id='runtime-sale-watch-live-v1' AND source='sale-watch' AND content_type='sale_snapshot' AND status='active' LIMIT 2`;
 if(rows.length!==1||rows[0].project_id!=='wispy-recipe-34518010'||rows[0].branch_id!=='br-noisy-boat-awncea92')throw Error('daily_seed_db_identity');
 const {daily,metadata}=rows[0];
 if(daily?.generatedAt!=='2026-12-04T21:12:18.368Z'||metadata?.dailyAttemptDay!=='2026-12-05'||metadata.saleSourceDirty===true||['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>metadata[k]!==undefined&&(!Array.isArray(metadata[k])||metadata[k].length)))throw Error('daily_seed_revision_pending');
 const p=makeDailyPublication(daily,metadata),raw=JSON.stringify(p),v=readDailyPublication(raw);assert.equal(v.rows.length,512);assert.equal(Object.keys(v.prices).length,481);
 const tag=await storage.putConditional(raw,null),hit=await storage.readVersion();assert.equal(hit.etag,tag);assert.equal(hit.raw,raw);
 console.log('A98 daily seed PASS '+JSON.stringify({generatedAt:v.updatedAt,rows:v.rows.length,prices:Object.keys(v.prices).length,products:Object.keys(v.products).length,bytes:Buffer.byteLength(raw),exact:true}));
 }
}finally{storage.close()}
