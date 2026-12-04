// One-time guarded shadow activation. Run only after both production writers are verified. Do not merge or redeploy.
import postgres from 'postgres';
import {S3Client,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {randomUUID} from 'node:crypto';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {buildWaysCatalog,validateWaysEnvelope} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a44-shadow-retry-20261204'||process.env.WAYS_PUBLICATION_ENABLED||process.env.WAYS_PUBLICATION_WRITES_ENABLED||process.env.WAYS_EDITOR_URL||process.env.HARFWAY_CORE_API_URL)throw Error('a44_scope');
const bucket=process.env.SALE_PUBLICATION_R2_BUCKET,account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,key='publication/ways/v1/current.json';
if(bucket!=='harf-way-publication'||!(/^[a-f0-9]{32}$/i.test(account||''))||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY||!process.env.DATABASE_URL)throw Error('a44_config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1});
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:8,idle_timeout:5});
let phase='absent',activated=false;
async function get(){
 const signal=AbortSignal.timeout(5000);
 try{const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:signal});
 if(Number(hit.ContentLength)>2097152){hit.Body?.destroy?.();throw Error('size')}
 return {raw:await hit.Body.transformToString(),etag:hit.ETag}
 }catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)return null;throw e}
}
try{
 const first=await get();if(!first?.etag)throw Error('a44_current_missing');
 const firstEnvelope=validateWaysEnvelope(JSON.parse(first.raw));
 if(firstEnvelope.revision!=='a42-89f41973-4e36-4ce9-8341-23c8bace89eb')throw Error('a44_current_revision');
 phase='callback';
 const auth=await fetch('https://ways.harf-way.com/api/ways-publication-owner',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({phase:'check'}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 const health=await auth.json();
 if(!auth.ok||health.ok!==true||health.identity!==true||health.frozen!==false||health.enforced!==false||health.ownerEmpty!==true||health.writerConfigured!==true)throw Error('a44_callback_unready');
 phase='lock';
 const report=await sql.begin(async tx=>{
  await tx`SET LOCAL lock_timeout='2s'`;
  await tx`SET LOCAL statement_timeout='8s'`;
  await tx`SET LOCAL idle_in_transaction_session_timeout='15s'`;
  const id=await tx`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id`;
  if(id[0]?.project_id!=='wispy-recipe-34518010'||id[0]?.branch_id!=='br-noisy-boat-awncea92')throw Error('a44_identity');
  await tx`LOCK TABLE core.games,core.game_tags,core.game_refs,core.contents,public.showcases IN SHARE ROW EXCLUSIVE MODE`;
  const c=await tx`SELECT frozen,enforced,owner_revision,owner_etag FROM core.ways_maintenance_control WHERE id='ways-publication-v1' FOR UPDATE`;
  if(c.length!==1||c[0].frozen!==false||c[0].enforced!==false||c[0].owner_revision!==null||c[0].owner_etag!==null)throw Error('a44_control');
  phase='snapshot';
  const sources=await readWaysPublicationSources(tx);
  const v=validateWaysEnvelope(buildWaysCatalog({...sources,revision:'a44-'+randomUUID()}));
  if(!v.entries.length)throw Error('a44_empty');
  const raw=JSON.stringify(v);if(Buffer.byteLength(raw)>2097152)throw Error('a44_size');
  phase='compare';
  const current=await get();if(current?.raw!==first.raw||current.etag!==first.etag)throw Error('a44_current_changed');
  const sourceDigest=catalogDigest(v),refresh=catalogDigest(firstEnvelope)!==sourceDigest;
  let expectedRaw=first.raw,expectedETag=first.etag,revision=firstEnvelope.revision;
  if(refresh){
   phase='conditional_refresh';
   const put=await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',IfMatch:first.etag}),{abortSignal:AbortSignal.timeout(5000)});
   if(!put.ETag)throw Error('a44_etag');expectedRaw=raw;expectedETag=put.ETag;revision=v.revision;
  }
  phase='readback';const hit=await get();if(hit?.raw!==expectedRaw||hit.etag!==expectedETag)throw Error('a44_readback');
  phase='enable';const changed=await tx`UPDATE core.ways_maintenance_control SET enforced=true,changed_at=now() WHERE id='ways-publication-v1' AND NOT frozen AND NOT enforced AND owner_revision IS NULL AND owner_etag IS NULL RETURNING enforced`;
  if(changed.length!==1||changed[0].enforced!==true)throw Error('a44_enable');
  return {count:v.entries.length,labels:v.labelCatalog.count,bytes:Buffer.byteLength(expectedRaw),revision,digest:sourceDigest,refreshed:refresh};
 });
 activated=true;
 console.log('WAYS_A44_SHADOW_ACTIVATED '+JSON.stringify(report)+' locksReleased=true');
 phase='noop';
 const gameId='infra-a44-nonexistent-'+randomUUID();
 const exists=await sql`SELECT EXISTS(SELECT 1 FROM core.games WHERE id=${gameId}) AS present`;if(exists[0]?.present!==false)throw Error('a44_id_exists');
 const r=await fetch('https://ways.harf-way.com/api/archive-update-store',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({gameId,storeUrl:''}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(55000)});
 const body=await r.json();
 console.log('WAYS_A44_NOOP_RESPONSE '+JSON.stringify({http:r.status,error:body.error,publication:body.waysPublication?.status}));
 if(r.status!==404||body.error!=='game_not_found'||body.waysPublication?.status!=='published')throw Error('a44_noop_failed');
 phase='verify';
 const hit=await get();const final=validateWaysEnvelope(JSON.parse(hit.raw));
 const source=buildWaysCatalog({...await readWaysPublicationSources(sql),revision:'a44-verify'});
 const control=await sql`SELECT frozen,enforced,owner_revision,owner_etag FROM core.ways_maintenance_control WHERE id='ways-publication-v1'`;
 if(final.revision!==body.waysPublication.revision||final.revision===report.revision||catalogDigest(final)!==report.digest||catalogDigest(source)!==report.digest||control[0]?.frozen!==false||control[0]?.enforced!==true||control[0]?.owner_revision!==null||control[0]?.owner_etag!==null)throw Error('a44_verify_failed');
 console.log('WAYS_A44_LIVE_NOOP PASS count='+final.entries.length+' labels='+final.labelCatalog.count+' digestSame=true ownerEmpty=true revision='+final.revision);

}catch(e){
 console.log('WAYS_A44_SHADOW_FAILED phase='+phase+' code='+(e?.code||e?.$metadata?.httpStatusCode||e?.message||'check'));
 if(activated){
  try{
   const rows=await sql.begin(async tx=>{await tx`SET LOCAL lock_timeout='3s'`;await tx`SET LOCAL statement_timeout='8s'`;return tx`UPDATE core.ways_maintenance_control SET enforced=false,changed_at=now() WHERE id='ways-publication-v1' AND enforced AND NOT frozen AND owner_revision IS NULL AND owner_etag IS NULL AND current_setting('neon.project_id',true)='wispy-recipe-34518010' AND current_setting('neon.branch_id',true)='br-noisy-boat-awncea92' RETURNING enforced`});
   console.log('WAYS_A44_ROLLBACK '+(rows.length===1&&rows[0].enforced===false?'dormant':'not_confirmed'));
  }catch{console.log('WAYS_A44_ROLLBACK not_confirmed')}
 }
 process.exitCode=1;
}
finally{client.destroy();await sql.end({timeout:1})}
