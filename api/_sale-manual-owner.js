import {randomUUID} from 'node:crypto';
import {managerSaleBudget} from '../lib/sale-manager-budget.mjs';
import {runManualMutation} from '../lib/sale-mutation-coordinator.mjs';
import {publishManual,acquireSaleOwner,assertSaleOwner,finalizeSaleOwner} from '../lib/sale-manual-publication.mjs';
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

// Remote manager path stays disabled until every source owner and edit/removal semantics are verified.
export async function runManagerSaleOwner(phase,waysOwner,legacy){
 if(!ALL_SOURCE_OWNERS_VERIFIED)return legacy(phase,waysOwner);
 const {runManagerSalePhase}=await import('../lib/sale-manager-owner.mjs');
 const {reserveManagerSale,claimManagerSale}=await import('../lib/sale-manager-receipt.mjs');
 const {getSql}=await import('./_sales-snapshot-store.js');
 const {readWaysPublicationSources}=await import('./_ways-publication-source.js');
 const {ownerSql}=await import('./_ways-db-owner.js');
 const {applyManagerWaysChanges}=await import('./ways-core-sync.js');
 const sql=getSql(),storage=createSaleManualStorage();
 const verified=ALL_SOURCE_OWNERS_VERIFIED,budget=managerSaleBudget();
 try{return await runManagerSalePhase({phase,waysOwner,verified,verify:()=>verifyLocalWaysDb(sql),read:async()=>snapshotEvidence(await readSnapshot(sql)),
 acquireSale:revision=>acquireSaleOwner({storage,revision,ownersVerified:verified}),assertSale:owner=>assertSaleOwner(storage,owner),reserve:(e,o)=>reserveManagerSale(sql,e,o),claim:(e,o)=>claimManagerSale(sql,e,o),prepareWays:o=>legacy('prepare',o),
 checkWaysReceipt:async o=>{const s=await readWaysPublicationSources(sql);if(s.editorOwner?.revision!==o.revision||s.editorOwner?.etag!==o.etag)throw Error('manager_editor_receipt_missing')},
 applyWays:async o=>{const s=await readWaysPublicationSources(sql);if(s.editorOwner?.revision!==o.revision||s.editorOwner?.etag!==o.etag)throw Error('manager_editor_receipt_missing');return applyManagerWaysChanges(ownerSql(sql,o),s.editorGames)},finalizeWays:o=>legacy('commit',o),
 reconcile:async(s,r)=>{budget.check(Date.now,60000);return reconcileManualCatalog(s,await loadCatalog(),r,{lookup:resolveDailyArticle,deadline:budget.providerDeadline,fetchSteam:ids=>{budget.providerCheck();return getSteamPrices(ids,true,budget.providerDeadline)},fetchFan:ids=>{budget.providerCheck();return getDailyFanatical(ids,budget.providerDeadline)}})},
 commit:(e,o,result)=>{budget.check(Date.now,35000);return commitManualReconciliation(sql,{previousBody:e.body,previousMetadata:e.snapshot.metadata,owner:o,result,ownersVerified:verified})},
 finalizeSale:(owner,receipt)=>{budget.check(Date.now,20000);return finalizeSaleOwner({storage,owner,receipt,ownersVerified:verified,readCommitted:()=>readSnapshot(sql),project:(daily,now)=>{const v=dailyView(daily,now);return {generatedAt:v.updatedAt,rows:v.rows,prices:v.prices,products:v.products}}})}
 })}finally{storage.close()}
}
