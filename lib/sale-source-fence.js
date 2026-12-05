// Source revision contract: preserve dirty state until an authoritative reconciliation.
const dirtyKeys=['manualDirtyIds','waysDirtyIds','scrapDirtyIds'];
export function sourceRevision(metadata={}){
 const value=metadata.saleSourceRevision;
 if(value===undefined)return '';
 if(typeof value!=='string'||!/^[-a-f0-9]{36}$/.test(value))throw Error('sale_source_revision_invalid');
 return value;
}
export function sourceFenceMetadata(metadata={}){
 const out={};
 const revision=sourceRevision(metadata);
 if(revision)out.saleSourceRevision=revision;
 if(metadata.saleSourceDirty!==undefined){
  if(typeof metadata.saleSourceDirty!=='boolean')throw Error('sale_source_dirty_invalid');
  out.saleSourceDirty=metadata.saleSourceDirty;
 }
 for(const key of dirtyKeys)if(metadata[key]!==undefined){
  if(!Array.isArray(metadata[key]))throw Error('sale_source_dirty_invalid');
  out[key]=[...metadata[key]];
 }
 return out;
}
export function sourcePending(metadata={}){
 const f=sourceFenceMetadata(metadata);
 return f.saleSourceDirty===true||dirtyKeys.some(k=>f[k]?.length>0);
}
