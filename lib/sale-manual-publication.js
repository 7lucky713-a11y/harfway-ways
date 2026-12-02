// Common handoff for local ARCHIVE / DB MASTER edits. All I/O injected.
// Enabled mode requires every source owner to participate; not a live gate.
import {beginPublicationChange,finishPublicationChange} from './sale-publication-writer.js';
import {projectPublication} from './sale-publication.js';
import {reconcileDirtyDelta} from './sale-manual-coordinator.js';
export async function runManualPublication({revision,storage=null,mutate,read,load,execute,save,clock=Date.now}){
 if(typeof revision!=='string'||!revision||typeof mutate!=='function'||typeof save!=='function')throw Error('manual_publication_operation_invalid');
 const owner=storage?await beginPublicationChange({storage,revision}):null;
 // Close acknowledgement precedes source transaction. A failed transaction
 // remains an error, never a successful edit or a recovered old object.
 const mutation=await mutate({requireMarker:!!owner});
 const extra=mutation.extra||{};
 if(mutation.markerPresent!==true)return {status:'no_snapshot',...extra,...(owner?{publication:{status:'closed_pending'}}:{})};
 let publication=owner?{status:'closed_pending'}:null;
 const saveWithPublication=async(previous,daily,rev)=>{
   if(!owner)return save(previous,daily,rev);
   if(rev!==owner.revision||previous.metadata?.manualRevision!==rev)throw Error('manual_publication_revision_mismatch');
   const stamp={revision:rev,kind:'manual'};
   const metadata={...previous.metadata,manualDirtyIds:[],publicationRevision:rev,publicationKind:'manual'};
   // Validate projected result before committing the final delta; do not
   // clear unrelated ways/scraps dirty markers.
   projectPublication({...previous,daily,metadata},rev,clock());
   const receipt={committed:true,kind:'manual',revision:rev,daily:JSON.parse(JSON.stringify(daily))};
   await save(previous,daily,rev,{publication:stamp});
   try{publication=await finishPublicationChange({storage,owner,kind:'manual',receipt,readCommitted:read,clock});}
   catch{publication={status:'publication_unconfirmed',revision:rev};}
 };
 try{
   const result=await reconcileDirtyDelta({revision,read,load,execute,save:saveWithPublication,saveUnchanged:owner?saveWithPublication:null});
   return {...result,...extra,...(owner?{publication}:{})};
 }catch(e){
   return {status:'pending_daily_rebuild',reason:String(e?.message||'manual_delta_failed'),...extra,...(owner?{publication}:{})};
 }
}
