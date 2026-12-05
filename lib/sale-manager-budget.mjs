// A single absolute deadline for each authenticated manager commit, never a fresh
// provider budget per phase. Keep time for commit and R2 read-back.
export function managerSaleBudget(now=Date.now()){
 const end=now+210000,providerDeadline=end-35000;
 return {end,providerDeadline,articleDeadline:Math.min(now+20000,providerDeadline),
  check(clock=Date.now,min=0){if(clock()+min>end)throw Error('manager_sale_deadline')},
  providerCheck(clock=Date.now){if(clock()+25000>providerDeadline)throw Error('manager_sale_provider_budget')}};
}
