export async function reserveManagerSale(sql,e,owner){
 const previous=e.snapshot.metadata,meta={...previous,saleSourceRevision:owner.revision,saleSourceDirty:true,managerSaleRevision:owner.revision,managerSaleETag:owner.etag,managerSaleClaimed:false};
 const rows=await sql`UPDATE core.contents SET metadata=${JSON.stringify(meta)}::jsonb WHERE id='runtime-sale-watch-live-v1' AND source='sale-watch' AND content_type='sale_snapshot' AND status='active' AND body_text=${e.body} AND metadata=${JSON.stringify(previous)}::jsonb RETURNING id`;
 if(rows.length!==1)throw Error('manager_sale_reserve_conflict');
}
export async function claimManagerSale(sql,e,owner){
 const previous=e.snapshot.metadata;if(previous.managerSaleClaimed!==false||previous.managerSaleRevision!==owner.revision||previous.managerSaleETag!==owner.etag)throw Error('manager_sale_claim_conflict');
 const rows=await sql`UPDATE core.contents SET metadata=metadata||jsonb_build_object('managerSaleClaimed',true) WHERE id='runtime-sale-watch-live-v1' AND source='sale-watch' AND content_type='sale_snapshot' AND status='active' AND body_text=${e.body} AND metadata=${JSON.stringify(previous)}::jsonb RETURNING id`;
 if(rows.length!==1)throw Error('manager_sale_claim_conflict');
}
