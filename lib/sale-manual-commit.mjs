import {nextPublicationSequence} from './sale-publication-order.mjs';
export async function commitManualReconciliation(sql,{previousBody,previousMetadata,owner,result,ownersVerified}){
 if(ownersVerified!==true||typeof previousBody!=='string'||!previousMetadata||!owner||typeof owner.etag!=='string'||!owner.etag||owner.etag.length>512||!/^[-a-f0-9]{36}$/.test(owner.revision||'')||previousMetadata.saleSourceRevision!==owner.revision||previousMetadata.saleSourceDirty!==true||result?.status!=='candidate_only'||result.revision!==owner.revision)throw Error('manual_commit_precondition');
 if(['manualDirtyIds','waysDirtyIds','scrapDirtyIds'].some(k=>previousMetadata[k]!==undefined&&(!Array.isArray(previousMetadata[k])||previousMetadata[k].length)))throw Error('manual_commit_other_dirty');
 const old=JSON.parse(previousBody);
 if(old?.version!==1||!old.daily||result.daily?.generatedAt!==old.daily.generatedAt||!Array.isArray(result.daily?.rows)||!result.daily.prices||!result.daily.products||!result.states||typeof result.states!=='object'||Array.isArray(result.states))throw Error('manual_commit_invalid');
 const next={...old,daily:result.daily,states:result.states};
 const meta={...previousMetadata,publicationSequence:nextPublicationSequence({metadata:previousMetadata}),saleSourceDirty:false,publicationRevision:owner.revision,publicationKind:'manual',publicationOwnerETag:owner.etag};
 delete meta.saleStagedRevision;
 const updated=await sql`
 UPDATE core.contents SET body_text=${JSON.stringify(next)},metadata=${JSON.stringify(meta)}::jsonb,updated_at=now()
 WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
 AND body_text=${previousBody} AND metadata=${JSON.stringify(previousMetadata)}::jsonb
 AND metadata->>'saleSourceRevision'=${owner.revision} AND metadata->'saleSourceDirty'='true'::jsonb
 RETURNING id
 `;
 if(!Array.isArray(updated)||updated.length!==1)throw Error('manual_commit_conflict');
 return {committed:true,revision:owner.revision,kind:'manual',snapshot:next,metadata:meta,daily:next.daily,states:next.states};
}
