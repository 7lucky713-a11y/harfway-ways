import assert from 'node:assert/strict';
import {neon} from '@neondatabase/serverless';
import {createPriceSeedStorage} from '../api/_ways-publication-storage.js';
import {makePriceCache,parsePriceCache,priceBadgeView} from '../lib/sale-price-cache.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a96-price-seed-20261205'){console.log('A96 price seed SKIPPED outside scoped preview');process.exit(0)}
const storage=createPriceSeedStorage();
try{
 const existing=await storage.readVersionOrMissing();
 if(existing){
   const p=parsePriceCache(existing.raw),v=priceBadgeView(existing.raw);
   console.log('A96 price seed EXISTING '+JSON.stringify({generatedAt:p.generatedAt,prices:p.ids.length,products:Object.keys(p.products).length,badgeSteam:Object.keys(v.prices).length,badgeFan:Object.keys(v.products).length,bytes:Buffer.byteLength(existing.raw)}));
 }else{
   const db=process.env.DATABASE_URL;if(!db)throw Error('price_seed_db_missing');
   const sql=neon(db),rows=await sql`
     SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,
       body_text::jsonb->'daily' AS daily,metadata
     FROM core.contents WHERE id='runtime-sale-watch-live-v1' AND source='sale-watch' AND content_type='sale_snapshot' AND status='active' LIMIT 2
   `;
   if(rows.length!==1||rows[0].project_id!=='wispy-recipe-34518010'||rows[0].branch_id!=='br-noisy-boat-awncea92')throw Error('price_seed_db_identity_unverified');
   const {daily,metadata}=rows[0];
   if(daily?.generatedAt!=='2026-12-04T21:12:18.368Z'||metadata?.dailyAttemptDay!=='2026-12-05')throw Error('price_seed_revision_changed');
   if(metadata.saleSourceDirty===true||['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>metadata[k]!==undefined&&(!Array.isArray(metadata[k])||metadata[k].length)))throw Error('price_seed_pending');
   // Use the existing completed daily price data, never upstream APIs.
   const p=makePriceCache(daily,metadata),raw=JSON.stringify(p);parsePriceCache(raw);assert.equal(p.ids.length,481);
   const tag=await storage.putConditional(raw,null),hit=await storage.readVersion();
   assert.equal(hit.raw,raw);assert.equal(hit.etag,tag);
   const v=priceBadgeView(hit.raw);
   console.log('A96 price seed PASS '+JSON.stringify({generatedAt:p.generatedAt,prices:p.ids.length,products:Object.keys(p.products).length,badgeSteam:Object.keys(v.prices).length,badgeFan:Object.keys(v.products).length,bytes:Buffer.byteLength(raw),exact:true}));
 }
}finally{storage.close()}
