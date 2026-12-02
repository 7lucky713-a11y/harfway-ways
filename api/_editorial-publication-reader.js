import {fixtureEditorialPublication,readEditorialPublication} from '../lib/editorial-publication.js';
import {fixtureWaysCatalog,readWaysCatalog} from '../lib/ways-public-catalog.js';
import {createPublicationStorage} from './_sale-publication-r2.js';
export function useEditorialPublication(){return process.env.VERCEL_ENV!=='production'||process.env.EDITORIAL_PUBLICATION_ENABLED==='1'}
export async function loadEditorialPublication(){
 const preview=process.env.VERCEL_ENV!=='production';
 if(!preview)throw Error('editorial_publication_release_gate_pending');
 return readEditorialPublication(async()=>fixtureEditorialPublication());
}
export async function loadStoredRelatedWays(ids){
 if(!Array.isArray(ids)||!ids.length)return [];
 const preview=process.env.VERCEL_ENV!=='production';
 if(!preview)throw Error('editorial_publication_release_gate_pending');
 const view=await readWaysCatalog(async()=>fixtureWaysCatalog());
 return view.entries.filter(e=>ids.includes(e.id));
}
