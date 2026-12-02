import {runWaysCatalogUpdate} from '../lib/ways-catalog-update.js';
// No flag alone can enable publication until external owner routes, label
// rename, direct writers and dual SALE/WAYS ownership are verified.
export function guardWaysPublicationRelease(){
 if(process.env.VERCEL_ENV==='production'&&process.env.WAYS_PUBLICATION_ENABLED==='1')throw Error('ways_publication_release_gate_pending');
}
export async function runLocalWaysMutation(mutate){
 guardWaysPublicationRelease();
 const result=await runWaysCatalogUpdate({mutate,storage:null});
 return result.mutation;
}
