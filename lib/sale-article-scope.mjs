import {resolveDailyCatalog} from './sale-daily-generator.js';
import {dailyView} from './sale-daily-view.js';
import {planDelta} from './sale-manual-full-catalog-delta.mjs';
// Article mutations change only the rows linked before/after the transaction.
// Other source rows and the separate legacy raw Steam scope remain unchanged.
export async function reconcileArticleScope(previous,catalog,revision,{allowedChangedIds,lookup,fetchSteam,fetchFan,deadline=Infinity,clock=Date.now}){
 const now=clock();
 if(!(allowedChangedIds instanceof Set)||allowedChangedIds.size>100||!catalog?.ok||catalog.summary?.catalogComplete!==true||catalog.summary?.scrapsBackendOk!==true||!Array.isArray(catalog.rows)||catalog.rows.length>1500)throw Error('article_scope_invalid');
 const raw=catalog.rows.filter(r=>allowedChangedIds.has(r.id));
 if(new Set(raw.map(r=>r.id)).size!==raw.length)throw Error('article_scope_duplicate');
 const affected=await resolveDailyCatalog({...catalog,rows:raw},lookup,{deadline:Math.min(now+20000,deadline)});
 const rows=[...previous.daily.rows.filter(r=>!allowedChangedIds.has(r.id)),...dailyView({generatedAt:previous.daily.generatedAt,rows:affected.rows,prices:{},products:{}},clock()).rows];
 const plan=planDelta(previous,{...catalog,rows,resolutionComplete:true},revision,r=>r,now);
 if(plan.changed.some(id=>!allowedChangedIds.has(id)))throw Error('article_scope_escape');
 const prices={...previous.daily.prices},products={...previous.daily.products};
 for(const id of plan.removeIds){delete prices[id];delete products[id];}
 if(plan.fetchIds.length){
   if(clock()+25000>deadline)throw Error('manual_delta_provider_budget');
   const [s,f]=await Promise.allSettled([fetchSteam(plan.fetchIds),fetchFan(plan.fetchIds)]);
   if(s.status!=='fulfilled'||f.status!=='fulfilled'||!(s.value instanceof Map)||f.value?.ok!==true||!f.value.products||typeof f.value.products!=='object')throw Error('provider_incomplete');
   for(const id of plan.fetchIds){const p=s.value.get(id),q=f.value.products[id];
     if(p?.ok!==true||String(p.appid)!==id||!Number.isFinite(p.fetchedAt)||p.fetchedAt>clock()||clock()-p.fetchedAt>26*3600000)throw Error('steam_incomplete');
     prices[id]={...p,checkedAt:new Date(p.fetchedAt).toISOString()};
     if(q){if(String(q.appid)!==id||!Number.isFinite(Date.parse(q.checkedAt))||Date.parse(q.checkedAt)>clock())throw Error('fanatical_record_invalid');products[id]=q;}
   }
 }
 const finished=clock();if(finished>deadline)throw Error('manual_delta_deadline');
 const v=dailyView({generatedAt:previous.daily.generatedAt,rows:plan.rows,prices,products},finished);
 for(const id of new Set(plan.rows.map(r=>r.appid).filter(Boolean)))if(!Object.hasOwn(v.prices,id)){
   const p=previous.daily.prices[id],t=Date.parse(p?.checkedAt),e=Date.parse(p?.saleEndsAt);
   if(!p||plan.fetchIds.includes(id)||p.ok!==true||p.appid!==id||!Number.isFinite(t)||t>finished||!(finished-t>26*3600000||p.onSale===true&&Number.isFinite(e)&&e<=finished))throw Error('manual_price_coverage');
   v.prices[id]=p;
 }
 return {status:'candidate_only',revision,plan,steamRequested:plan.fetchIds,fanRequested:plan.fetchIds,daily:{generatedAt:v.updatedAt,rows:v.rows,prices:v.prices,products:v.products},states:previous.states};
}
