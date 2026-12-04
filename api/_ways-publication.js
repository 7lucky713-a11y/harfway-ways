import {parseWaysCatalog} from '../lib/ways-public-catalog.js';
import {openDbOwner,sealDbOwner} from './_ways-db-owner.js';
import {waysReaderRequested,waysWriterRequested,assertWriterMode,assertReaderMode} from '../lib/ways-release-mode.js';
export {waysWriterRequested};
import {runWaysCatalogUpdate,prepareWaysOwner,finalizeWaysOwner} from '../lib/ways-catalog-update.js';
import {createWaysPublicationStorage} from './_ways-publication-storage.js';
import {readWaysPublicationSources} from './_ways-publication-source.js';
// Deliberate hard release gate: manager, label rename, sync and local core
// writers must share the same ownership protocol before activation.
const RELEASE_VERIFIED=false;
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
 return readPublishedWays(async()=>(await storage.readVersion()).raw,includeLabels);
}
export async function updatePublishedWays(mutate){
 if(!waysWriterRequested())return {mutation:await mutate(),publication:{status:'disabled'}};
 assertRelease();assertWriterMode();
 return runWaysCatalogUpdate({storage:createWaysPublicationStorage(),readSources:readWaysPublicationSources,mutate:async owner=>{await openDbOwner(owner);const result=await mutate(owner);await sealDbOwner(owner);return result}});
}

export async function managerWaysOwner(phase,owner){
 if(!waysWriterRequested())throw Error('ways_publication_disabled');
 assertRelease();assertWriterMode();
 const storage=createWaysPublicationStorage();
 if(phase==='prepare'){const acquired=await prepareWaysOwner({storage,revision:owner.revision});await openDbOwner(acquired);return acquired}
 if(phase==='commit'){await sealDbOwner(owner);return finalizeWaysOwner({storage,owner,readSources:readWaysPublicationSources,requireReceipt:true})}
 throw Error('ways_publication_phase_invalid');
}
