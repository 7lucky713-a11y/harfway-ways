import {nextPublicationSequence} from './sale-publication-order.mjs';
const complete=m=>m?.dailyStatus==='updated'&&m.catalogMode==='complete'&&m.scrapsBackendOk===true&&m.failedChecks===0;
export function validArticleBase(e,revision,now=Date.now()){
 const s=e?.snapshot,m=s?.metadata,t=Date.parse(s?.daily?.generatedAt);
 return typeof e?.body==='string'&&complete(m)&&m.saleSourceRevision===revision&&m.saleSourceDirty===true&&m.manualInheritedDirty!==true&&Number.isFinite(t)&&t<=now&&now-t<=26*3600000&&['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].every(k=>m[k]===undefined||Array.isArray(m[k])&&!m[k].length);
}
export async function finishArticleLease(sql,revision){
 const rows=await sql`UPDATE core.contents SET metadata=metadata||jsonb_build_object('manualSaleFinishedRevision',${revision}::text) WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' AND metadata->>'saleSourceRevision'=${revision} AND metadata->'saleSourceDirty'='true'::jsonb RETURNING id`;
 return rows.length===1;
}
export async function commitArticleDelta(sql,e,revision,result,now=Date.now()){
 if(!validArticleBase(e,revision,now)||result?.status!=='candidate_only'||result.revision!==revision||result.daily?.generatedAt!==e.snapshot.daily.generatedAt||!Array.isArray(result.daily?.rows)||!result.daily.prices||!result.daily.products||!result.states)throw Error('article_commit_precondition');
 const old=JSON.parse(e.body),m=e.snapshot.metadata;
 const meta={...m,saleSourceDirty:false};
 for(const key of ['manualSaleStartedAt','manualSaleFinishedRevision','manualInheritedDirty'])delete meta[key];
 if(result.plan.changed.length===0&&result.steamRequested.length===0&&result.fanRequested.length===0){
  const rows=await sql`UPDATE core.contents SET metadata=${JSON.stringify(meta)}::jsonb WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' AND body_text=${e.body} AND metadata=${JSON.stringify(m)}::jsonb RETURNING id`;
  if(rows.length!==1)throw Error('article_commit_conflict');return {committed:true,kind:'unchanged',revision};
 }
 const snapshot={...old,daily:result.daily,states:result.states};
 Object.assign(meta,{publicationSequence:nextPublicationSequence({metadata:m}),publicationRevision:revision,publicationKind:'manual',dailyRows:result.daily.rows.length,dailySteamCount:Object.keys(result.daily.prices).length,dailyFanaticalCount:Object.keys(result.daily.products).length,knownStates:Object.keys(result.states).length,manualSteamRequested:result.steamRequested.length,manualFanRequested:result.fanRequested.length});
 const rows=await sql`UPDATE core.contents SET body_text=${JSON.stringify(snapshot)},metadata=${JSON.stringify(meta)}::jsonb,updated_at=now() WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' AND body_text=${e.body} AND metadata=${JSON.stringify(m)}::jsonb RETURNING id`;
 if(rows.length!==1)throw Error('article_commit_conflict');
 return {committed:true,kind:'manual',revision,snapshot,metadata:meta};
}
