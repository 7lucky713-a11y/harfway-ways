import {proofEditorialUpdate} from '../lib/editorial-publication-update-proof.js';
import {proofEditorialPublication} from '../lib/editorial-publication-proof.js';
import {proofWaysCatalogUpdate} from '../lib/ways-catalog-update-proof.js';
import {proofWaysPublicCatalog} from '../lib/ways-public-catalog-proof.js';
import {proofManualPublicationIntegration} from '../lib/sale-manual-publication-proof.js';
import {dailyPublicationSession} from './_sale-daily-publication.js';
import {proofDailyPublicationIntegration} from '../lib/sale-daily-publication-proof.js';
import {proofPublicationWriter} from '../lib/sale-publication-writer-proof.js';
import {proofPublication} from '../lib/sale-publication-proof.js';
import { proofWaysEditorEvent } from '../lib/sale-ways-editor-event-proof.js';
import { assertScrapContinuity } from '../lib/sale-scrap-source.js';
import { proofScrapSource } from '../lib/sale-scrap-source-proof.js';
import { proofWaysSyncPolicy } from '../lib/sale-ways-sync-policy-proof.js';
import { proofWaysDelta } from '../lib/sale-ways-delta-proof.js';
import { proofArticleDelta } from '../lib/sale-article-delta-proof.js';
import { proofManualCoordinator } from '../lib/sale-manual-coordinator-proof.js';
import { proofManualDelta } from '../lib/sale-manual-delta-proof.js';
import { runDailyWaysSync } from './ways-core-sync.js';
import salesCatalog from './sales-catalog.js';
import { runDailyPreflight, jstDay, proofDailyPreflight } from '../lib/sale-daily-preflight.js';
import { getDailyFanatical } from './fanatical-prices-public.js';
import { resolveDailyArticle } from './article-steam-public.js';
import { prepareDaily, proofSnapshot, resolveDailyCatalog } from '../lib/sale-daily-generator.js';
import { getSteamPrices } from './_steam-sale-core.js';
import {
  emptySnapshot,
  readSnapshot,
  claimDailyAttempt,
  snapshotSaleItems,
} from './_sales-snapshot-store.js';

export const config = { maxDuration: 300 };

const MAX_DAILY_CATALOG_SIZE = 600;

function productionCronAuthorized(req) {
  if (process.env.VERCEL_ENV !== 'production') return true;
  const secret = String(process.env.CRON_SECRET || '');
  if (!secret) return false;
  return String(req.headers?.authorization || '') === `Bearer ${secret}`;
}

