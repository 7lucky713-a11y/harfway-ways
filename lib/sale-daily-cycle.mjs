import {runDailyPreflight} from './sale-daily-preflight.js';
export async function runDailySaleCycle({enabled,day,read,claim,sync,execute,publish,fence,makeContext}){
 const previous=await read();
 if(!previous)throw Error('daily_claim_requires_existing_snapshot');
 if(previous.metadata?.dailyAttemptDay===day)return {skipped:true};
 if(!await claim(previous))throw Error('daily_claim_conflict');
 const run=async owner=>{
   if(owner)await fence(owner);
   // Reuse the actual preflight sync validation without issuing a second reservation.
   const preflight=await runDailyPreflight({day,read:async()=>previous,claim:async()=>true,sync:()=>sync(owner?makeContext(owner):null)});
   if(preflight.skipped)throw Error('daily_preflight_unexpected_skip');
   return execute(preflight,owner);
 };
 if(!enabled)return run(null);
 let output;
 const publication=await publish({kind:'daily',commit:async owner=>{
   output=await run(owner);
   if(output?.receipt?.committed!==true||output.receipt.kind!=='daily')throw Error('daily_receipt_missing');
   return output.receipt;
 }});
 if(publication?.status!=='published'||!output)throw Error('daily_publication_unconfirmed');
 return {...output,publication};
}
