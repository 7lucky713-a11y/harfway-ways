import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {priceTimeValid} from '../lib/sale-daily-browser.js';
const src=await readFile('public/ways-sale-badges.js','utf8');
const source=src.replace(/\}\)\(\);\s*$/,'globalThis.proof={loadDaily,dailyDeal,enqueue,flush,validTime};})();');
assert.notEqual(src,source);
const now=Date.now(),at=new Date(now-1000).toISOString(),end=new Date(now+60000).toISOString();
const s={ok:true,priceAvailable:true,currency:'JPY',onSale:true,finalYen:500,discountPercent:50,checkedAt:at,saleEndsAt:end};
const f={ok:true,currency:'JPY',onSale:true,inStock:true,price:300,discountPercent:70,affiliateUrl:'https://www.awin1.com/cread.php',priceRequiresCoupon:true,couponCode:'TEST',validUntil:end,checkedAt:at};
const fixture={ok:true,schema:'sale-watch-daily-v1',updatedAt:at,rows:[],prices:{'1':s,'2':s,'3':{...s,saleEndsAt:'bad'}},products:{'1':f,'2':{...f,priceRequiresCoupon:true,couponCode:''}}};
function make(response){
 const calls=[],ctx={document:{documentElement:{dataset:{waysSaleDaily:'1'}},readyState:'loading',addEventListener(){}},requestAnimationFrame(){},fetch:async(url)=>{calls.push(url);return response}};
 vm.runInNewContext(source,ctx);return {p:ctx.proof,calls};
}
let {p,calls}=make({ok:true,json:async()=>fixture});
p.enqueue('1');p.enqueue('2');await p.loadDaily();await p.flush();assert.deepEqual(calls,['/api/sales-daily-reader']);
assert.equal(p.dailyDeal('1',now).store,'Fanatical');assert.equal(p.dailyDeal('1',now).coupon,'TEST');assert.equal(p.dailyDeal('2',now).store,'Steam');assert.equal(p.dailyDeal('3',now),null);assert.equal(p.dailyDeal('99',now),null);assert.equal(p.dailyDeal('1',now+27*3600000),null);
for(const t of [at,'bad',null,new Date(now+10000).toISOString()])for(const e of [end,'bad',null,new Date(now-10000).toISOString()])assert.equal(p.validTime(at,t,e,now),priceTimeValid(at,t,e,now));
for(const response of [{ok:false},{ok:true,json:async()=>({...fixture,updatedAt:'bad'})}]){
 ({p,calls}=make(response));p.enqueue('1');await p.loadDaily();p.enqueue('2');await p.flush();assert.deepEqual(calls,['/api/sales-daily-reader']);assert.equal(p.dailyDeal('1'),null);
}
const page=await readFile('src/pages/index.astro','utf8');assert.ok(page.includes("process.env.SALE_DAILY_PAGE_ENABLED==='1'"));assert.ok(page.includes('/ways-sale-badges.js?v=a54'));
console.log('WAYS_A54_DAILY_BADGE PASS one_request=1 no_fallback=2 price_coupon_expiry=6 shared_time=16');
