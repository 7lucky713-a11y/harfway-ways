// One-time recovery of exact observed abandoned current object. Reader and writer inactive. Do not merge or redeploy.
import postgres from 'postgres';
import {S3Client,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {randomUUID} from 'node:crypto';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {buildWaysCatalog,validateWaysEnvelope} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a42-recover-current-20261204'||process.env.WAYS_PUBLICATION_ENABLED||process.env.WAYS_PUBLICATION_WRITES_ENABLED||process.env.WAYS_EDITOR_URL||process.env.HARFWAY_CORE_API_URL)throw Error('a42_scope');
const bucket=process.env.SALE_PUBLICATION_R2_BUCKET,account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,key='publication/ways/v1/current.json';
if(bucket!=='harf-way-publication'||!(/^[a-f0-9]{32}$/i.test(account||''))||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY||!process.env.DATABASE_URL)throw Error('a42_config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1});
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:false,connect_timeout:8,idle_timeout:5});
let phase='absent';
async function get(){
 const signal=AbortSignal.timeout(5000);
 try{const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:signal});
 if(Number(hit.ContentLength)>2097152){hit.Body?.destroy?.();throw Error('size')}
 return {raw:await hit.Body.transformToString(),etag:hit.ETag}
 }catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)return null;throw e}
}
try{
 const first=await get();if(!first?.etag)throw Error('a42_current_missing');
 const obj=JSON.parse(first.raw);
 if(obj.schema!=='ways-catalog-public-v1'||obj.status!=='closed'||obj.revision!=='8cda001a-30a3-47fd-8f7d-a5e6b5ae2719')throw Error('a42_current_unexpected');
 const auth=await fetch('https://ways.harf-way.com/api/ways-publication-owner',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({phase:'check'}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 const health=await auth.json();if(!auth.ok||health.ok!==true||health.identity!==true||health.enforced!==false||health.frozen!==false||health.ownerEmpty!==true)throw Error('a42_not_dormant');
 phase='lock';
 const report=await sql.begin(async tx=>{
  await tx`SET LOCAL lock_timeout='2s'`;
  await tx`SET LOCAL statement_timeout='8s'`;
  await tx`SET LOCAL idle_in_transaction_session_timeout='15s'`;
  const id=await tx`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id`;
  if(id[0]?.project_id!=='wispy-recipe-34518010'||id[0]?.branch_id!=='br-noisy-boat-awncea92')throw Error('a42_identity');
  await tx`LOCK TABLE core.games,core.game_tags,core.game_refs,core.contents,public.showcases IN SHARE ROW EXCLUSIVE MODE`;
  const c=await tx`SELECT frozen,enforced,owner_revision,owner_etag FROM core.ways_maintenance_control WHERE id='ways-publication-v1' FOR UPDATE`;
  if(c.length!==1||c[0].frozen!==false||c[0].enforced!==false||c[0].owner_revision!==null||c[0].owner_etag!==null)throw Error('a42_control');
  phase='snapshot';
  const sources=await readWaysPublicationSources(tx);
  const v=validateWaysEnvelope(buildWaysCatalog({...sources,revision:'a42-'+randomUUID()}));
  if(!v.entries.length)throw Error('a42_empty');
  const raw=JSON.stringify(v);if(Buffer.byteLength(raw)>2097152)throw Error('a42_size');
  phase='conditional_recovery';
  const old=await get();if(old?.etag!==first.etag||old.raw!==first.raw)throw Error('a42_current_changed');
  const put=await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',IfMatch:first.etag}),{abortSignal:AbortSignal.timeout(5000)});
  if(!put.ETag)throw Error('a42_etag');
  phase='readback';
  const hit=await get();if(hit?.raw!==raw||hit.etag!==put.ETag)throw Error('a42_readback');
  await tx`SELECT 1`;
  return {count:v.entries.length,labels:v.labelCatalog.count,bytes:Buffer.byteLength(raw),revision:v.revision,digest:catalogDigest(v)};
 });
 console.log('WAYS_A42_RECOVERED '+JSON.stringify(report)+' locksReleased=true');
}catch(e){console.log('WAYS_A42_RECOVERY_FAILED phase='+phase+' code='+(e?.code||e?.$metadata?.httpStatusCode||'check'));process.exitCode=1}
finally{client.destroy();await sql.end({timeout:1})}
