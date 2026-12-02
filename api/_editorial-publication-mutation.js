import {runEditorialUpdate} from '../lib/editorial-publication-update.js';
export function guardEditorialMutation(production){
 if(production&&process.env.EDITORIAL_PUBLICATION_ENABLED==='1')throw Object.assign(Error('editorial_publication_release_gate_pending'),{status:503});
}
export async function editorialMutation(production,mutate){
 guardEditorialMutation(production);
 const result=await runEditorialUpdate({mutate,storage:null});
 return result.mutation;
}
