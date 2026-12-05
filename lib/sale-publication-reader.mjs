import {dailyView} from './sale-daily-view.js';
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const fresh=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&now-Date.parse(v)<=26*3600000;
const text=v=>typeof v==='string'?v.slice(0,4000):'';
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
export function projectSaleStrip(snapshot,now=Date.now()){
 if(!obj(snapshot?.states)||Object.keys(snapshot.states).length>600||!fresh(snapshot.generatedAt,now))throw Error('sale_strip_invalid');
 const items=Object.values(snapshot.states).filter(r=>obj(r)&&r.onSale===true&&/^\d{1,12}$/.test(String(r.appid))&&fresh(r.checkedAt,now)).map(r=>({appid:String(r.appid),title:text(r.title),image:url(r.image),initial:text(r.initial),final:text(r.final),discount:typeof r.discount==='number'&&Number.isFinite(r.discount)?Math.max(0,Math.min(100,r.discount)):0,store:'https://store.steampowered.com/app/'+r.appid+'/',onSale:true,checkedAt:r.checkedAt}));
 return {generatedAt:snapshot.generatedAt,items:items.sort((a,b)=>a.title.localeCompare(b.title,'ja'))};
}
export function parseSalePublication(raw,now=Date.now()){
 if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>2*1024*1024)throw Error('sale_publication_invalid');
 const p=JSON.parse(raw);
 if(p?.schema!=='sale-publication-v1'||p.status!=='ready'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(p.revision||'')||!obj(p.strip)||!Array.isArray(p.strip.items)||p.strip.items.length>600||!fresh(p.strip.generatedAt,now))throw Error('sale_publication_not_ready');
 const states={};
 for(const item of p.strip.items){if(!obj(item)||!/^\d{1,12}$/.test(String(item.appid))||Object.hasOwn(states,item.appid)||item.onSale!==true)throw Error('sale_strip_invalid');states[item.appid]=item;}
 return {daily:dailyView(p.daily,now),strip:projectSaleStrip({generatedAt:p.strip.generatedAt,states},now)};
}
export async function readSalePublication(read,now=Date.now()){const hit=await read();if(typeof hit?.etag!=='string'||!hit.etag)throw Error('sale_publication_unconfirmed');return parseSalePublication(hit.raw,now)}
