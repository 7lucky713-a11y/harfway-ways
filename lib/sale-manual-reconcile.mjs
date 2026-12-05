import {resolveDailyCatalog,eligibleRows} from './sale-daily-generator.js';
import {dailyView} from './sale-daily-view.js';
import {planDelta} from './sale-manual-full-catalog-delta.mjs';

export async function reconcileManualCatalog(previous,catalog,revision,{lookup,fetchSteam,fetchFan,clock=Date.now,deadline=Infinity,unchangedArticleUrls=new Set(),allowedChangedIds=null,strictLegacyScope=false}){
 const now=clock();
 if(now>=deadline)throw Error('manual_delta_deadline');
 // Reuse resolved article IDs for unchanged public article URLs. A changed URL
 // is the only reason to ask the resolver again on this manual event.
 const known=new Map(),conflict=new Set();
 for(const r of previous.daily?.rows||[]){if(!r.articleUrl)continue;if(known.has(r.articleUrl)&&known.get(r.articleUrl)!==(r.appid||''))conflict.add(r.articleUrl);else known.set(r.articleUrl,r.appid||'');}
 const resolved=await resolveDailyCatalog(catalog,(url,deadline)=>unchangedArticleUrls.has(url)&&known.has(url)&&!conflict.has(url)?Promise.resolve({ok:true,appid:known.get(url)}):lookup(url,deadline),{deadline:Math.min(now+20000,deadline)});
 const project=rows=>dailyView({generatedAt:previous.daily.generatedAt,rows:eligibleRows(rows),prices:{},products:{}},now).rows;
 const plan=planDelta(previous,{...resolved,resolutionComplete:true},revision,project,now);
 if(allowedChangedIds&&plan.changed.some(id=>!allowedChangedIds.has(id)))throw Error('manual_unrelated_catalog_change');
 // Legacy strip has a distinct scope: raw catalog Steam IDs, not resolved article-only IDs.
 const legacyRows=new Map();
 for(const r of catalog.rows){const id=String(r.appid||'');if(/^\d{1,12}$/.test(id)&&!legacyRows.has(id))legacyRows.set(id,r);}
 if(!legacyRows.size||legacyRows.size>600||!previous.states||typeof previous.states!=='object'||Array.isArray(previous.states))throw Error('legacy_scope_invalid');
 const newLegacy=[...legacyRows.keys()].filter(id=>!Object.hasOwn(previous.states,id));
 if(strictLegacyScope&&(newLegacy.length||Object.keys(previous.states).some(id=>!legacyRows.has(id))))throw Error('manual_unrelated_legacy_change');
 const fetchIds=[...new Set([...plan.fetchIds,...newLegacy])].sort();
 if(fetchIds.length>20)throw Error('delta_overflow');
 const prices={...previous.daily.prices},products={...previous.daily.products},states={};
 for(const id of plan.removeIds){delete prices[id];delete products[id];}
 for(const [id,row] of legacyRows){if(Object.hasOwn(previous.states,id))states[id]=previous.states[id];}
 const dailyIds=new Set(plan.rows.map(r=>r.appid).filter(Boolean));
 let steam=new Map(),fan={ok:true,products:{}};
 const fanIds=plan.fetchIds;
 if(fetchIds.length){
  if(clock()+25000>deadline)throw Error('manual_delta_provider_budget');
  const settled=await Promise.allSettled([Promise.resolve().then(()=>fetchSteam(fetchIds)),fanIds.length?Promise.resolve().then(()=>fetchFan(fanIds)):Promise.resolve(fan)]);
  if(settled.some(x=>x.status!=='fulfilled'))throw Error('provider_incomplete');
  steam=settled[0].value;fan=settled[1].value;
  if(!(steam instanceof Map)||fan?.ok!==true||!fan.products||typeof fan.products!=='object'||Array.isArray(fan.products))throw Error('provider_incomplete');
 }
 const finished=clock();
 if(finished>deadline)throw Error('manual_delta_deadline');
 for(const id of fetchIds){
  const p=steam.get(id);
  if(p?.ok!==true||String(p.appid)!==id||!Number.isFinite(p.fetchedAt)||p.fetchedAt>finished||p.fetchedAt<finished-26*3600000)throw Error('steam_incomplete');
  const checkedAt=new Date(p.fetchedAt).toISOString();
  if(plan.fetchIds.includes(id)){
   prices[id]={...p,checkedAt};
   const f=fan.products[id];
   if(f!==undefined&&(!f||String(f.appid)!==id||!Number.isFinite(Date.parse(f.checkedAt))||Date.parse(f.checkedAt)>finished))throw Error('fanatical_record_invalid');
   delete products[id];if(f)products[id]=f;
  }
  if(newLegacy.includes(id)){const row=legacyRows.get(id);states[id]={appid:id,title:p.steamName||row.title||'Steam '+id,image:p.headerImage||row.thumbnail||'',initial:p.initialFormatted||'',final:p.finalFormatted||'',discount:Number(p.discountPercent||0),store:row.steamUrl||row.storeUrl||'https://store.steampowered.com/app/'+id+'/',onSale:Boolean(p.onSale),checkedAt};}
 }
 // Retain only daily catalog IDs; dailyView validates prices and strips expired offers.
 for(const id of Object.keys(prices))if(!dailyIds.has(id))delete prices[id];
 for(const id of Object.keys(products))if(!dailyIds.has(id))delete products[id];
 const view=dailyView({generatedAt:previous.daily.generatedAt,rows:plan.rows,prices,products},finished);
 // Keep already checked expired records in the DB, but readers never display them.
 for(const id of dailyIds)if(!Object.hasOwn(view.prices,id)){
   const p=previous.daily.prices[id],checked=Date.parse(p?.checkedAt),ends=Date.parse(p?.saleEndsAt);
   if(!p||plan.fetchIds.includes(id)||p.ok!==true||p.appid!==id||!Number.isFinite(checked)||checked>finished||!(finished-checked>26*3600000||p.onSale===true&&Number.isFinite(ends)&&ends<=finished))throw Error('manual_price_coverage');
   view.prices[id]=p;
 }
 return {status:'candidate_only',revision,plan,steamRequested:fetchIds,fanRequested:fanIds,daily:{generatedAt:view.updatedAt,rows:view.rows,prices:view.prices,products:view.products},states};
}
