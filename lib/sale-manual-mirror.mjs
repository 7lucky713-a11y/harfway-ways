// Manual mutation mirror adapter: only a confirmed DB receipt may be sent.
export async function mirrorCommittedDelta(receipt,mirror,{verified,startedAt,clock=Date.now}={}){
 if(verified!==true||receipt?.committed!==true||receipt.kind!=='manual'||receipt.metadata?.saleSourceDirty!==false||receipt.metadata?.publicationRevision!==receipt.revision||!Number.isSafeInteger(receipt.metadata.publicationSequence)||receipt.metadata.publicationSequence<1||!receipt.snapshot?.daily||!receipt.snapshot?.states)throw Error('manual_mirror_receipt_required');
 if(!Number.isFinite(startedAt)||clock()-startedAt>210000)throw Error('manual_mirror_budget');
 const out=await mirror(receipt.snapshot,receipt.metadata,startedAt);
 if(['price','dailyView','strip'].some(k=>!['saved','unchanged'].includes(out?.[k]?.status))){const e=Error('manual_mirror_unconfirmed');e.sourceResult='committed';throw e}
 return {status:'published',sequence:receipt.metadata.publicationSequence,mirrors:out};
}
