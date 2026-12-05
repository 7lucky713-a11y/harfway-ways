// Preserve the existing WAYS reply/owner protocol. SALE is always outermost.
export function makeArchiveSaleRunner({enabled,runSale,runWays,fence}){
 return async (sql,work)=>{
  if(!enabled)return runWays(sql,work);
  const result=await runSale(sql,async options=>{
   const value=await runWays(sql,async scoped=>{
    await fence(scoped,options.revision);
    return work(scoped);
   });
   if(!['disabled','published'].includes(value.publication?.status)){
    const error=Error('ways_publication_unconfirmed');
    error.sourceResult=value.mutation?.body?.ok===true?'committed':'not_confirmed';throw error;
   }
   return value;
  });
  return result.mutation;
 };
}
