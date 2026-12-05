import {randomUUID} from 'node:crypto';
import {runScopedArticleMutation} from '../lib/sale-article-orchestrator.mjs';
import {commitArticleDelta,finishArticleLease} from '../lib/sale-article-commit.mjs';
import {reconcileManualCatalog} from '../lib/sale-manual-reconcile.mjs';
import {publicArticleUrl,eligibleRows} from '../lib/sale-daily-generator.js';
import {mirrorCommittedDelta} from '../lib/sale-manual-mirror.mjs';
import {readSnapshot,snapshotEvidence} from './_sales-snapshot-store.js';
import {verifyLocalWaysDb} from './_ways-local-owner.js';
import {shadowDailyPriceCache} from './_sale-price-cache-shadow.js';
import salesCatalog from './sales-catalog.js';
import {getSteamPrices} from './_steam-sale-core.js';
import {getDailyFanatical} from './fanatical-prices-public.js';
import {resolveDailyArticle} from './article-steam-public.js';
export const manualArticlePublicationEnabled=()=>process.env.VERCEL_ENV==='production'&&process.env.SALE_MANUAL_ARTICLE_ENABLED==='1';
async function loadCatalog(){let status=200,data;await salesCatalog({method:'GET',query:{},headers:{}},{setHeader(){},status(s){status=s;return this},json(v){data=v;return this}},{dailyRefresh:true});if(status!==200||data?.ok!==true||data.summary?.catalogComplete!==true||data.summary?.scrapsBackendOk!==true)throw Error('manual_catalog_incomplete');return data;}
export async function runArticleMutation(sql,production,mutate,{url}={}){
 const enabled=production&&manualArticlePublicationEnabled();
 return runScopedArticleMutation({enabled,revision:randomUUID(),url,mutate,verify:()=>verifyLocalWaysDb(sql),read:async()=>snapshotEvidence(await readSnapshot(sql)),loadCatalog,
 reconcile:(previous,catalog,revision,{allowedChangedIds,url,deadline})=>{
   const edited=publicArticleUrl(url),allowedLookup=new Set(eligibleRows(catalog.rows).filter(r=>allowedChangedIds.has(r.id)).map(r=>r.articleUrl).filter(Boolean));
   const unchangedArticleUrls=new Set(previous.daily.rows.map(r=>r.articleUrl).filter(u=>u&&u!==edited&&!allowedLookup.has(u)));
   return reconcileManualCatalog(previous,catalog,revision,{allowedChangedIds,strictLegacyScope:true,unchangedArticleUrls,deadline,
    lookup:(u,d)=>allowedLookup.has(u)?resolveDailyArticle(u,d):Promise.resolve({ok:false}),
    fetchSteam:ids=>getSteamPrices(ids,true,deadline),fetchFan:ids=>getDailyFanatical(ids,Math.min(deadline,Date.now()+60000))});
 },
 commit:(e,r,result)=>commitArticleDelta(sql,e,r,result),
 mirror:(receipt,startedAt)=>mirrorCommittedDelta(receipt,shadowDailyPriceCache,{verified:true,startedAt}),finish:r=>finishArticleLease(sql,r)});
}
