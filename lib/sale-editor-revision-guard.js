// Expected editor revision at the final snapshot CAS, including the claim
// made after readSnapshot. Never clear pending editor IDs without this claim.
export function editorRevisionGuard(metadata,clearWays,eventRevision=null){
 const state=metadata?.waysStateRevision??'',claim=metadata?.waysEventClaimRevision??'';
 if(typeof state!=='string'||typeof claim!=='string')throw Error('ways_revision_invalid');
 if(clearWays){
   if(typeof eventRevision!=='string'||!eventRevision||state!==eventRevision||claim===eventRevision)throw Error('ways_event_clear_precondition');
   return {state,claim:eventRevision};
 }
 if(eventRevision!==null)throw Error('ways_event_clear_precondition');
 return {state,claim};
}
