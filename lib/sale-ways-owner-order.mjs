export async function runSaleThenWays({runSale,runWays,fence,work}){
 return runSale(async options=>{
   return runWays(async scopedSql=>{
     if(options.production)await fence(scopedSql,options.revision);
     return work(scopedSql);
   });
 });
}
