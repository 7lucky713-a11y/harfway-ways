// All I/O injected. No request data or network in the reconciliation rules.
const norm=v=>String(v||'').trim().toLocaleLowerCase('ja-JP').replace(/[\s\u3000]+/g,' ');
const scrap=r=>(r?.sources||[]).some(s=>['scrap','scraps','scrapbook'].includes(s));
export function collectScopedChanges(daily,ids,rows){
 if(!Array.isArray(rows)||!Array.isArray(ids)||!ids.length||ids.length>20||new Set(ids).size!==ids.length||rows.some(r=>!ids.includes(r?.id))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('manual_scope_invalid');
 const prior=daily.rows||[],byId=new Map(rows.map(r=>[r.id,r]));
 return ids.map(id=>{
   const row=byId.get(id)||null,old=prior.find(r=>r.id===id);
   // A changed core title/appid may collide with an independent scrap row;
   // defer such cases instead of removing or duplicating external evidence.
   if(scrap(old)||scrap(row)||row&&prior.some(r=>r.id!==id&&scrap(r)&&((row.appid&&r.appid===row.appid)||(norm(row.title)&&norm(row.title)===norm(r.title)))))throw Error('manual_scrap_reconciliation_required');
   return {id,row,complete:true};
 });
}
export async function reconcileDirtyDelta({revision,read,load,execute,save,saveUnchanged=null}){
 const existing=await read(),m=existing?.metadata||{};
 if(!existing?.daily)return {status:'pending_daily_rebuild',reason:'daily_snapshot_not_ready'};
 if(m.waysDirtyIds!==undefined&&(!Array.isArray(m.waysDirtyIds)||m.waysDirtyIds.length))return {status:'pending_daily_rebuild',reason:'ways_event_pending'};
 if(m.manualRevision!==revision)return {status:'pending_daily_rebuild',reason:'superseded'};
 const ids=m.manualDirtyIds;
 if(Array.isArray(ids)&&ids.length===0){if(saveUnchanged)await saveUnchanged(existing,existing.daily,revision);return {status:'unchanged',priceRequests:0};}
 if(!Array.isArray(ids)||ids.length>20||ids.some(id=>typeof id!=='string'||!id||id.length>500))return {status:'pending_daily_rebuild',reason:'manual_dirty_scope_limit'};
 const rows=await load(ids);
 const changes=collectScopedChanges(existing.daily,ids,rows);
 const result=await execute({daily:existing.daily,changes});
 await save(existing,result.daily,revision);
 return {status:'updated',changed:result.touchedIds.length,priceRequests:result.fetchIds.length,steamMissing:result.steamMissing.length,fanComplete:result.fanComplete};
}
