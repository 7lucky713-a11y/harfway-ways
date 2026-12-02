import { normalizeUnlinkedWays,planDailyWaysActions,validateWaysState } from './sale-ways-delta.js';
const idOk=id=>typeof id==='string'&&id.length>0&&id.length<=500;
export function editorEventScope(snapshot,revision){
 const m=snapshot?.metadata||{};
 if(!snapshot?.daily)return {status:'pending_daily_rebuild',reason:'daily_snapshot_not_ready'};
 if(m.waysStateRevision!==revision)return {status:'ignored',reason:'superseded'};
 if(m.waysEventClaimRevision===revision)return {status:'ignored',reason:'already_claimed'};
 const ids=m.waysDirtyIds,manual=m.manualDirtyIds??[];
 if(!Array.isArray(ids)||!Array.isArray(manual)||ids.length>20||manual.length>20||[...ids,...manual].some(id=>!idOk(id)))return {status:'pending_daily_rebuild',reason:'event_scope_limit'};
 if(!ids.length)return {status:'ignored',reason:'no_pending_changes'};
 return {status:'ready',ids:[...new Set(ids)],manual:[...new Set(manual)],unlinked:normalizeUnlinkedWays(m.waysUnlinkedIds)};
}
export function planEditorEvent({scope,games,core}){
 validateWaysState({games});
 const changed=new Set(scope.ids),ways=games.filter(g=>changed.has(g.id)&&g.status==='published'&&g.videoUrl&&g.steamAppId);
 const plan=planDailyWaysActions(ways,core,scope.unlinked);
 if(plan.summary.conflict)throw Error('ways_editor_core_conflict');
 const pending=plan.items.filter(x=>['link-existing','create-and-link'].includes(x.action));
 const old=core.filter(g=>(g.refs||[]).some(r=>r.service==='ways'&&changed.has(r.externalId))).map(g=>g.id);
 const affected=[...new Set([...scope.manual,...old,...plan.items.map(x=>x.coreGameId).filter(Boolean)])];
 if(affected.length>20)throw Error('event_core_scope_limit');
 return {ways,pending,affected};
}
