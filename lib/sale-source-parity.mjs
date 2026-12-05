import {eligibleRows,resolveDailyCatalog} from './sale-daily-generator.js';
import {dailyView} from './sale-daily-view.js';
const canon=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const appid=v=>/^\d{1,12}$/.test(String(v??''))?String(v):'';
function index(rows){
 const m=new Map();
 for(const r of rows){if(typeof r.id!=='string'||!r.id||m.has(r.id))throw Error('source_parity_duplicate_id');m.set(r.id,canon(r))}
 return m;
}
// Read-only: no Steam/Fanatical price calls, no writes, no publication activation.
// The caller must separately guarantee a freeze of all relevant source writers.
export async function verifySaleSourceParity(snapshot,catalog,{lookup,clock=Date.now}){
 const now=clock();
 if(!snapshot?.daily||!snapshot.states||typeof snapshot.states!=='object'||Array.isArray(snapshot.states))throw Error('source_parity_snapshot_invalid');
 if(!catalog?.ok||catalog.summary?.catalogComplete!==true||catalog.summary?.scrapsBackendOk!==true)throw Error('source_parity_catalog_incomplete');
 const resolved=await resolveDailyCatalog(catalog,lookup,{limit:40,concurrency:4,deadline:now+20000});
 const expected=dailyView({generatedAt:snapshot.daily.generatedAt,rows:eligibleRows(resolved.rows),prices:{},products:{}},now).rows;
 const actual=dailyView(snapshot.daily,now).rows;
 const e=index(expected),p=index(actual);
 const added=[...e.keys()].filter(id=>!p.has(id)),removed=[...p.keys()].filter(id=>!e.has(id)),changed=[...e.keys()].filter(id=>p.has(id)&&p.get(id)!==e.get(id));
 const ids=new Set(catalog.rows.map(r=>appid(r.appid)).filter(Boolean)),legacy=new Set(Object.keys(snapshot.states));
 const legacyAdded=[...ids].filter(id=>!legacy.has(id)),legacyRemoved=[...legacy].filter(id=>!ids.has(id));
 const result={expectedRows:e.size,savedRows:p.size,added:added.length,removed:removed.length,changed:changed.length,legacyAdded:legacyAdded.length,legacyRemoved:legacyRemoved.length};
 if(added.length||removed.length||changed.length||legacyAdded.length||legacyRemoved.length){const err=Error('source_parity_mismatch');err.summary=result;throw err}
 return {ok:true,...result};
}
