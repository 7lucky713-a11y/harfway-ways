// Catalog-only refresh. No provider, database or storage dependency.
import {eligibleRows} from './sale-daily-generator.js';
import {dailyView} from './sale-daily-view.js';

export function reconcileDailyCatalog({previous,catalog,now=Date.now()}){
  // Caller must independently establish a complete authoritative catalog and
  // fence concurrent source writes. This function is not a publication lock.
  if(catalog?.ok!==true||catalog.summary?.catalogComplete!==true||catalog.summary?.scrapsBackendOk!==true)throw Error('catalog_incomplete');
  const old=dailyView(previous,now);
  const rows=eligibleRows(catalog.rows);
  if(rows.some(r=>typeof r.id!=='string'||!r.id.trim()||r.id.length>4000)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('catalog_identity_invalid');
  const ids=new Set(rows.map(r=>r.appid).filter(Boolean));
  if(ids.size>600)throw Error('catalog_size');
  // Price reuse is by explicit Steam identity only. Never infer a new appid
  // from a title or retain a stale article-derived identity on manual refresh.
  const next=dailyView({generatedAt:old.updatedAt,rows,prices:old.prices,products:old.products},now);
  return {generatedAt:old.updatedAt,rows:next.rows,prices:next.prices,products:next.products};
}
