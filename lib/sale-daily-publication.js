// The existing daily reservation remains the first gate. This session is
// constructed per invocation; never reuse ownership across requests.
import {beginPublicationChange,finishPublicationChange} from './sale-publication-writer.js';
import {projectPublication} from './sale-publication.js';
export function createDailyPublicationSession({storage=null,write,readCommitted,clock=Date.now,revision,allowBootstrap=false}){
 if(typeof write!=='function')throw Error('daily_publication_write_required');
 if(storage&&typeof readCommitted!=='function')throw Error('daily_publication_readback_required');
 let owner=null,started=false,used=false;
 return {
   // Invoke only after the existing successful once-per-day claim.
   async beforeSync(){
     if(started)throw Error('daily_publication_session_reused');
     started=true;
     if(storage)owner=await beginPublicationChange({storage,revision,allowBootstrap});
   },
   async save(snapshot,metadata,previous){
     if(!started||used)throw Error('daily_publication_order_invalid');
     used=true;
     if(!storage){
       await write(snapshot,metadata,previous);
       return {status:'disabled',snapshotCommitted:true};
     }
     if(!owner)throw Error('daily_publication_owner_missing');
     // Legacy refresh may successfully write partial provider data. Never
     // stamp that as a complete daily publication or reopen old public data.
     const complete=metadata.dailyStatus==='updated'&&metadata.catalogMode==='complete'&&metadata.scrapsBackendOk===true&&
       !!snapshot.daily&&snapshot.daily.generatedAt===metadata.dailyGeneratedAt;
     if(!complete){
       await write(snapshot,metadata,previous);
       return {status:'closed_incomplete',snapshotCommitted:true};
     }
     const stamped={...metadata,publicationRevision:owner.revision,publicationKind:'daily'};
     projectPublication({...snapshot,metadata:stamped},owner.revision,clock());
     // Existing writeSnapshot writes the whole body and metadata atomically
     // with the claim/revision CAS. Freeze the exact receipt before awaiting I/O.
     const receipt={committed:true,kind:'daily',revision:owner.revision,daily:JSON.parse(JSON.stringify(snapshot.daily))};
     await write(snapshot,stamped,previous);
     try{
       return {...await finishPublicationChange({storage,owner,kind:'daily',receipt,readCommitted,clock}),snapshotCommitted:true};
     }catch{
       // A failed final acknowledgement may mean the new object was actually
       // saved; do not retry, rebase, or report publication success.
       return {status:'publication_unconfirmed',snapshotCommitted:true,revision:owner.revision};
     }
   }
 };
}
