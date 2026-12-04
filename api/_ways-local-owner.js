import {waysWriterActive,updatePublishedWays} from './_ways-publication.js';
import {ownerSql} from './_ways-db-owner.js';
export async function verifyLocalWaysDb(sql){
 const rows=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id`;
 if(rows.length!==1||rows[0].project_id!=='wispy-recipe-34518010'||rows[0].branch_id!=='br-noisy-boat-awncea92')throw Error('ways_local_owner_identity');
}
export async function runLocalOwner({enabled,verify,update,work}){
 if(!enabled)return {mutation:await work(),publication:{status:'disabled'}};
 await verify();
 return update(work);
}
export async function localWaysOwner(sql,work){
 return runLocalOwner({enabled:await waysWriterActive(),verify:()=>verifyLocalWaysDb(sql),update:updatePublishedWays,work:owner=>work(ownerSql(sql,owner))});
}
export async function archivePublicationReply(sql,res,work,run=localWaysOwner){
 const result=await run(sql,scopedSql=>work((status,body)=>({status,body}),scopedSql));
 const {status,body}=result.mutation;
 if(result.publication.status==='disabled')return res.status(status).json(body);
 if(result.publication.status!=='published')return res.status(503).json({...body,ok:false,sourceResult:body.ok===true?'committed':'not_confirmed',error:'ways_publication_unconfirmed',waysPublication:result.publication});
 return res.status(status).json({...body,waysPublication:result.publication});
}
