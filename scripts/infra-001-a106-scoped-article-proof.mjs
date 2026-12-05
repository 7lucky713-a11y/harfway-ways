import assert from 'node:assert/strict';
import {runScopedArticleMutation} from '../lib/sale-article-orchestrator.mjs';
import {commitArticleDelta} from '../lib/sale-article-commit.mjs';
import {reconcileManualCatalog} from '../lib/sale-manual-reconcile.mjs';
import {previewInput,dailyView} from '../lib/sale-daily-view.js';
import {makePriceCache,parsePriceCache} from '../lib/sale-price-cache.mjs';
const now=Date.now(),rev='12345678-1234-1234-1234-123456789abc',d=previewInput(now),m={dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0,saleSourceRevision:rev,saleSourceDirty:true,manualInheritedDirty:false,publicationSequence:1};
const legacy=Object.fromEntries(d.rows.map(r=>[r.appid,{appid:r.appid,onSale:false,checkedAt:d.generatedAt}]));
const prev={version:1,generatedAt:d.generatedAt,daily:{generatedAt:d.generatedAt,rows:dailyView(d,now).rows,prices:dailyView(d,now).prices,products:dailyView(d,now).products},states:legacy,metadata:m};
const e={snapshot:prev,body:JSON.stringify({version:1,generatedAt:prev.generatedAt,daily:prev.daily,states:legacy})};
const rows=d.rows.map(r=>({...r,salvagedArticle:r.articleUrl?{status:'published'}:null})),catalog={ok:true,summary:{catalogComplete:true,scrapsBackendOk:true},rows:rows.map(r=>r.id==='fixture-1'?{...r,title:'edited'}:r)};
let providers=0,mirrors=0,finished=0,mutations=0;
const effects={enabled:true,revision:rev,url:'https://harf-way.com/',mutate:async o=>{mutations++;assert.equal(o.captureAffected,true);return {content:{id:'article'},affectedIds:['fixture-1']}},verify:async()=>{},read:async()=>e,loadCatalog:async()=>catalog,clock:()=>now,
 reconcile:(p,c,r,o)=>reconcileManualCatalog(p,c,r,{...o,strictLegacyScope:true,clock:()=>now,lookup:async()=>{throw Error('unexpected lookup')},fetchSteam:async()=>{providers++;throw Error('unexpected steam')},fetchFan:async()=>{providers++;throw Error('unexpected fan')}}),
 commit:async(e,r,result)=>commitArticleDelta(async()=>[{id:'snapshot'}],e,r,result,now),mirror:async receipt=>{mirrors++;assert.equal(receipt.metadata.publicationSequence,2);return {status:'published'}},finish:async()=>{finished++;return true}};
let r=await runScopedArticleMutation(effects);assert.equal(r.publication.status,'published');assert.equal(providers,0);assert.equal(mirrors,1);
r=await runScopedArticleMutation({...effects,mutate:async()=>({content:{id:'article'},affectedIds:['fixture-3']})});assert.equal(r.publication.status,'pending');assert.equal(r.publication.reason,'manual_unrelated_catalog_change');assert.equal(finished,1);assert.equal(mirrors,1);
r=await runScopedArticleMutation({...effects,loadCatalog:async()=>({...catalog,rows})});assert.equal(r.publication.status,'unchanged');assert.equal(mirrors,1);
r=await runScopedArticleMutation({...effects,mutate:async()=>({content:{id:'article'},affectedIds:[]}),loadCatalog:async()=>{throw Error('unexpected catalog')}});assert.equal(r.publication.status,'unchanged');assert.equal(mirrors,1);
const expiry={...prev.daily,prices:{...prev.daily.prices,'266210':{...prev.daily.prices['266210'],saleEndsAt:new Date(now-1).toISOString()}}};const cache=makePriceCache(expiry,{...m,publicationKind:'manual'},now);assert.deepEqual(cache.unavailableIds,['266210']);assert.equal(parsePriceCache(JSON.stringify(cache),now).prices['266210'],undefined);
assert.throws(()=>makePriceCache(expiry,m,now),/coverage/);
console.log('A106 scoped article PASS changed rows only, zero price calls, unrelated refusal, no-op, expired offer handling, pending receipt');
