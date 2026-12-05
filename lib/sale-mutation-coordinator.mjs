// Server-only mutation orchestration. The caller supplies the fixed release gate.
export async function runManualMutation({enabled,revision,verify,read,publish,mutate,reconcile,commit}){
 if(enabled!==true)return {mutation:await mutate({production:false}),publication:{status:'disabled'}};
 await verify();
 const before=await read();
 if(!before?.snapshot?.daily||before.snapshot.metadata?.saleSourceDirty===true||typeof before.body!=='string')throw Error('manual_base_not_ready');
 let mutation,committed=false;
 try{
  const publication=await publish({revision,commit:async owner=>{
    mutation=await mutate({production:true,revision:owner.revision});committed=true;
    const current=await read();
    if(current.body!==before.body||current.snapshot.metadata?.saleSourceRevision!==owner.revision||current.snapshot.metadata?.saleSourceDirty!==true)throw Error('manual_source_changed');
    const result=await reconcile(current.snapshot,owner.revision);
    return commit({previousBody:current.body,previousMetadata:current.snapshot.metadata,owner,result});
  },readCommitted:async()=> (await read()).snapshot});
  return {mutation,publication};
 }catch(e){
  const error=Error('sale_publication_unconfirmed');
  error.sourceResult=committed||e?.sourceResult==='committed'?'committed':'not_confirmed';
  error.cause=e;throw error;
 }
}
