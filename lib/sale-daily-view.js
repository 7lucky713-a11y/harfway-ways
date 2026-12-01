// INFRA-001 A02: daily view proof. No database or network dependencies.
const AGE=26*3600000;
const text=v=>typeof v==='string'?v.slice(0,4000):'';
const strings=v=>Array.isArray(v)?v.filter(x=>typeof x==='string').map(text).slice(0,100):[];
const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const id=v=>/^\d{1,12}$/.test(String(v??''))?String(v):'';
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const fresh=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&now-Date.parse(v)<=AGE;
const liveUntil=(v,now)=>!v||(typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)>now);
const sources=new Set(['ways','playback','playlist','yorimichi','scrap','scraps','scrapbook','article']);
function url(v,hosts=null){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&(!hosts||hosts.includes(u.hostname))?u.href:''}catch{return ''}}
function projectRow(r){
 const articleUrl=url(r.articleUrl,['harf-way.com','www.harf-way.com']),src=strings(r.sources).filter(v=>sources.has(v.toLowerCase())),playlists=strings(r.playlists),appid=id(r.appid);
 if(!articleUrl&&!src.length&&!playlists.length)return null;
 return {id:text(r.id),appid,title:text(r.title),category:text(r.category),tags:strings(r.tags),sources:src,playlists,articleUrl,scrapUrl:url(r.scrapUrl),thumbnail:url(r.thumbnail),steamUrl:appid?'https://store.steampowered.com/app/'+appid+'/':''};
}
export function dailyView(input,now=Date.now()){
 if(!obj(input)||!Array.isArray(input.rows)||input.rows.length>1500||!obj(input.prices)||!obj(input.products)||!fresh(input.generatedAt,now))throw Error('daily_view_invalid');
 const rows=input.rows.map(projectRow).filter(Boolean),prices={},products={};
 for(const appid of new Set(rows.map(r=>r.appid).filter(Boolean))){
   const s=input.prices[appid],f=input.products[appid];
   if(obj(s)&&s.ok===true&&fresh(s.checkedAt,now)&&(!s.onSale||liveUntil(s.saleEndsAt,now))){
     const finalYen=num(s.finalYen);
     prices[appid]={appid,ok:true,priceAvailable:s.priceAvailable===true&&s.currency==='JPY'&&finalYen!==null,currency:s.currency==='JPY'?'JPY':null,finalYen,initialYen:num(s.initialYen),finalFormatted:text(s.finalFormatted),initialFormatted:text(s.initialFormatted),discountPercent:Math.min(100,num(s.discountPercent)||0),onSale:s.onSale===true,steamName:text(s.steamName),headerImage:url(s.headerImage),saleEndsAt:text(s.saleEndsAt)||null,checkedAt:s.checkedAt};
   }
   if(obj(f)&&fresh(f.checkedAt,now)&&liveUntil(f.validUntil,now)){
     const price=num(f.price),affiliateUrl=url(f.affiliateUrl,['www.awin1.com','awin1.com']),couponCode=text(f.couponCode);
     const ok=f.ok===true&&f.currency==='JPY'&&price!==null&&!!affiliateUrl&&f.inStock!==false&&(!f.priceRequiresCoupon||!!couponCode);
     products[appid]={appid,ok,currency:f.currency==='JPY'?'JPY':null,price,discountPercent:Math.min(100,num(f.discountPercent)||0),onSale:ok&&f.onSale===true,inStock:f.inStock!==false,affiliateUrl:ok?affiliateUrl:'',priceRequiresCoupon:f.priceRequiresCoupon===true,couponCode,validUntil:text(f.validUntil)||null,checkedAt:f.checkedAt,name:text(f.name)};
   }
 }
 return {ok:true,schema:'sale-watch-daily-v1',source:'daily-snapshot',updatedAt:input.generatedAt,rows,prices,products};
}
export function previewInput(now=Date.now()){
 const checkedAt=new Date(now).toISOString(),base={ok:true,priceAvailable:true,currency:'JPY',checkedAt};
 return {generatedAt:checkedAt,rows:[{id:'fixture-1',appid:'266210',title:'SAMPLE Steam sale',sources:['ways'],tags:['sample']},{id:'fixture-2',appid:'1249480',title:'SAMPLE Fanatical sale',sources:['article'],articleUrl:'https://harf-way.com/'},{id:'fixture-3',appid:'3124230',title:'SAMPLE regular price',sources:['ways']}],prices:{'266210':{...base,finalYen:100,initialYen:500,discountPercent:80,onSale:true},'1249480':{...base,finalYen:1000,onSale:false},'3124230':{...base,finalYen:900,onSale:false}},products:{'1249480':{ok:true,currency:'JPY',price:300,discountPercent:70,onSale:true,inStock:true,affiliateUrl:'https://www.awin1.com/cread.php',checkedAt}}};
}
export function previewDailyView(now=Date.now()){return {...dailyView(previewInput(now),now),preview:true};}
