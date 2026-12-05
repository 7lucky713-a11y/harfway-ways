import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {previewInput} from '../lib/sale-daily-view.js';
import {makePriceCache} from '../lib/sale-price-cache.mjs';
import {legacyPriceResponse} from '../lib/sale-legacy-price-response.mjs';
const now=Date.now(),d=previewInput(now),m={dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0},raw=JSON.stringify(makePriceCache(d,m,now));
let v=legacyPriceResponse(raw,['266210','999999'],'steam',now);assert.equal(v.prices['266210'].finalYen,100);assert.equal(v.prices['999999'].error,'daily_price_missing');assert.equal(v.forced,false);assert.equal(v.incomplete,true);assert.equal(v.updatedAt,d.generatedAt);
v=legacyPriceResponse(raw,['1249480','999999'],'fanatical',now);assert.equal(v.products['1249480'].price,300);assert.equal(v.matched,1);assert.equal(v.products['999999'],undefined);
assert.throws(()=>legacyPriceResponse(raw,['266210'],'steam',now+27*3600000),/invalid/);
for(const [file,provider] of [['api/steam-prices-public.js','const map = await getSteamPrices'],['api/fanatical-prices-public.js',"let sessionId = '';"]]){const src=await readFile(file,'utf8'),handler=src.slice(src.indexOf('export default async function handler'));assert.ok(handler.indexOf('if(legacyPriceCacheEnabled())return serveLegacyPriceCache')>=0);assert.ok(handler.indexOf('return serveLegacyPriceCache')<handler.indexOf(provider));}
console.log('A99 legacy price adapter PASS response, missing ID, timestamp, expiry, no provider in active path');
