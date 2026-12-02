// INFRA-001 A02: daily writer candidate. Pure functions, no network.
import { dailyView, previewInput } from './sale-daily-view.js';
const allowedSources=new Set(['ways','playback','playlist','yorimichi','scrap','scraps','scrapbook']);
// Salvager 'reviewed' means the imported article's review is complete, not a private draft.
// Keep the historic article scope, but accept only HTTPS public-site URLs without credentials.
export function publicArticleUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['harf-way.com','www.harf-way.com'].includes(u.hostname)&&!u.port&&!u.searchParams.has('preview')&&!u.searchParams.has('preview_id')&&u.pathname!=='/wp-admin/'&&!u.pathname.startsWith('/wp-admin/')?u.href:''}catch{return ''}
}
const appid=v=>/^\d{1,12}$/.test(String(v??''))?String(v):'';
export function eligibleRows(rows){
 if(!Array.isArray(rows)||rows.length>1500)throw Error('catalog_invalid');
 return rows.flatMap(row=>{
  if(!row||typeof row!=='object')throw Error('row_invalid');
  const articleUrl=['published','reviewed'].includes(row.salvagedArticle?.status)?publicArticleUrl(row.articleUrl):'';
  const articleOk=Boolean(articleUrl);
  const sources=(Array.isArray(row.sources)?row.sources:[]).filter(s=>allowedSources.has(String(s).toLowerCase())||(s==='article'&&articleOk));
  if(!sources.length&&!articleUrl&&!(row.playlists||[]).length)return [];
  return [{...row,appid:appid(row.appid),sources,articleUrl}];
 });
}
// Explicit daily job only; one lookup per distinct unresolved article, no retries.
// Incomplete lookup stops the new daily view; legacy reader may keep the previous version.
export async function resolveDailyCatalog(catalog,lookup,{limit=40,concurrency=4,deadline=Date.now()+20000}={}){
 if(!catalog?.ok||catalog.summary?.catalogComplete!==true||catalog.summary?.scrapsBackendOk!==true)throw Error('catalog_incomplete');
 const rows=eligibleRows(catalog.rows),urls=[...new Set(rows.filter(r=>!r.appid&&r.articleUrl).map(r=>r.articleUrl))];
 if(urls.length>limit)throw Error('article_lookup_limit');
 let cursor=0;const found=new Map();
 async function worker(){while(cursor<urls.length){if(Date.now()>=deadline)throw Error('article_lookup_deadline');const url=urls[cursor++],hit=await lookup(url,deadline);if(!hit?.ok)throw Error('article_lookup_failed');found.set(url,appid(hit.appid));}}
 // Wait for all started workers; never leave background requests after returning.
 const settled=await Promise.allSettled(Array.from({length:Math.min(concurrency,urls.length)},worker));
 if(settled.some(r=>r.status==='rejected'))throw Error('article_lookup_incomplete');
 return {...catalog,rows:rows.map(r=>{const id=r.appid||found.get(r.articleUrl)||'';return {...r,appid:id,steamUrl:id?'https://store.steampowered.com/app/'+id+'/':''}})};
}
export function prepareDaily({catalog,steamResult,fanResult,now=Date.now()}){
 if(!catalog?.ok||catalog.summary?.scrapsBackendOk!==true||catalog.summary?.catalogComplete!==true)throw Error('catalog_incomplete');
 const rows=eligibleRows(catalog.rows),ids=[...new Set(rows.map(r=>r.appid).filter(Boolean))];
 if(!ids.length||ids.length>600)throw Error('catalog_size');
 const prices={},products={};
 for(const id of ids){
   const s=steamResult.get(id),f=fanResult.products?.[id];
   if(!s?.ok || !Number.isFinite(s.fetchedAt))throw Error('daily_steam_incomplete');
   prices[id]={...s,checkedAt:new Date(s.fetchedAt).toISOString()};
   if(f&&fanResult.ok)products[id]=f;
 }
 if(!Object.keys(prices).length)throw Error('steam_all_failed');
 if(!fanResult.ok)throw Error('fanatical_incomplete');
 const view=dailyView({rows,prices,products,generatedAt:new Date(now).toISOString()},now);
 return {generatedAt:view.updatedAt,rows:view.rows,prices:view.prices,products:view.products};
}
export function readDaily(snapshot,now=Date.now()){
 if(!snapshot?.daily)throw Error('daily_snapshot_not_ready');
 if(snapshot.metadata?.waysDirtyIds!==undefined&&(!Array.isArray(snapshot.metadata.waysDirtyIds)||snapshot.metadata.waysDirtyIds.length))throw Error('daily_snapshot_ways_dirty');
 if(snapshot.metadata?.manualDirtyIds!==undefined&&(!Array.isArray(snapshot.metadata.manualDirtyIds)||snapshot.metadata.manualDirtyIds.length))throw Error('daily_snapshot_manual_dirty');
 return dailyView(snapshot.daily,now);
}
export function proofSnapshot(now=Date.now()){
 const i=previewInput(now),rows=i.rows.map(r=>({...r,salvagedArticle:r.articleUrl?{status:'published'}:null}));
 const prices=new Map(Object.entries(i.prices).map(([id,p])=>[id,{...p,fetchedAt:now}]));
 const daily=prepareDaily({catalog:{ok:true,rows,summary:{scrapsBackendOk:true,catalogComplete:true}},steamResult:prices,fanResult:{ok:true,products:i.products},now});
 return {version:1,states:{},generatedAt:daily.generatedAt,daily};
}
