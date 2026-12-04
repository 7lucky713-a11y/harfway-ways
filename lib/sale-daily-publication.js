// Keep a valid committed object readable during daily preparation.
// All source owners must participate in the close protocol before release.
import {randomUUID} from 'node:crypto';
import {beginPublicationChange,finishPublicationChange} from './sale-publication-writer.js';
import {inspectPublication,projectPublication,encodePublication,parsePublication} from './sale-publication.js';
export function createDailyPublicationSession({storage=null,write,readCommitted,clock=Date.now,revision=randomUUID(),allowBootstrap=false}){
 if(typeof write!=='function')throw Error('daily_publication_write_required');
 if(storage&&typeof readCommitted!=='function')throw Error('daily_publication_readback_required');
 let base,started=false,used=false;
 return {
   async beforeSync(previous){
     if(started)throw Error('daily_publication_session_reused');
     started=true;
     if(!storage)return;
     const hit=await storage.readVersionOrMissing();
     if(hit===null){if(!allowBootstrap)throw Error('publication_bootstrap_required');base=null;return;}
     if(typeof hit.etag!=='string'||!hit.etag||hit.etag.length>512)throw Error('publication_etag_invalid');
     const before=inspectPublication(hit.raw);
     if(before.status!=='ready')throw Error('publication_owner_pending');
     if(before.revision===revision||previous?.metadata?.publicationRevision!==before.revision)throw Error('daily_publication_base_mismatch');
     if(['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>previous.metadata[k]!==undefined&&(!Array.isArray(previous.metadata[k])||previous.metadata[k].length)))throw Error('daily_publication_source_pending');
     base=Object.freeze({raw:hit.raw,etag:hit.etag});
   },
   async save(snapshot,metadata,previous){
     if(!started||used)throw Error('daily_publication_order_invalid');
     used=true;
     if(!storage){await write(snapshot,metadata,previous);return {status:'disabled',snapshotCommitted:true};}
     if(base===undefined)throw Error('daily_publication_base_missing');
     const complete=metadata.dailyStatus==='updated'&&metadata.catalogMode==='complete'&&metadata.scrapsBackendOk===true&&!!snapshot.daily&&snapshot.daily.generatedAt===metadata.dailyGeneratedAt;
     // The daily reservation is already durable. Do not commit a degraded
     // snapshot or change the public object. Its original expiry still applies.
     if(!complete)return {status:'previous_retained_incomplete',snapshotCommitted:false};
     const stamped={...metadata,publicationRevision:revision,publicationKind:'daily'};
     const now=clock(),raw=encodePublication(projectPublication({...snapshot,metadata:stamped},revision,now));
     parsePublication(raw,now);
     const receipt={committed:true,kind:'daily',revision,daily:JSON.parse(JSON.stringify(snapshot.daily))};
     // Acquire only at final commit. Refuse any changed object, even if ready.
     // DB write retains exact body, claim, manual and editor revision CAS.
     const owner=await beginPublicationChange({storage,revision,allowBootstrap,expectedPrevious:base});
     await write(snapshot,stamped,previous);
     try{return {...await finishPublicationChange({storage,owner,kind:'daily',receipt,readCommitted,clock}),snapshotCommitted:true};}
     catch{return {status:'publication_unconfirmed',snapshotCommitted:true,revision};}
   }
 };
}
