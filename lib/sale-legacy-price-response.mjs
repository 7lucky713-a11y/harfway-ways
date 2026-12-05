import {dailyView} from './sale-daily-view.js';
import {parsePriceCache} from './sale-price-cache.mjs';
export function legacyPriceResponse(raw,appids,kind,now=Date.now()){
 if(!['steam','fanatical'].includes(kind)||!Array.isArray(appids)||appids.length>(kind==='steam'?8:100))throw Error('legacy_price_scope');
 const p=parsePriceCache(raw,now);
 const v=dailyView({generatedAt:p.generatedAt,rows:p.ids.map(appid=>({id:appid,appid,sources:['ways']})),prices:p.prices,products:p.products},now);
 const common={ok:true,country:'JP',currency:'JPY',updatedAt:p.generatedAt,source:'daily-r2-price-cache',appids};
 if(kind==='steam'){
  const prices=Object.fromEntries(appids.map(id=>[id,Object.hasOwn(v.prices,id)?{...v.prices[id],cached:true,fetchedAt:Date.parse(v.prices[id].checkedAt),source:'daily-r2-price-cache'}:{appid:id,ok:false,error:'daily_price_missing'}]));
  return {...common,forced:false,incomplete:Object.values(prices).some(x=>!x.ok||!x.priceAvailable),prices};
 }
 const products=Object.fromEntries(appids.filter(id=>Object.hasOwn(v.products,id)).map(id=>[id,v.products[id]]));
 return {...common,matched:Object.keys(products).length,products};
}
