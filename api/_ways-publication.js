import {parseWaysCatalog} from '../lib/ways-public-catalog.js';
import {openDbOwner,sealDbOwner,guardSql} from './_ways-db-owner.js';
import {readMaintenanceGuard} from '../lib/ways-maintenance-guard.js';
import {waysReaderRequested,waysWriterRequested,assertWriterMode,assertReaderMode} from '../lib/ways-release-mode.js';
export {waysWriterRequested};
import {runWaysCatalogUpdate,prepareWaysOwner,finalizeWaysOwner} from '../lib/ways-catalog-update.js';
import {createWaysPublicationStorage} from './_ways-publication-storage.js';
import {readWaysPublicationSources} from './_ways-publication-source.js';
// Deliberate hard release gate: manager, label rename, sync and local core
// writers must share the same ownership protocol before activation.
const RELEASE_VERIFIED=true; // Installed guard is the activation switch; reader flag remains off.
export const waysPublicationRequested=waysReaderRequested;
function assertRelease(){if(!RELEASE_VERIFIED)throw Error('ways_publication_release_gate_pending')}
export async function readPublishedWays(read,includeLabels=false){
 const p=parseWaysCatalog(await read());
 const methods={id:0,steam:0,store:0,title:0};let matched=0;
 for(const e of p.entries)if(e.coreLinked){matched++;if(Object.hasOwn(methods,e.coreMatch))methods[e.coreMatch]++}
 return {ok:true,source:p.source,updatedAt:p.updatedAt,entries:p.entries,count:p.count,core:{ok:true,matched,total:p.count,version:'0.3',methods},...(includeLabels?{labelCatalog:p.labelCatalog}:{})};
}
export async function loadPublishedWays(includeLabels){
 assertRelease();assertReaderMode();
 const storage=createWaysPublicationStorage();
 try{return await readPublishedWays(async()=>(await storage.readVersion()).raw,includeLabels)}finally{storage.close()}
}
export async function waysWriterActive(){
 if(!waysWriterRequested())return false;
 assertRelease();assertWriterMode();
 const guard=await readMaintenanceGuard(guardSql());
 if(guard.frozen)throw Error('ways_maintenance_frozen');
 return guard.enforced===true;
}
export async function updatePublishedWays(mutate){
 if(!waysWriterRequested())return {mutation:await mutate(),publication:{status:'disabled'}};
 if(!await waysWriterActive())throw Error('ways_writer_not_active');
 const storage=createWaysPublicationStorage();
 try{return await runWaysCatalogUpdate({storage,readSources:readWaysPublicationSources,mutate:async owner=>{await openDbOwner(owner);const result=await mutate(owner);await sealDbOwner(owner);return result}})}finally{storage.close()}
}

async function managerWaysOwnerLegacy(phase,owner){
 if(!waysWriterRequested())throw Error('ways_publication_disabled');
 if(!await waysWriterActive())throw Error('ways_writer_not_active');
 const storage=createWaysPublicationStorage();
 try{
 if(phase==='prepare'){const acquired=await prepareWaysOwner({storage,revision:owner.revision});await openDbOwner(acquired);return acquired}
 if(phase==='commit'){await sealDbOwner(owner);return await finalizeWaysOwner({storage,owner,readSources:readWaysPublicationSources,requireReceipt:true})}
 throw Error('ways_publication_phase_invalid');
 }finally{storage.close()}
}

// Authenticated read-only cross-project check; no private data or owner token returned.
export async function managerWaysCheck(){
 const guard=await readMaintenanceGuard(guardSql());
 return {identity:true,frozen:guard.frozen,enforced:guard.enforced,ownerEmpty:guard.ownerRevision===null&&guard.ownerETag===null,writerConfigured:waysWriterRequested()};
}

export async function managerWaysOwner(phase,owner){const {runManagerSaleOwner}=await import('./_sale-manual-owner.js');return runManagerSaleOwner(phase,owner,managerWaysOwnerLegacy)}
