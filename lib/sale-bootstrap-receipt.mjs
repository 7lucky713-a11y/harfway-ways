import {sourcePending} from './sale-source-fence.js';
export async function commitBootstrapReceipt(sql,{previousBody,previousMetadata,revision,ownerETag,verified}){
 if(verified!==true||typeof previousBody!=='string'||!previousMetadata||sourcePending(previousMetadata)||!/^[-a-f0-9]{36}$/.test(revision||'')||typeof ownerETag!=='string'||!ownerETag||ownerETag.length>512)throw Error('bootstrap_commit_gate');
 const metadata={...previousMetadata,saleSourceRevision:revision,saleSourceDirty:false,publicationRevision:revision,publicationOwnerETag:ownerETag,publicationKind:'bootstrap'};
 const rows=await sql`UPDATE core.contents SET metadata=${JSON.stringify(metadata)}::jsonb WHERE id='runtime-sale-watch-live-v1' AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' AND body_text=${previousBody} AND metadata=${JSON.stringify(previousMetadata)}::jsonb RETURNING id`;
 if(rows.length!==1)throw Error('bootstrap_commit_conflict');
}
