import {randomUUID} from 'node:crypto';
import {S3Client,GetObjectCommand,PutObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
const EXPECTED_BRANCH='preview/infra-001-a10-r2-connection-20261202';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!==EXPECTED_BRANCH)throw Error('R2_PROOF_WRONG_ENVIRONMENT');
const accountId=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,accessKeyId=process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey=process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
const config={accountPresent:!!accountId,accountFormat:/^[a-f0-9]{32}$/i.test(accountId||''),accountEndpointFormat:/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com\/?$/i.test(accountId||''),accountTrimFormat:/^[a-f0-9]{32}$/i.test((accountId||'').trim()),accessKeyPresent:!!accessKeyId,secretPresent:!!secretAccessKey,bucketPresent:!!bucket,bucketMatch:bucket==='harf-way-publication',bucketTrimMatch:(bucket||'').trim()==='harf-way-publication'};
console.log('R2_PROOF_CONFIG '+JSON.stringify({...config,accessKeyFormat:/^[a-f0-9]{32}$/i.test(accessKeyId||''),secretFormat:/^[a-f0-9]{64}$/i.test(secretAccessKey||''),accessKeySameAsAccount:accessKeyId===accountId,accessKeyWhitespace:accessKeyId!==accessKeyId?.trim(),secretWhitespace:secretAccessKey!==secretAccessKey?.trim()}));
if(!config.accountFormat||!config.accessKeyPresent||!config.secretPresent||!config.bucketMatch)throw Error('R2_PROOF_CONFIG_INVALID');
const key='__infra-proof/a10/'+randomUUID()+'.json';
const client=new S3Client({region:'auto',endpoint:'https://'+accountId+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},maxAttempts:1});
const a=JSON.stringify({synthetic:true,version:1}),b=JSON.stringify({synthetic:true,version:2});
const results=[];let stage='initial',attempted=false,cleanup=false;
function pass(name){results.push(name);console.log('R2_PROOF_PASS '+name)}
function requireTrue(v){if(!v)throw Error('assertion_failed')}
async function run(cmd,consume=x=>x){const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);try{return await consume(await client.send(cmd,{abortSignal:c.signal}))}finally{clearTimeout(t)}}
async function read(){return run(new GetObjectCommand({Bucket:bucket,Key:key}),async out=>{requireTrue(out.Body&&out.ETag&&Number(out.ContentLength)<=1024);const chunks=[];let n=0;for await(const chunk of out.Body){const p=Buffer.from(chunk);n+=p.length;if(n>1024){out.Body.destroy?.();throw Error('size_limit')}chunks.push(p)}return {raw:Buffer.concat(chunks).toString('utf8'),etag:out.ETag}})}
async function put(raw,etag){return run(new PutObjectCommand({Bucket:bucket,Key:key,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',...(etag===null?{IfNoneMatch:'*'}:{IfMatch:etag})}),out=>{requireTrue(out.ETag);return out.ETag})}
async function rejected(fn,predicate){try{await fn()}catch(e){if(predicate(e))return;throw e}throw Error('unexpected_success')}
const missing=e=>e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404;
const precondition=e=>e?.$metadata?.httpStatusCode===412;
try{
 stage='missing';await rejected(read,missing);pass(stage);
 stage='create';attempted=true;const e1=await put(a,null);pass(stage);
 stage='readback1';let r=await read();requireTrue(r.raw===a&&r.etag===e1);pass(stage);
 stage='duplicate_create';await rejected(()=>put(b,null),precondition);pass(stage);
 stage='wrong_etag';await rejected(()=>put(b,'"00000000000000000000000000000000"'),precondition);pass(stage);
 stage='unchanged';r=await read();requireTrue(r.raw===a&&r.etag===e1);pass(stage);
 stage='correct_etag';const e2=await put(b,e1);requireTrue(e2!==e1);pass(stage);
 stage='readback2';r=await read();requireTrue(r.raw===b&&r.etag===e2);pass(stage);
 stage='stale_etag';await rejected(()=>put(a,e1),precondition);pass(stage);
 stage='unchanged2';r=await read();requireTrue(r.raw===b&&r.etag===e2);pass(stage);
}catch(e){const known=['InvalidArgument','InvalidAccessKeyId','SignatureDoesNotMatch','AccessDenied','InvalidToken','ExpiredToken','NoSuchBucket','NoSuchKey','InvalidRequest','AuthorizationHeaderMalformed','InvalidBucketName','BadRequest','PermanentRedirect','NotImplemented','UnknownError','AbortError'];const name=known.includes(e?.name)?e.name:'other';const msg=String(e?.message||'');console.log('R2_PROOF_FAIL '+stage+' status='+String(Number(e?.$metadata?.httpStatusCode)||0)+' code='+name+' hints='+JSON.stringify({accessKey:/access.key|credential/i.test(msg),signature:/signature/i.test(msg),account:/account/i.test(msg),jurisdiction:/jurisdiction|region/i.test(msg),authorization:/authorization/i.test(msg),checksum:/checksum/i.test(msg),securityToken:/security.token|session.token/i.test(msg),bucket:/bucket/i.test(msg)}));process.exitCode=1}
finally{
 if(attempted){try{await run(new DeleteObjectCommand({Bucket:bucket,Key:key}));pass('delete');await rejected(read,missing);pass('cleanup_confirmed');cleanup=true}catch(e){console.log('R2_PROOF_CLEANUP_FAILED key='+key+' status='+String(Number(e?.$metadata?.httpStatusCode)||0));process.exitCode=1}}
 client.destroy();
}
console.log('R2_PROOF_SUMMARY passed='+results.length+'/12 cleanup='+cleanup);
if(results.length!==12||!cleanup)process.exitCode=1;
