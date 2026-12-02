import {S3Client,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {inspectPublication,parsePublication} from '../lib/sale-publication.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a11-cleanup-20261202')throw Error('cleanup_wrong_environment');
const bucket=process.env.SALE_PUBLICATION_R2_BUCKET,accountId=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,accessKeyId=process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey=process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY;
if(bucket!=='harf-way-publication'||!/^[a-f0-9]{32}$/i.test(accountId||'')||!accessKeyId||!secretAccessKey)throw Error('cleanup_config_invalid');
const key='__infra-proof/a11/sale-20261202-1f34b5a3.json',client=new S3Client({region:'auto',endpoint:'https://'+accountId+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},maxAttempts:1});
async function run(cmd,fn=x=>x){const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);try{return await fn(await client.send(cmd,{abortSignal:c.signal}))}finally{clearTimeout(t)}}
async function get(){return run(new GetObjectCommand({Bucket:bucket,Key:key}),async o=>{if(!o.Body||!o.ETag||!(Number(o.ContentLength)<=16384)){o.Body?.destroy?.();throw Error('cleanup_object_invalid')}const chunks=[];let n=0;for await(const v of o.Body){const b=Buffer.from(v);n+=b.length;if(n>16384){o.Body.destroy?.();throw Error('cleanup_limit')}chunks.push(b)}return {raw:Buffer.concat(chunks).toString('utf8'),etag:o.ETag}})}
const missing=e=>e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404;
try{
 const before=await get();const env=inspectPublication(before.raw);
 const view=parsePublication(before.raw,Date.parse(env.daily?.generatedAt));
 if(env.status!=='ready'||view.rows.length!==3||view.rows.map(r=>r.id).join(',')!=='fixture-1,fixture-2,fixture-3'||view.prices['266210']?.finalYen!==100||view.products['1249480']?.price!==300)throw Error('cleanup_identity_mismatch');
 console.log('SALE_CLEANUP_PASS fixture_identity');
 await run(new DeleteObjectCommand({Bucket:bucket,Key:key,IfMatch:before.etag}));console.log('SALE_CLEANUP_PASS delete');
 try{await get();throw Error('cleanup_still_exists')}catch(e){if(!missing(e))throw e}
 console.log('SALE_CLEANUP_PASS confirmed_missing');
 console.log('SALE_CLEANUP_SUMMARY passed=3/3');
}catch(e){console.log('SALE_CLEANUP_FAIL status='+String(Number(e?.$metadata?.httpStatusCode)||0));process.exitCode=1}finally{client.destroy()}
