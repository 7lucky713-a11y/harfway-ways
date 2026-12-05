export function planDelta(previous, catalog, revision, project, now) {
 const validRev = v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
 const id = v=>typeof v==="string"&&v.length>0&&v.length<=500;
 const app = v=>typeof v==="string"&&/^\d{1,12}$/.test(v);
 if(!validRev(revision)||previous?.metadata?.saleSourceRevision!==revision||previous.metadata.saleSourceDirty!==true)throw Error("revision_not_pending");
 const daily=previous.daily;
 if(!daily||!Number.isFinite(Date.parse(daily.generatedAt))||Date.parse(daily.generatedAt)>now||now-Date.parse(daily.generatedAt)>26*3600000)throw Error("daily_stale");
 if(!catalog?.ok||catalog.summary?.catalogComplete!==true||catalog.summary?.scrapsBackendOk!==true||catalog.resolutionComplete!==true||!Array.isArray(catalog.rows)||catalog.rows.length>1500)throw Error("catalog_incomplete");
 if(typeof project!=="function")throw Error("project_required");
 const rows=project(catalog.rows);
 if(!Array.isArray(rows)||!Array.isArray(daily.rows)||rows.length>1500||!daily.prices||!daily.products)throw Error("rows_invalid");
 function index(list){const out=new Map();for(const r of list){if(!id(r?.id)||out.has(r.id)||!(r.appid===""||app(r.appid)))throw Error("row_identity_invalid");out.set(r.id,r);}return out;}
 const old=index(daily.rows), next=index(rows);
 const canonical=r=>JSON.stringify(Object.keys(r).sort().map(k=>[k,r[k]]));
 const changed=[...new Set([...old.keys(),...next.keys()])].filter(k=>!old.has(k)||!next.has(k)||canonical(old.get(k))!==canonical(next.get(k)));
 const oldApps=new Set(daily.rows.map(r=>r.appid).filter(Boolean)), newApps=new Set(rows.map(r=>r.appid).filter(Boolean));
 if(!newApps.size||newApps.size>600)throw Error("catalog_size");
 const fetchIds=[...newApps].filter(x=>!oldApps.has(x)).sort(),removeIds=[...oldApps].filter(x=>!newApps.has(x)).sort();
 if(changed.length>20||fetchIds.length>20)throw Error("delta_overflow");
 return {revision, generatedAt:daily.generatedAt, rows:JSON.parse(JSON.stringify(rows)), changed, fetchIds, removeIds};
}

export async function runDelta(previous,catalog,revision,{project,fetchSteam,fetchFan,now=Date.now()}){
 const plan=planDelta(previous,catalog,revision,project,now);
 const prices=JSON.parse(JSON.stringify(previous.daily.prices)),products=JSON.parse(JSON.stringify(previous.daily.products));
 for(const id of plan.removeIds){delete prices[id];delete products[id];}
 if(plan.fetchIds.length){
  const [s,f]=await Promise.allSettled([Promise.resolve().then(()=>fetchSteam(plan.fetchIds)),Promise.resolve().then(()=>fetchFan(plan.fetchIds))]);
  if(s.status!=="fulfilled"||!(s.value instanceof Map)||f.status!=="fulfilled"||f.value?.ok!==true||!f.value.products||typeof f.value.products!=="object")throw Error("provider_incomplete");
  for(const id of plan.fetchIds){
   const p=s.value.get(id),q=f.value.products[id];
   if(p?.ok!==true||String(p.appid)!==id||!Number.isFinite(p.fetchedAt)||p.fetchedAt<now-26*3600000||p.fetchedAt>now+300000)throw Error("steam_incomplete");
   prices[id]={...p,checkedAt:new Date(p.fetchedAt).toISOString()};
   delete products[id];if(q?.ok===true)products[id]=q;
  }
 }
 // No dirty clearing, persistence or R2 publication here; caller must CAS exact base.
 return {plan,daily:{generatedAt:plan.generatedAt,rows:plan.rows,prices,products},status:"candidate_only"};
}
