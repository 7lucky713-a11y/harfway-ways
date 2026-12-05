import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {previewInput} from '../lib/sale-daily-view.js';
import {makePriceCache,priceBadgeView} from '../lib/sale-price-cache.mjs';
const now=Date.now(),input=previewInput(now),metadata={dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0};
const raw=JSON.stringify(makePriceCache(input,metadata,now)),view=priceBadgeView(raw,now);
assert.deepEqual(Object.keys(view.prices),['266210']);assert.deepEqual(Object.keys(view.products),['1249480']);assert.equal(view.rows,undefined);assert.equal(view.prices['266210'].headerImage,undefined);
const expired=previewInput(now);expired.prices['266210'].saleEndsAt=new Date(now+1000).toISOString();const exp=JSON.stringify(makePriceCache(expired,metadata,now));assert.equal(priceBadgeView(exp,now+2000).prices['266210'],undefined);
const src=(await readFile('public/ways-sale-badges.js','utf8')).replace(/\}\)\(\);\s*$/,'globalThis.proof={loadDaily,dailyDeal,enqueue,flush};})();');
function fixture(response){const calls=[],ctx={document:{documentElement:{dataset:{waysPriceCache:'1'}},readyState:'loading',addEventListener(){}},requestAnimationFrame(){},fetch:async(url)=>{calls.push(url);return response}};vm.runInNewContext(src,ctx);return {p:ctx.proof,calls}}
let {p,calls}=fixture({ok:true,json:async()=>view});p.enqueue('266210');p.enqueue('1249480');await p.loadDaily();await p.flush();assert.deepEqual(calls,['/api/ways-price-badges']);assert.equal(p.dailyDeal('266210',now).price,100);assert.equal(p.dailyDeal('1249480',now).price,300);assert.equal(p.dailyDeal('3124230',now),null);
({p,calls}=fixture({ok:false}));p.enqueue('266210');await p.loadDaily();p.enqueue('1249480');await p.flush();assert.deepEqual(calls,['/api/ways-price-badges']);assert.equal(p.dailyDeal('266210',now),null);
console.log('A95 WAYS badge cache PASS sale-only, expiry, one fetch, no live fallback');
