// No network or database dependencies; injected effects are executed in order.
export function jstDay(now=Date.now()) { return new Date(now+9*3600000).toISOString().slice(0,10); }
export async function runDailyPreflight({day,read,claim,sync}) {
  const existing=await read();
  // A missing/corrupt row is not authorization to create a reservation or fetch prices.
  if(!existing)throw Error('daily_claim_requires_existing_snapshot');
  if(existing.metadata?.dailyAttemptDay===day)return {skipped:true};
  if(!await claim(existing))throw Error('daily_claim_conflict');
  const result=await sync(existing);
  if(result?.ok!==true || !Number.isInteger(result.summary?.total) || result.summary.total<1 ||
    !Number.isInteger(result.summary?.conflict) || result.summary.conflict!==0 ||
    !Number.isInteger(result.applied) ||
    result.applied!==result.summary['link-existing']+result.summary['create-and-link'])throw Error('daily_ways_sync_incomplete');
  return {existing,sync:result};
}
// Synthetic-only proof used by the Preview refresh route; no live effects.
export async function proofDailyPreflight() {
  const day='2026-12-02',good={ok:true,summary:{total:2,conflict:0,'link-existing':1,'create-and-link':0},applied:1};
  const cases=[
    {name:'ordered',expected:'read,claim,sync',want:'ok'},
    {name:'duplicate',metadata:{dailyAttemptDay:day},expected:'read',want:'skip'},
    {name:'claim-conflict',claimed:false,expected:'read,claim',want:'daily_claim_conflict'},
    {name:'missing',missing:true,expected:'read',want:'daily_claim_requires_existing_snapshot'},
    {name:'sync-conflict',result:{...good,summary:{...good.summary,conflict:1}},expected:'read,claim,sync',want:'daily_ways_sync_incomplete'},
    {name:'sync-partial',result:{...good,applied:0},expected:'read,claim,sync',want:'daily_ways_sync_incomplete'},
    {name:'read-failure',readError:true,expected:'read',want:'read_failed'},
    {name:'sync-failure',syncError:true,expected:'read,claim,sync',want:'sync_failed'}
  ];
  const checks=[];
  for(const c of cases){
    const calls=[];let actual;
    try{const r=await runDailyPreflight({day,read:async()=>{calls.push('read');if(c.readError)throw Error('read_failed');return c.missing?null:{metadata:c.metadata||{}};},claim:async()=>{calls.push('claim');return c.claimed!==false;},sync:async()=>{calls.push('sync');if(c.syncError)throw Error('sync_failed');return c.result||good;}});actual=r.skipped?'skip':'ok';}catch(e){actual=e.message;}
    checks.push({name:c.name,pass:actual===c.want&&calls.join(',')===c.expected});
  }
  checks.push({name:'JST-midnight',pass:jstDay(Date.parse('2026-12-01T15:00:00Z'))===day&&jstDay(Date.parse('2026-12-01T14:59:59Z'))==='2026-12-01'});
  return {ok:checks.every(c=>c.pass),checks};
}
