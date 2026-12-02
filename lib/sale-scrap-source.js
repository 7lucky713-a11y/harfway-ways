// Strict contract observed from scraps-recovery. An HTTP 200 alone proves nothing.
// No network or storage here. Missing IDs are NOT proof of intentional deletion.
const idOk=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=500;
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function validateScrapsEnvelope(value){
 const {items,weeks,totalScraps,totalWeeks}=value||{};
 if(!Array.isArray(items)||!Array.isArray(weeks)||!count(totalScraps)||!count(totalWeeks)||
   items.length!==totalScraps||weeks.length!==totalWeeks||!items.length||items.length>1500||!weeks.length||weeks.length>1500)throw Error('scraps_envelope_invalid');
 const declared=new Map(),actual=new Map(),ids=new Set();
 for(const w of weeks){
   if(!idOk(w?.slug)||!count(w.count)||declared.has(w.slug))throw Error('scraps_week_invalid');
   declared.set(w.slug,w.count);
 }
 for(const row of items){
   if(!idOk(row?.id)||ids.has(row.id)||!idOk(row.weekSlug)||!declared.has(row.weekSlug)||
      typeof row.title!=='string'||!row.title.trim()||typeof row.store!=='string')throw Error('scraps_item_invalid');
   ids.add(row.id);actual.set(row.weekSlug,(actual.get(row.weekSlug)||0)+1);
 }
 for(const [week,n] of declared)if((actual.get(week)||0)!==n)throw Error('scraps_week_count_mismatch');
 return items;
}
export function validateScrapIndex(index){
 if(!Array.isArray(index)||index.length>1500)throw Error('scrap_index_invalid');
 const seen=new Set();
 for(const r of index){
   if(!idOk(r?.id)||!r.id.startsWith('scrap:')||!idOk(r.rowId)||typeof r.appid!=='string'||!/^(?:\d{1,12})?$/.test(r.appid)||
      typeof r.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(r.fingerprint)||typeof r.ambiguous!=='boolean'||seen.has(r.id))throw Error('scrap_index_invalid');
   seen.add(r.id);
 }
 return index;
}
export function planScrapSourceChanges(previous,next){
 validateScrapIndex(next);
 if(previous===undefined||previous===null)return {bootstrap:true,added:[],changed:[],missing:[],affected:[],ambiguous:false};
 validateScrapIndex(previous);
 const old=new Map(previous.map(r=>[r.id,r])),now=new Map(next.map(r=>[r.id,r]));
 const added=[],changed=[],missing=[],affected=new Set();let ambiguous=false;
 for(const r of next){
   const a=old.get(r.id);
   if(!a){added.push(r.id);affected.add(r.rowId);ambiguous||=r.ambiguous;}
   else if(a.fingerprint!==r.fingerprint||a.rowId!==r.rowId||a.appid!==r.appid||a.ambiguous!==r.ambiguous){
     changed.push(r.id);affected.add(a.rowId);affected.add(r.rowId);ambiguous||=a.ambiguous||r.ambiguous;
   }
 }
 for(const r of previous)if(!now.has(r.id)){missing.push(r.id);affected.add(r.rowId);ambiguous||=r.ambiguous;}
 return {bootstrap:false,added,changed,missing,affected:[...affected],ambiguous};
}
// Deletions need a separate authoritative owner event. A smaller feed is held,
// including when the smaller feed is internally count-consistent.
export function assertScrapContinuity(previous,next){
 const p=planScrapSourceChanges(previous,next);
 if(p.missing.length)throw Error('scraps_unconfirmed_disappearance');
 if(next.some(r=>r.ambiguous))throw Error('scraps_ambiguous_identity');
 return p;
}

// Match by an authoritative Steam ID before considering a title. A title
// alone must never attach one known Steam product to another known product.
const normTitle=v=>String(v||'').trim().toLocaleLowerCase('ja-JP').replace(/[\s\u3000]+/g,' ');
export function selectScrapMergeTarget(rows,scrap){
 const app=String(scrap.appid||''),title=normTitle(scrap.title);
 const appMatches=app?rows.filter(r=>String(r.appid||'')===app):[];
 if(appMatches.length===1)return {target:appMatches[0],ambiguous:false};
 if(appMatches.length>1)return {target:null,ambiguous:true};
 const titleMatches=title?rows.filter(r=>normTitle(r.title)===title):[];
 // If the scrap has an ID, only an ID-less title match is compatible here.
 // If the scrap has no ID, a unique title may be used as before.
 const compatible=titleMatches.filter(r=>!app||!r.appid);
 return {target:compatible.length===1?compatible[0]:null,ambiguous:compatible.length>1};
}
