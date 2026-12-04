// Daily core sync: unchanged legacy behavior when publication is disabled.
export async function runWaysSyncOwner({enabled,initialWays,fetchWays,loadCore,planActions,apply,update}){
 const plan=planActions(initialWays,await loadCore());
 if(!enabled)return {plan,applied:await apply(initialWays,plan)};
 // A dry plan cannot mutate anything. Avoid a publication cycle on idle days.
 if(!plan.items.some(i=>i.action==='link-existing'||i.action==='create-and-link')){
   return {plan,applied:{results:plan.items,errors:[]}};
 }
 // Recompute inside the same ownership interval as the mutation.
 // The hard release gate in updatePublishedWays remains authoritative.
 const result=await update(async owner=>{
   const ways=await fetchWays();
   const freshPlan=planActions(ways,await loadCore());
   const applied=await apply(ways,freshPlan,owner);
   if(applied.errors.length)throw Error('ways_sync_partial_mutation');
   return {plan:freshPlan,applied};
 });
 if(result.publication?.status!=='published')throw Error('ways_sync_publication_unconfirmed');
 return result.mutation;
}
