import {randomUUID} from 'node:crypto';
import {runManualMutation} from '../lib/sale-mutation-coordinator.mjs';
import {publishManual} from '../lib/sale-manual-publication.mjs';
import {commitManualReconciliation} from '../lib/sale-manual-commit.mjs';
import {reconcileManualCatalog} from '../lib/sale-manual-reconcile.mjs';
import {dailyView} from '../lib/sale-daily-view.js';
import {readSnapshot,snapshotEvidence} from './_sales-snapshot-store.js';
import {verifyLocalWaysDb,localWaysOwner} from './_ways-local-owner.js';
import {makeArchiveSaleRunner} from '../lib/sale-archive-runner.mjs';
import {sourceFenceQuery} from '../lib/archive-article-transaction.mjs';
import {createSaleManualStorage} from './_ways-publication-storage.js';
import salesCatalog from './sales-catalog.js';
import {getSteamPrices} from './_steam-sale-core.js';
import {getDailyFanatical} from './fanatical-prices-public.js';
import {resolveDailyArticle} from './article-steam-public.js';
// Fixed false until all source owners, daily writer, readers and recovery are verified.
const ALL_SOURCE_OWNERS_VERIFIED=false;
export const saleOwnersVerified=()=>ALL_SOURCE_OWNERS_VERIFIED;
async function loadCatalog(){
 let status=200,payload;
 const res={setHeader(){},status(v){status=v;return this},json(v){payload=v;return this}};
 await salesCatalog({method:'GET',query:{},headers:{}},res,{dailyRefresh:true});
 if(status!==200||payload?.summary?.catalogComplete!==true||payload.summary.scrapsBackendOk!==true)throw Error('manual_catalog_incomplete');
 return payload;
}
export async function runArchiveSaleMutation(sql,production,mutate){
 if(!production||!ALL_SOURCE_OWNERS_VERIFIED)return runManualMutation({enabled:false,mutate});
 const revision=randomUUID();
 let storage;
 try{
  return await runManualMutation({enabled:true,revision,verify:async()=>{await verifyLocalWaysDb(sql);storage=createSaleManualStorage();},
   read:async()=>snapshotEvidence(await readSnapshot(sql)),
   publish:opts=>publishManual({...opts,storage,ownersVerified:ALL_SOURCE_OWNERS_VERIFIED,project:(daily,now)=>{const view=dailyView(daily,now);return {generatedAt:view.updatedAt,rows:view.rows,prices:view.prices,products:view.products};}}),
   mutate,
   reconcile:async(snapshot,rev)=>reconcileManualCatalog(snapshot,await loadCatalog(),rev,{lookup:resolveDailyArticle,fetchSteam:ids=>getSteamPrices(ids,true,Date.now()+90000),fetchFan:ids=>getDailyFanatical(ids,Date.now()+60000)}),
   commit:args=>commitManualReconciliation(sql,{...args,ownersVerified:ALL_SOURCE_OWNERS_VERIFIED})
  });
 }finally{storage?.close()}
}

export async function runDailyPublication(options){
 if(!ALL_SOURCE_OWNERS_VERIFIED)throw Error('sale_publication_gate');
 const revision=randomUUID(),storage=createSaleManualStorage();
 try{return await publishManual({...options,revision,storage,ownersVerified:ALL_SOURCE_OWNERS_VERIFIED,readCommitted:readSnapshot,project:(daily,now)=>{const view=dailyView(daily,now);return {generatedAt:view.updatedAt,rows:view.rows,prices:view.prices,products:view.products};}})}finally{storage.close()}
}

export function archiveSaleRunner(production){return makeArchiveSaleRunner({enabled:production&&ALL_SOURCE_OWNERS_VERIFIED,runSale:(sql,work)=>runArchiveSaleMutation(sql,true,work),runWays:localWaysOwner,fence:sourceFenceQuery});}
