// WAYS links are associations, not ownership of an entire game.
// Never delete a core game or change its Steam identity from an editor-only edit.
const clean=v=>String(v??'').trim().slice(0,4000);
const appid=v=>{try{const u=new URL(v);return u.protocol==='https:'&&u.hostname==='store.steampowered.com'?u.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]||'':''}catch{return ''}};
export function planExistingWaysLinks(editorGames,coreGames){
 if(!Array.isArray(editorGames)||editorGames.length>2000||!Array.isArray(coreGames)||coreGames.length>=2000)throw Error('ways_existing_incomplete');
 const editor=new Map(),links=new Set(),actions=[],review=[];
 for(const g of editorGames){if(!g||typeof g.id!=='string'||!g.id||editor.has(g.id)||!['published','draft'].includes(g.status))throw Error('ways_existing_editor_invalid');editor.set(g.id,g)}
 for(const g of coreGames){
  if(!g?.id||!Array.isArray(g.refs))throw Error('ways_existing_core_invalid');
  for(const r of g.refs.filter(r=>r.service==='ways')){
   const id=r.externalId,m=r.metadata;
   if(typeof id!=='string'||!id||links.has(id)||!m||typeof m!=='object'||Array.isArray(m))throw Error('ways_existing_ref_invalid');links.add(id);
   const e=editor.get(id),live=e?.status==='published'&&!!clean(e.video||e.video_url);
   const auto=m.source==='ways-auto-sync';
   if(!live){
    if(auto)actions.push({kind:'unlink',id,gameId:g.id,old:m});
    else review.push({kind:'manual_withdrawal',id,gameId:g.id});
    continue;
   }
   const store=clean(e.storeUrl||e.store_url),oldStore=clean(m.store_url),newApp=appid(store),oldApp=appid(oldStore);
   if(!auto){if(oldStore&&store!==oldStore)review.push({kind:'manual_store_change',id,gameId:g.id});continue}
   if(!newApp||newApp!==oldApp){review.push({kind:'auto_store_identity_change',id,gameId:g.id});continue}
   const next={...m,title:clean(e.title).slice(0,1000),video_url:clean(e.video||e.video_url),store_url:store};
   if(next.title!==m.title||next.video_url!==m.video_url||next.store_url!==m.store_url)actions.push({kind:'metadata',id,gameId:g.id,old:m,next});
  }
 }
 if(actions.length>20||review.length>20)throw Error('ways_existing_change_limit');
 return {actions,review};
}
export async function applyExistingWaysLinks(sql,plan){
 if(!Array.isArray(plan?.actions)||plan.review?.length||plan.actions.length>20)throw Error('ways_existing_review_required');
 let changed=0;
 for(const a of plan.actions){
  let rows;
  if(a.kind==='unlink')rows=await sql`DELETE FROM core.game_refs WHERE service='ways' AND external_id=${a.id} AND game_id=${a.gameId} AND metadata=${JSON.stringify(a.old)}::jsonb AND metadata->>'source'='ways-auto-sync' RETURNING external_id`;
  else if(a.kind==='metadata')rows=await sql`UPDATE core.game_refs SET metadata=${JSON.stringify(a.next)}::jsonb,updated_at=now() WHERE service='ways' AND external_id=${a.id} AND game_id=${a.gameId} AND metadata=${JSON.stringify(a.old)}::jsonb AND metadata->>'source'='ways-auto-sync' RETURNING external_id`;
  else throw Error('ways_existing_action_invalid');
  if(rows.length!==1)throw Error('ways_existing_conflict');changed++;
 }
 return {changed};
}
