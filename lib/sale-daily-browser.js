// One fixed endpoint, no live-provider fallback. Local expiry checks do not fetch.
const fresh=(v,now)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=now&&now-Date.parse(v)<=26*3600000;
export function priceTimeValid(updatedAt,checkedAt,endsAt,now=Date.now()){
 return fresh(updatedAt,now)&&fresh(checkedAt,now)&&(!endsAt||typeof endsAt==='string'&&Number.isFinite(Date.parse(endsAt))&&Date.parse(endsAt)>now);
}
export async function fetchDailySale(send=fetch,now){
 const r=await send('/api/sales-daily-reader',{cache:'no-store'});
 if(!r.ok)throw Error('daily_reader_unavailable');
 const data=await r.json();
 now=now??Date.now();
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 if(data?.ok!==true||data.schema!=='sale-watch-daily-v1'||!fresh(data.updatedAt,now)||!Array.isArray(data.rows)||data.rows.length>1500||!obj(data.prices)||!obj(data.products))throw Error('daily_reader_invalid');
 return data;
}
