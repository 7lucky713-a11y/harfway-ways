// Recovery is deliberately not exposed as a public route or automatic retry.
import {createHash} from 'node:crypto';
import {inspectPublication,projectPublication,encodePublication,parsePublication} from './sale-publication.js';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const kinds=new Set(['daily','manual','editor','scraps']);
const validTag=t=>typeof t==='string'&&t.length>0&&t.length<=512;
export function inspectRecovery({object,snapshot,now=Date.now()}){
 if(object===null)return {status:'hold',reason:'explicit_bootstrap_required'};
 if(!validTag(object?.etag))return {status:'hold',reason:'etag_invalid'};
 let env;try{env=inspectPublication(object.raw)}catch{return {status:'hold',reason:'object_invalid'};}
 const m=snapshot?.metadata||{};
 if(m.publicationRevision!==env.revision||!kinds.has(m.publicationKind))return {status:'hold',reason:'commit_not_confirmed',revision:env.revision};
 let raw;try{raw=encodePublication(projectPublication(snapshot,env.revision,now));parsePublication(raw,now)}catch{return {status:'hold',reason:'source_pending_or_expired',revision:env.revision};}
 const plan={revision:env.revision,kind:m.publicationKind,etag:object.etag,sourceDigest:sha(raw)};
 if(env.status==='ready')return object.raw===raw?{status:'already_published',...plan}:{status:'hold',reason:'ready_body_mismatch',revision:env.revision};
 return {status:'candidate',...plan};
}
// Caller must independently verify all owners are stopped and in-flight work
// drained. A caller boolean is not evidence of quiescence; no live caller exists.
export async function recoverCommittedPublication({storage,readCommitted,approved,verifyQuiescence,clock=Date.now}){
 if(approved?.status!=='candidate'||typeof verifyQuiescence!=='function'||typeof readCommitted!=='function')throw Error('recovery_approval_required');
 if(await verifyQuiescence()!==true)throw Error('recovery_owners_not_quiescent');
 const object=await storage.readVersionOrMissing(),snapshot=await readCommitted(),now=clock();
 const plan=inspectRecovery({object,snapshot,now});
 if(plan.status!=='candidate'||['revision','kind','etag','sourceDigest'].some(k=>plan[k]!==approved[k]))throw Error('recovery_plan_changed');
 const raw=encodePublication(projectPublication(snapshot,plan.revision,now));
 // No rebase, retry, blind takeover, source write, or provider call.
 const etag=await storage.putConditional(raw,plan.etag);
 if(!validTag(etag))throw Error('recovery_write_unconfirmed');
 const hit=await storage.readVersion();
 if(hit.raw!==raw||hit.etag!==etag)throw Error('recovery_readback_mismatch');
 parsePublication(hit.raw,clock());
 return {status:'recovered',revision:plan.revision};
}
