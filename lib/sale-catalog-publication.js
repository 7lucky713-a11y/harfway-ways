// Isolated adapter contract. No live route, storage SDK or SQL.
// Mutations must commit only under the same exclusive owner, and save must
// atomically compare the original snapshot and the authoritative source revision.
import {reconcileDailyCatalog} from './sale-catalog-reconcile.js';
import {beginPublicationChange,finishPublicationChange} from './sale-publication-writer.js';
import {inspectPublication,projectPublication} from './sale-publication.js';
export async function runCatalogOnlyPublication({storage,revision,readCommitted,mutateAndLoad,save,clock=Date.now}){
  const hit=await storage.readVersion(),before=inspectPublication(hit.raw);
  if(before.status!=='ready')throw Error('publication_owner_pending');
  const previous=await readCommitted();
  if(previous?.metadata?.publicationRevision!==before.revision)throw Error('publication_base_changed');
  // Validate previous freshness and dirty state before closing; expired or
  // missing data requires a separate recovery/initialization flow.
  projectPublication(previous,before.revision,clock());
  const owner=await beginPublicationChange({storage,revision,expectedPrevious:hit});
  const source=await mutateAndLoad(owner);
  if(source?.committed!==true||source.revision!==owner.revision)throw Error('catalog_source_receipt_missing');
  const daily=reconcileDailyCatalog({previous:previous.daily,catalog:source.catalog,now:clock()});
  const metadata={...previous.metadata,publicationRevision:revision,publicationKind:'manual'};
  const next={...previous,daily,metadata};
  projectPublication(next,revision,clock());
  await save({previous,next,owner,sourceRevision:source.revision});
  const receipt={committed:true,kind:'manual',revision,daily:structuredClone(daily)};
  return finishPublicationChange({storage,owner,kind:'manual',receipt,readCommitted,clock});
}
