// Only server-side callers can construct a daily sync context. HTTP body/query is never trusted.
const dailyContexts=new WeakSet();
export function createDailySyncContext(owner){
 if(!owner||typeof owner.revision!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner.revision)||typeof owner.etag!=='string'||!owner.etag)throw Error('sale_daily_owner_invalid');
 const context=Object.freeze({revision:owner.revision,etag:owner.etag});dailyContexts.add(context);return context;
}
export function validDailySyncContext(context){return !!context&&dailyContexts.has(context)}
export async function runSaleAwareWaysSync({enabled,context,runWays,fence}){
 if(!enabled)return runWays(null);
 if(!validDailySyncContext(context))throw Error('sale_daily_sync_owner_required');
 // WAYS ownership is acquired inside SALE ownership; do not call manual price reconciliation.
 return runWays(async sql=>fence(sql,context.revision));
}
