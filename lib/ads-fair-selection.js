// Read candidates and all session counts in the same SQL statement.
// Keep the original campaign predicates, ordering, limit and 24h window.
export async function loadCandidatesWithCounts(sql,placement,sid){
 const rows=await sql`
 WITH candidates AS (
 SELECT c.* FROM public.ad_campaigns c
 WHERE c.status='active'
 AND ${placement}=ANY(c.placements)
 AND coalesce(c.impressions,0)<coalesce(c.impression_limit,0)
 AND (c.end_date IS NULL OR c.end_date>=current_date)
 ORDER BY c.created_at ASC LIMIT 100
 )
 SELECT to_jsonb(c) AS campaign,
 CASE WHEN ${sid}='' THEN 0 ELSE (
 SELECT count(*)::int FROM public.ad_events e
 WHERE e.campaign_id=c.id AND e.event_type='impression'
 AND e.placement=${placement} AND e.session_key=${sid}
 AND e.occurred_at>=now()-interval '24 hours'
 ) END AS seen
 FROM candidates c ORDER BY c.created_at ASC
 `;
 return rows.filter(row=>row.campaign).map(row=>{
 const seen=Number(row.seen);
 if(row.seen==null||!Number.isSafeInteger(seen)||seen<0)throw Error('ad_frequency_count_invalid');
 return {campaign:row.campaign,seen};
 });
}
export function chooseWithCounts(candidates,avoidCampaignId,sessionCap){
 let frequencyBlocked=false;
 function choose(allowAvoided){
  for(const {campaign,seen} of candidates){
   if(!allowAvoided&&avoidCampaignId&&String(campaign.id).toLowerCase()===avoidCampaignId)continue;
   if(seen>=sessionCap){frequencyBlocked=true;continue;}
   return campaign;
  }
  return null;
 }
 let chosen=choose(false),rotationFallback=false;
 if(!chosen&&avoidCampaignId){chosen=choose(true);rotationFallback=Boolean(chosen);}
 return {chosen,frequencyBlocked:Boolean(!chosen&&candidates.length&&frequencyBlocked),
 rotationFallback,rotationApplied:Boolean(avoidCampaignId&&chosen&&String(chosen.id).toLowerCase()!==avoidCampaignId)};
}
