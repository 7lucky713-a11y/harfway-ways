import {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {assertWriterMode} from '../lib/ways-release-mode.js';
const KEY='publication/ways/v1/current.json',MAX=2*1024*1024;
// R2 conditional writes are never blindly repeated. Read-back resolves only
// a demonstrably committed write; otherwise fail closed and require recovery.
export function transientR2Error(e){
 const status=Number(e?.$metadata?.httpStatusCode)||0;
 return status===408||status===429||status>=500||['AbortError','TimeoutError','RequestTimeout','NetworkingError'].includes(e?.name)||['ECONNRESET','ETIMEDOUT','EPIPE','EAI_AGAIN'].includes(e?.code);
}
export async function retryR2Read(read){
 try{return await read(8000)}catch(e){if(!transientR2Error(e))throw e;return read(5000)}
}
export async function reconcileR2Put({write,read,raw,expectedETag}){
 try{return await write()}catch(e){
  if(!transientR2Error(e)&&e?.message!=='ways_publication_write_unconfirmed')throw e;
  let hit;try{hit=await read()}catch{throw e}
  if(hit?.raw===raw&&typeof hit.etag==='string'&&hit.etag&&hit.etag!==expectedETag)return hit.etag;
  throw e;
 }
}

function createStorage(key,env,proof=false,transport='default'){
 const account=env.SALE_PUBLICATION_R2_ACCOUNT_ID,accessKeyId=env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey=env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY,bucket=env.SALE_PUBLICATION_R2_BUCKET;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!accessKeyId||!secretAccessKey||bucket!=='harf-way-publication')throw Error('ways_publication_storage_unconfigured');
 const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},maxAttempts:1,...(transport==='path'?{forcePathStyle:true,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'}:{})});
 async function run(command,consume,timeout=8000){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
  try{return await consume(await client.send(command,{abortSignal:ctrl.signal}))}catch(e){console.warn('[ways-r2]',command.constructor.name,e?.name||'Error',Number(e?.$metadata?.httpStatusCode)||0);throw e}finally{clearTimeout(timer)}
 }
 return {
  close(){client.destroy()},
  ...(proof?{async cleanupProof(){await run(new DeleteObjectCommand({Bucket:bucket,Key:key}),async()=>null)}}:{}),
  async readVersion(){return retryR2Read(timeout=>run(new GetObjectCommand({Bucket:bucket,Key:key}),async out=>{
   if(!out.Body||!out.ETag||Number(out.ContentLength)>MAX){out.Body?.destroy?.();throw Error('ways_publication_object_invalid')}
   let size=0;const chunks=[];
   for await(const part of out.Body){const b=Buffer.from(part);size+=b.length;if(size>MAX){out.Body.destroy?.();throw Error('ways_publication_size')}chunks.push(b)}
   return {raw:Buffer.concat(chunks).toString('utf8'),etag:out.ETag};
  },timeout))},
  async readVersionOrMissing(){try{return await this.readVersion()}catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)return null;throw e}},
  async putConditional(raw,expectedETag){
   if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX||!(expectedETag===null||typeof expectedETag==='string'&&expectedETag))throw Error('ways_publication_precondition');
   return reconcileR2Put({raw,expectedETag,read:()=>this.readVersion(),write:()=>run(new PutObjectCommand({Bucket:bucket,Key:key,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',...(expectedETag===null?{IfNoneMatch:'*'}:{IfMatch:expectedETag})}),async out=>{if(!out.ETag)throw Error('ways_publication_write_unconfirmed');return out.ETag})});
  }
 };
}

export function createWaysPublicationStorage(){assertWriterMode();return createStorage(KEY,process.env,false,'path')}
export function createWaysMaintenanceStorage(env=process.env){
 if(env.VERCEL||env.VERCEL_ENV||env.CI||env.WAYS_MAINTENANCE_ENABLE!=='1')throw Error('ways_maintenance_offline_only');
 return createStorage(KEY,env);
}
// Isolated proof namespace, never the current catalog. Branch guard prevents
// accidental use in a production deployment or ordinary preview.
export function createWaysProofStorage(revision,env=process.env){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a31-r2-proof-20261204'||typeof revision!=='string'||!/^a31-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(revision))throw Error('ways_proof_scope');
 return createStorage('__infra-proof/a31/'+revision+'.json',env,true);
}

export function createWaysRuntimeProbeStorage({revision,transport='default'}){
 if(process.env.VERCEL_ENV!=='production'||!['default','path'].includes(transport))throw Error('ways_runtime_probe_scope');
 if(revision===undefined)return createStorage(KEY,process.env,false,transport);
 if(!/^a41-[0-9a-f-]{36}$/.test(revision))throw Error('ways_runtime_probe_scope');
 return createStorage('__infra-proof/a41/'+revision+'.json',process.env,true,transport);
}

// Separate daily price-only cache. No WAYS or SALE catalog current-key mutation.
export function createDailyPriceCacheStorage(){
 if(process.env.VERCEL_ENV!=='production')throw Error('price_cache_production_only');
 return createStorage('publication/sale-prices/v1/current.json',process.env,false,'path');
}

export function createDailyPriceCacheReader(){const s=createDailyPriceCacheStorage();return {readVersion:()=>s.readVersion(),close:()=>s.close()}}

export function createDailySaleViewStorage(){if(process.env.VERCEL_ENV!=='production')throw Error('daily_sale_view_production_only');return createStorage('publication/sale-daily-view/v1/current.json',process.env,false,'path')}

export function createDailySaleStripStorage(){if(process.env.VERCEL_ENV!=='production')throw Error('daily_sale_strip_production_only');return createStorage('publication/sale-strip/v1/current.json',process.env,false,'path')}

export function createStripSeedStorage(env=process.env){if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a101-strip-seed-20261205')throw Error('strip_seed_scope');const s=createStorage('publication/sale-strip/v1/current.json',env,false,'path');return {readVersion:()=>s.readVersion(),readVersionOrMissing:()=>s.readVersionOrMissing(),putConditional:(raw,expected)=>{if(expected!==null)throw Error('strip_seed_create_only');return s.putConditional(raw,null)},close:()=>s.close()}}
