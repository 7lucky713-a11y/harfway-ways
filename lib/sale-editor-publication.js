// Cross-project owner handoff. The EDITOR stores the close receipt atomically
// with its source revision. The receiver never closes a second time or rebases.
import {beginPublicationChange,finishPublicationChange} from './sale-publication-writer.js';
import {inspectPublication,projectPublication} from './sale-publication.js';
export async function prepareEditorPublication(storage,revision){
 return beginPublicationChange({storage,revision});
}
export async function acceptEditorPublication(storage,previous,revision){
 const m=previous?.metadata||{},etag=m.publicationOwnerETag;
 if(m.manualRevision!==revision||m.waysStateRevision!==revision||m.publicationOwnerRevision!==revision||typeof etag!=='string'||!etag||etag.length>512)throw Error('editor_publication_receipt_invalid');
 const hit=await storage.readVersion(),env=inspectPublication(hit.raw);
 if(hit.etag!==etag||env.status!=='closed'||env.revision!==revision)throw Error('editor_publication_owner_mismatch');
 return Object.freeze({revision,etag});
}
export async function saveEditorPublication({storage=null,owner,previous,daily,revision,save,readCommitted,clock=Date.now}){
 if(!storage){await save(previous,daily,previous.metadata.manualRevision,{clearWays:true,eventRevision:revision});return {status:'disabled'};}
 if(owner?.revision!==revision)throw Error('editor_publication_owner_mismatch');
 const metadata={...previous.metadata,manualDirtyIds:[],waysDirtyIds:[],publicationRevision:revision,publicationKind:'editor'};
 projectPublication({...previous,daily,metadata},revision,clock());
 const receipt={committed:true,revision,kind:'editor',daily:JSON.parse(JSON.stringify(daily))};
 await save(previous,daily,revision,{clearWays:true,eventRevision:revision,publication:{revision,kind:'editor'}});
 try{return await finishPublicationChange({storage,owner,kind:'editor',receipt,readCommitted,clock})}
 catch{return {status:'publication_unconfirmed',revision}}
}
