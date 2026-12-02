// WAYS source-state proof. No network, DB, or editor mutation.
function str(v){return typeof v==='string'?v.trim():'';}
function steam(v){try{const u=new URL(v);return u.protocol==='https:'&&u.hostname==='store.steampowered.com'&&!u.username&&!u.password&&!u.port?u.pathname.match(/^\/app\/(\d{1,12})(?:\/|$)/)?.[1]||'':'';}catch{return '';}}
function publicRow(g){
 const id=str(g?.id),app=steam(str(g?.storeUrl||g?.store_url));
 return g?.status==='published'&&str(g.video||g.video_url)&&app?{id,appid:app,title:str(g.title),category:str(g.category)}:null;
}
export function validateWaysState(state){
 const games=state?.games;
 if(!Array.isArray(games)||games.length>2000)throw Error('ways_state_invalid');
 const ids=new Set();
 for(const g of games){const id=str(g?.id);if(!id||id.length>500||ids.has(id)||!['published','draft'].includes(g.status))throw Error('ways_state_row_invalid');ids.add(id);}
 return games;
}
export function planWaysStateDelta(before,after){
 const prev=new Map(validateWaysState(before).map(g=>[g.id,publicRow(g)]));
 const next=new Map(validateWaysState(after).map(g=>[g.id,publicRow(g)]));
 const changes=[];
 for(const id of new Set([...prev.keys(),...next.keys()])){
   const a=prev.get(id)||null,b=next.get(id)||null;
   if(JSON.stringify(a)!==JSON.stringify(b))changes.push({id,before:a,after:b,kind:!a?'publish':!b?'withdraw':a.appid!==b.appid?'replace':'metadata'});
 }
 return {changes,requiresReconciliation:changes.length>0,overflow:changes.length>20};
}
// Reuse the authenticated editor state already obtained by DB MASTER.
// A draft or missing editor row is never positive publication evidence.
// Reject mismatched core/store mappings rather than publish the wrong product.
export function filterVerifiedWays(games,verifiedWays){
 const live=new Map(validateWaysState({games:verifiedWays}).map(g=>[g.id,publicRow(g)]));
 return games.map(g=>{
   const refs=Array.isArray(g.refs)?g.refs:[];
   const filtered=refs.filter(ref=>{
     if(!['ways','playback'].includes(String(ref?.service||'').toLowerCase()))return true;
     const w=live.get(String(ref.externalId||''));
     if(!w)return false;
     if(steam(g.storeUrl)!==w.appid)throw Error('ways_core_appid_mismatch');
     return true;
   });
   const source=String(g.sourceOfTruth||'').toLowerCase();
   const hasWays=filtered.some(r=>['ways','playback'].includes(String(r?.service||'').toLowerCase()));
   return {...g,refs:filtered,sourceOfTruth:!hasWays&&['ways','playback','ways-editor'].includes(source)?'':g.sourceOfTruth};
 });
}
