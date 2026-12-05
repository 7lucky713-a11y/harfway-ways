import {sourcePending} from './sale-source-fence.js';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const token=v=>typeof v==='string'&&v.length>0&&v.length<=512;
export async function runManagerSalePhase({phase,waysOwner,verified,verify,read,acquireSale,assertSale,reserve,prepareWays,checkWaysReceipt,claim,applyWays,finalizeWays,reconcile,commit,finalizeSale}){
 if(verified!==true||!uuid(waysOwner?.revision)||!['prepare','commit'].includes(phase))throw Error('manager_sale_gate');
 await verify();
 const revision=waysOwner.revision;
 if(phase==='prepare'){
   const before=await read();
   if(!before?.snapshot?.daily||sourcePending(before.snapshot.metadata))throw Error('manager_sale_source_pending');
   const sale=await acquireSale(revision);
   await reserve(before,sale);
   const ways=await prepareWays(waysOwner);
   if(ways?.revision!==revision||!token(ways.etag))throw Error('manager_ways_prepare_invalid');
   return ways; // unchanged manager protocol; SALE ETag stays server-side.
 }
 if(!token(waysOwner.etag))throw Error('manager_ways_owner_invalid');
 const before=await read(),m=before?.snapshot?.metadata;
 if(m?.saleSourceRevision!==revision||m.saleSourceDirty!==true||m.managerSaleRevision!==revision||!token(m.managerSaleETag)||m.managerSaleClaimed!==false)throw Error('manager_sale_owner_pending');
 const sale={revision,etag:m.managerSaleETag};
 await assertSale(sale);await checkWaysReceipt(waysOwner);
 await claim(before,sale); // exact CAS, prevents duplicate commit/provider calls
 await applyWays(waysOwner);
 const ways=await finalizeWays(waysOwner);
 if(ways?.status!=='published'||ways.revision!==revision)throw Error('manager_ways_publication_unconfirmed');
 const current=await read();
 if(current.body!==before.body||current.snapshot.metadata?.saleSourceRevision!==revision||current.snapshot.metadata?.managerSaleClaimed!==true||current.snapshot.metadata?.managerSaleETag!==sale.etag)throw Error('manager_sale_source_changed');
 const result=await reconcile(current.snapshot,revision);
 const receipt=await commit(current,sale,result);
 const publication=await finalizeSale(sale,receipt);
 if(publication?.status!=='published'||publication.revision!==revision)throw Error('manager_sale_publication_unconfirmed');
 return {...ways,salePublication:{status:'published',revision}};
}
