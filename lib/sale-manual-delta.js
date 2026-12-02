// INFRA-001 A03a. Pure, bounded reconciliation of authoritative source changes.
// A caller must obtain complete post-commit rows for the exact game IDs from
// trusted source data, not accept these rows from a browser request.
import { eligibleRows } from './sale-daily-generator.js';
import { dailyView } from './sale-daily-view.js';
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=500;
const appid=v=>/^\d{1,12}$/.test(String(v??''))?String(v):'';
const copy=v=>JSON.parse(JSON.stringify(v));
const MAX=20;
export function planManualDelta(daily,{changes,now=Date.now()}={}){
  if(!daily)throw Error('daily_snapshot_not_ready');
  // Validate freshness and schema; do not refresh the whole snapshot timestamp.
  const view=dailyView(daily,now);
  if(!Array.isArray(changes)||!changes.length||changes.length>MAX)throw Error('delta_size');
  const touched=new Map();
  for(const c of changes){
    if(!validId(c?.id)||c.complete!==true||touched.has(c.id)||!(c.row===null||(c.row&&c.row.id===c.id)))throw Error('delta_source_incomplete');
    const old=view.rows.find(r=>r.id===c.id);
    // A merged scrap row may contain independent publication evidence. A core-only
    // lookup cannot reconstruct it. Require full source reconciliation instead.
    if((old?.sources||[]).some(s=>['scrap','scraps','scrapbook'].includes(s))&&c.allSources!==true)throw Error('delta_merged_source_requires_reconciliation');
    const next=c.row===null?null:eligibleRows([c.row])[0]||null;
    if(next&&!appid(next.appid)&&next.articleUrl)throw Error('delta_article_resolution_required');
    touched.set(c.id,next);
  }
  const oldIds=new Set(view.rows.map(r=>appid(r.appid)).filter(Boolean));
  const rawRows=view.rows.filter(r=>!touched.has(r.id)).concat([...touched.values()].filter(Boolean));
  const nextIds=new Set(rawRows.map(r=>appid(r.appid)).filter(Boolean));
  if(nextIds.size>600||rawRows.length>1500)throw Error('delta_catalog_size');
  // Only newly introduced Steam IDs are eligible for upstream price queries.
  // Metadata edits, repeated events and withdrawals do not refresh providers.
  const fetchIds=[...nextIds].filter(id=>!oldIds.has(id));
  const removeIds=[...oldIds].filter(id=>!nextIds.has(id));
  return {rows:rawRows,fetchIds,removeIds,touchedIds:[...touched.keys()],generatedAt:daily.generatedAt};
}
export function applyManualDelta(daily,plan,{steam=new Map(),fan={ok:false,products:{}},now=Date.now()}={}){
  if(!daily||plan.generatedAt!==daily.generatedAt)throw Error('delta_base_mismatch');
  const prices=copy(daily.prices),products=copy(daily.products);
  for(const id of plan.removeIds){delete prices[id];delete products[id];}
  for(const id of plan.fetchIds){
    // Never accidentally reuse a price for an ID not present in the prior rows.
    delete prices[id];delete products[id];
    const s=steam.get(id),f=fan.products?.[id];
    if(s?.ok===true&&Number.isFinite(s.fetchedAt))prices[id]={...s,checkedAt:new Date(s.fetchedAt).toISOString()};
    if(fan.ok===true&&f?.ok===true)products[id]=f;
  }
  // Keep all old price timestamps and the full daily generation timestamp.
  const v=dailyView({generatedAt:daily.generatedAt,rows:plan.rows,prices,products},now);
  // dailyView strips expired offers for display. Preserve untouched raw saved prices
  // so a metadata-only change cannot mutate unrelated stored provider data.
  return {generatedAt:daily.generatedAt,rows:v.rows,prices,products};
}
export async function executeManualDelta({daily,changes,fetchSteam,fetchFan,now=Date.now()}){
  const plan=planManualDelta(daily,{changes,now});
  let steam=new Map(),fan={ok:false,products:{}};
  if(plan.fetchIds.length){
    const [s,f]=await Promise.allSettled([fetchSteam(plan.fetchIds),fetchFan(plan.fetchIds)]);
    if(s.status==='fulfilled'&&s.value instanceof Map)steam=s.value;
    if(f.status==='fulfilled'&&f.value?.ok===true)fan=f.value;
  }
  const result=applyManualDelta(daily,plan,{steam,fan,now});
  return {daily:result,fetchIds:plan.fetchIds,removeIds:plan.removeIds,touchedIds:plan.touchedIds,
    steamMissing:plan.fetchIds.filter(id=>!result.prices[id]),fanComplete:!plan.fetchIds.length||fan.ok===true};
}