function stableHash(value) {
  let hash = 2166136261;
  const text = String(value || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// In-process calls use this exact deployment and fresh database reads, never a
// possibly stale cached public catalog or a separate HTTP function invocation.
async function callLocal(handler, req, options) {
  let status = 200, data;
  const res = {setHeader(){}, status(code){status=code;return this;}, json(value){data=value;return this;}, end(value){data=value;return this;}};
  await handler(req,res,options);
  if(status!==200 || data?.ok!==true) throw Error(data?.error || 'local_handler_'+status);
  return data;
}

async function fetchCatalog(verifiedWays,unlinked) {
  const data = await callLocal(salesCatalog,{method:'GET',query:{},headers:{}},{verifiedWays,unlinked});
  if(!Array.isArray(data.rows)) throw Error('catalog_invalid');
  return data;
}

function uniqueSteamRows(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const appid = String(row?.appid || '').trim();
    if (!/^\d+$/.test(appid)) continue;
    if (!map.has(appid)) map.set(appid, row);
  }
  return [...map.values()].sort((a, b) => stableHash(a.appid) - stableHash(b.appid));
}

function reconcileStates(states, catalogRows) {
  const allowed = new Set(catalogRows.map((row) => String(row.appid)));
  const next = {};
  for (const [appid, value] of Object.entries(states || {})) {
    if (allowed.has(appid)) next[appid] = value;
  }
  return next;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');

  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  if (!productionCronAuthorized(req)) return res.status(401).json({ ok: false, error: 'unauthorized_cron' });

  const startedAt = Date.now();
  const dryRun = process.env.VERCEL_ENV !== 'production';
  // No real database or provider calls in preview.
  if(dryRun){const fixture=proofSnapshot();const preflight=await proofDailyPreflight();const manualDelta=await proofManualDelta();const coordinator=await proofManualCoordinator();const articleDelta=await proofArticleDelta();const waysDelta=await proofWaysDelta();const waysSyncPolicy=await proofWaysSyncPolicy();const editorEvent=await proofWaysEditorEvent();const scrapSource=await proofScrapSource();const publication=await proofPublication();const publicationWriter=await proofPublicationWriter();const dailyPublication=await proofDailyPublicationIntegration();const manualPublication=await proofManualPublicationIntegration();const waysPublicCatalog=await proofWaysPublicCatalog();const waysCatalogUpdate=await proofWaysCatalogUpdate();const editorialPublication=await proofEditorialPublication();const editorialUpdate=await proofEditorialUpdate();const ok=preflight.ok&&manualDelta.ok&&coordinator.ok&&articleDelta.ok&&waysDelta.ok&&waysSyncPolicy.ok&&editorEvent.ok&&scrapSource.ok&&publication.ok&&publicationWriter.ok&&dailyPublication.ok&&manualPublication.ok&&waysPublicCatalog.ok&&waysCatalogUpdate.ok&&editorialPublication.ok&&editorialUpdate.ok;return res.status(ok?200:500).json({ok,dryRun:true,source:'synthetic-only',dailyCount:fixture.daily.rows.length,preflight,manualDelta,coordinator,articleDelta,waysDelta,waysSyncPolicy,editorEvent,scrapSource,publication,publicationWriter,dailyPublication,manualPublication,waysPublicCatalog,waysCatalogUpdate,editorialPublication,editorialUpdate});}

  try {
    const publicationSession=dailyPublicationSession();
    const attemptDay = jstDay(startedAt), attemptStartedAt = new Date(startedAt).toISOString();
    const preflight = await runDailyPreflight({
      day:attemptDay, read:readSnapshot,
      claim:previous=>claimDailyAttempt(previous,attemptDay,attemptStartedAt),
      sync:async previous=>{await publicationSession.beforeSync(previous);return runDailyWaysSync(previous,attemptDay,attemptStartedAt);}
    });
    if(preflight.skipped) return res.status(200).json({ok:true,skipped:true,reason:'daily_attempt_already_claimed'});
    const existing = preflight.existing;
    if(Date.now()-startedAt>60000) throw Error('daily_sync_budget_exceeded');
    const catalog = await fetchCatalog(preflight.sync.verifiedWays,preflight.sync.unlinked);
    const complete=catalog.summary?.catalogComplete===true&&catalog.summary?.scrapsBackendOk===true;
    const degraded=!complete&&catalog.summary?.coreComplete===true&&catalog.summary?.scrapsBackendOk===false;
    if(!complete&&(!degraded||!existing))throw Error('catalog_incomplete');
    // Check continuity before starting any provider requests. The upstream's
    // self-reported total can agree with an incomplete set.
    const scrapChanges=complete?assertScrapContinuity(existing.metadata?.scrapSourceIndex,catalog.scrapIndex):null;

    // Legacy Steam snapshot scope remains unchanged. Add resolved IDs only to this daily run.
    const catalogRows = uniqueSteamRows(catalog.rows);
    let dailyCatalog=null,dailyReason=null;
    if(degraded)dailyReason='scraps_backend_unavailable';
    else{try{dailyCatalog=await resolveDailyCatalog(catalog,resolveDailyArticle);}catch(e){dailyReason=String(e?.message||'daily_catalog_failed');}}
    if (!catalogRows.length) throw new Error('catalog_has_no_steam_rows');

    const snapshot = existing || emptySnapshot();
    // A missing source is not evidence of deletion. Keep previously saved states,
    // without extending their checkedAt, and refresh confirmed core IDs only.
    if(complete)snapshot.states = reconcileStates(snapshot.states, catalogRows);

    if (catalogRows.length > MAX_DAILY_CATALOG_SIZE) {
      throw new Error('daily_catalog_exceeds_safe_limit');
    }
    const isBootstrap = !existing || Object.keys(snapshot.states).length < 3;
    // A daily job must refresh the full catalog, not the old 32-game rotating slice.
    const selectedRows = catalogRows;
    const selectedIds = selectedRows.map((row) => String(row.appid));
    const rowByAppid = new Map(selectedRows.map((row) => [String(row.appid), row]));

    let dailyIds=dailyCatalog?[...new Set(dailyCatalog.rows.map(r=>r.appid).filter(Boolean))]:[];
    let union=[...new Set([...selectedIds,...dailyIds])];
    if(!dailyIds.length||union.length>MAX_DAILY_CATALOG_SIZE){dailyReason=dailyReason||'daily_catalog_size';dailyCatalog=null;dailyIds=[];union=selectedIds;}
    // Fanatical is only an enrichment of HARF-WAY introduction history.
    const [priceResult,fanResult] = await Promise.all([getSteamPrices(union,true,startedAt+250000),dailyCatalog?getDailyFanatical(dailyIds,Date.now()+60000):Promise.resolve({ok:false,products:{}})]);
    const checkedAt = new Date().toISOString();
    let successfulChecks = 0;
    let failedChecks = 0;

    for (const appid of selectedIds) {
      const row = rowByAppid.get(appid) || {};
      const price = priceResult instanceof Map
        ? priceResult.get(appid)
        : priceResult?.prices?.[appid];
      if (!price?.ok) {
        failedChecks += 1;
        continue;
      }

      successfulChecks += 1;
      snapshot.states[appid] = {
        appid,
        title: price.steamName || row.title || `Steam ${appid}`,
        image: price.headerImage || row.thumbnail || '',
        initial: price.initialFormatted || '',
        final: price.finalFormatted || '',
        discount: Number(price.discountPercent || 0),
        store: row.steamUrl || row.storeUrl || `https://store.steampowered.com/app/${appid}/`,
        onSale: Boolean(price.onSale),
        checkedAt: Number.isFinite(price.fetchedAt)?new Date(price.fetchedAt).toISOString():checkedAt,
      };
    }

    if(!successfulChecks)throw Error('steam_all_failed');
    snapshot.cursor = 0;
    snapshot.cycle = Number(snapshot.cycle || 0) + 1;
    snapshot.generatedAt = checkedAt;
    snapshot.catalogUpdatedAt = catalog.updatedAt || null;
    let dailyStatus='not_updated';
    if(dailyCatalog){try{snapshot.daily=prepareDaily({catalog:dailyCatalog,steamResult:priceResult,fanResult});dailyStatus='updated';dailyReason=null;}catch(e){dailyReason=String(e?.message||'daily_generation_failed');}}

    const saleItems = snapshotSaleItems(snapshot);
    const metadata = {
      manualRevision:existing.metadata?.manualRevision||'',
      waysUnlinkedIds:preflight.sync.unlinked,
      ...(dailyStatus==='updated'?{scrapSourceIndex:catalog.scrapIndex}:existing.metadata?.scrapSourceIndex?{scrapSourceIndex:existing.metadata.scrapSourceIndex}:{}),
      scrapSourceChangeCount:scrapChanges?scrapChanges.added.length+scrapChanges.changed.length:null,
      waysStateRevision:existing.metadata?.waysStateRevision||'',
      waysEventClaimRevision:existing.metadata?.waysEventClaimRevision||'',
      waysDirtyIds:dailyStatus==='updated'?[]:(existing.metadata?.waysDirtyIds||[]),
      manualDirtyIds:dailyStatus==='updated'?[]:(existing.metadata?.manualDirtyIds||[]),
      dailyAttemptDay:attemptDay,
      dailyAttemptStartedAt:attemptStartedAt,
      waysSyncApplied:preflight.sync.applied,
      catalogCount: catalogRows.length,
      checkedThisRun: selectedRows.length,
      successfulChecks,
      failedChecks,
      knownStates: Object.keys(snapshot.states).length,
      saleCount: saleItems.length,
      cursor: snapshot.cursor,
      cycle: snapshot.cycle,
      bootstrap: isBootstrap,
      durationMs: Date.now() - startedAt,
      catalogMode: degraded?'core_only_degraded':'complete',
      scrapsBackendOk:catalog.summary.scrapsBackendOk===true,
      dailyStatus,
      dailyReason,
      dailyEligibleCount:dailyIds.length,
      dailyRows:snapshot.daily?.rows?.length||0,
      dailyGeneratedAt:snapshot.daily?.generatedAt||null,
      dailySteamCount:Object.keys(snapshot.daily?.prices||{}).length,
      dailyFanaticalCount:Object.keys(snapshot.daily?.products||{}).length,
      uniqueSteamRequests:union.length,
      steamResults:priceResult instanceof Map?priceResult.size:null,
    };

    const publicationResult=await publicationSession.save(snapshot,metadata,existing);

    return res.status(200).json({
      ok: true,
      dryRun,
      source: 'sales-catalog + steam-appdetails',
      updatedAt: checkedAt,
      metadata,
      publication:publicationResult,
      sample: saleItems.slice(0, 12),
    });
  } catch (error) {
    console.error('[sales-snapshot-refresh]', error?.message || error);
    return res.status(['sale_snapshot_write_conflict','daily_claim_conflict'].includes(error?.message)?409:503).json({
      ok: false,
      dryRun,
      error: String(error?.message || 'sale_snapshot_refresh_failed'),
      durationMs: Date.now() - startedAt,
    });
  }
}
