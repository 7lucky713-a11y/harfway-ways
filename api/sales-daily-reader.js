import {saleR2ReadEnabled,loadSalePublication} from './_sale-publication-reader.js';
import {getSql} from './_sales-snapshot-store.js';
import {readDaily} from '../lib/sale-daily-generator.js';
import {previewDailyView} from '../lib/sale-daily-view.js';
async function readDailyProjection(sql){
 const rows=await sql`
 WITH snapshot AS (
 SELECT body_text::json AS body,metadata FROM core.contents
 WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' LIMIT 1
 )
 SELECT json_typeof(body) AS body_type,body->'version' AS version,json_typeof(body->'states') AS states_type,
 (body->'daily')::text AS daily_json,
 COALESCE((SELECT jsonb_object_agg(k,v) FROM jsonb_each(CASE WHEN jsonb_typeof(metadata)='object' THEN metadata ELSE '{}'::jsonb END) AS e(k,v)
 WHERE k IN ('manualDirtyIds','waysDirtyIds','scrapDirtyIds','saleSourceDirty')),'{}'::jsonb) AS dirty_metadata
 FROM snapshot`;
 const r=rows[0];
 if(rows.length!==1||r.body_type!=="object"||r.version!==1||r.states_type!=="object"||typeof r.daily_json!=="string")throw Error("daily_projection_invalid");
 const metadata=r.dirty_metadata;
 if(!metadata||typeof metadata!=="object"||Array.isArray(metadata))throw Error("daily_metadata_invalid");
 if(["manualDirtyIds","waysDirtyIds","scrapDirtyIds"].some(k=>metadata[k]!==undefined&&(!Array.isArray(metadata[k])||metadata[k].length))||(metadata.saleSourceDirty!==undefined&&metadata.saleSourceDirty!==false))throw Error("daily_reader_pending");
 return {daily:JSON.parse(r.daily_json)};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex,nofollow');
 if(req.method!=='GET')return res.status(405).json({ok:false,error:'method_not_allowed'});
 if(process.env.VERCEL_ENV!=='production')return res.status(200).json(previewDailyView());
 if(process.env.SALE_DAILY_PAGE_ENABLED!=='1')return res.status(503).json({ok:false,error:'daily_reader_disabled'});
 try{if(saleR2ReadEnabled())return res.status(200).json((await loadSalePublication()).daily);
 const snapshot=await readDailyProjection(getSql());
 return res.status(200).json(readDaily(snapshot));}
 catch{return res.status(503).json({ok:false,error:'daily_reader_not_ready'});}
}
