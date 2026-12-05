import assert from 'node:assert/strict';
import {previewInput} from '../lib/sale-daily-view.js';
import {publishPriceCache} from '../lib/sale-price-cache.mjs';
import {publishDailyView} from '../lib/sale-daily-publication.mjs';
import {publishStripView} from '../lib/sale-strip-publication.mjs';
import {nextPublicationSequence,comparePublication,publicationSequence} from '../lib/sale-publication-order.mjs';
const now=Date.now(),at=new Date(now).toISOString(),d=previewInput(now),m={dailyStatus:'updated',catalogMode:'complete',scrapsBackendOk:true,failedChecks:0};
const strip={generatedAt:at,states:{123:{appid:'123',title:'A',image:'',initial:'500',final:'100',discount:80,store:'https://store.steampowered.com/app/123/',onSale:true,checkedAt:at}}};
function fixture(){let hit=null,n=0;return {readVersionOrMissing:async()=>hit,readVersion:async()=>hit,putConditional:async(raw,expected)=>{assert.equal(expected,hit?.etag??null);hit={raw,etag:'e'+(++n)};return hit.etag}}}
assert.equal(nextPublicationSequence(null),1);assert.equal(nextPublicationSequence({metadata:{publicationSequence:4}}),5);assert.throws(()=>publicationSequence('5'),/invalid/);
for(const [publish,input] of [[publishPriceCache,d],[publishDailyView,d],[publishStripView,strip]]){
 const s=fixture();
 await publish(s,input,m,now);await publish(s,input,{...m,publicationSequence:1},now);
 assert.equal(JSON.parse((await s.readVersion()).raw).generatedAt,at);
 assert.equal((await publish(s,input,{...m,publicationSequence:1},now)).status,'unchanged');
 await publish(s,input,{...m,publicationSequence:2},now);
 await assert.rejects(()=>publish(s,input,{...m,publicationSequence:1},now),/newer/);
 await assert.rejects(()=>publish(s,input,m,now),/newer/);
 assert.equal(JSON.parse((await s.readVersion()).raw).publicationSequence,2);
}
assert.equal(comparePublication({generatedAt:at,publicationSequence:3},{generatedAt:new Date(now-1).toISOString(),publicationSequence:4}),-1);
assert.throws(()=>comparePublication({generatedAt:at,publicationSequence:3},{generatedAt:new Date(now+1).toISOString(),publicationSequence:3}),/conflict/);
console.log('A102 publication sequence PASS legacy bootstrap, same-price-generation updates, monotonic rejection, exact idempotence, time conflict');
