// One isolated real-data transport proof, never a release artifact.
import {S3Client,PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {randomUUID} from 'node:crypto';
import {validateWaysEnvelope,parseWaysCatalog} from '../lib/ways-public-catalog.js';
import {isDeepStrictEqual} from 'node:util';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a23-real-ways-r2-20261204')throw Error('proof_scope');
const MAX=2097152;
const rev=randomUUID(),key='__infra-proof/a23/'+rev+'.json';
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const same=(a,b)=>isDeepStrictEqual(canon(a),canon(b));
let phase='source',attempted=false,created=false,etag;
const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
const ak=process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,sk=process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY;
if(!/^[a-f0-9]{32}$/i.test(account||'')||bucket!=='harf-way-publication'||!ak||!sk)throw Error('proof_storage_config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:ak,secretAccessKey:sk},maxAttempts:1});
async function run(command,consume=x=>x){const c=new AbortController(),t=setTimeout(()=>c.abort(),10000);try{return await consume(await client.send(command,{abortSignal:c.signal}))}finally{clearTimeout(t)}}
async function read(){return run(new GetObjectCommand({Bucket:bucket,Key:key}),async out=>{let size=0;const chunks=[];for await(const v of out.Body){const b=Buffer.from(v);size+=b.length;if(size>MAX){out.Body.destroy?.();throw Error('size')}chunks.push(b)}return {raw:Buffer.concat(chunks).toString('utf8'),etag:out.ETag}})}
try{
 const r=await fetch('https://ways.harf-way.com/api/games-live?includeLabels=1',{signal:AbortSignal.timeout(20000),cache:'no-store',redirect:'error'});
 if(!r.ok)throw Error('source_status');
 const raw=await r.text();if(Buffer.byteLength(raw)>MAX)throw Error('source_size');
 const live=JSON.parse(raw);
 if(live.ok!==true||live.core?.ok!==true||live.labelCatalog?.ok!==true||!Array.isArray(live.entries)||live.count!==live.entries.length||!live.count)throw Error('source_incomplete');
 phase='projection';
 const envelope=validateWaysEnvelope({schema:'ways-catalog-public-v1',revision:rev,status:'ready',generatedAt:new Date().toISOString(),entries:live.entries,labelCatalog:live.labelCatalog});
 const old=new Map(live.entries.map(e=>[e.id,e]));
 const fields=new Map();
 for(const entry of envelope.entries){const prior=old.get(entry.id);if(!prior)throw Error('id_mismatch');
 for(const k of Object.keys(entry)){
 let a=prior[k],b=entry[k];
 if(['coreId','coreMatch'].includes(k))a=a??'';
 if(['video','articleUrl','storeUrl','thumbnailUrl'].includes(k)&&a){try{a=new URL(a).href}catch{}}
 if(!same(a,b))fields.set(k,(fields.get(k)||0)+1);
 }}
 const labelsSame=same(live.labelCatalog,envelope.labelCatalog);
 console.log('WAYS_REAL_PROJECTION count='+envelope.entries.length+' labels='+envelope.labelCatalog.labels.length+' assignments='+Object.keys(envelope.labelCatalog.assignments).length+' fields='+JSON.stringify(Object.fromEntries(fields))+' labelsSame='+labelsSame);
 if(fields.size||!labelsSame)throw Error('projection_diff');
 const body=JSON.stringify(envelope);if(Buffer.byteLength(body)>MAX)throw Error('snapshot_size');
 phase='put';attempted=true;
 const result=await run(new PutObjectCommand({Bucket:bucket,Key:key,Body:body,ContentType:'application/json',CacheControl:'no-store',IfNoneMatch:'*'}));
 created=true;etag=result.ETag;if(!etag)throw Error('write_unconfirmed');
 phase='read';const hit=await read();
 if(hit.raw!==body||hit.etag!==etag)throw Error('readback_diff');
 const parsed=parseWaysCatalog(hit.raw);
 if(!same(parsed.entries.slice().sort((a,b)=>a.id.localeCompare(b.id)),envelope.entries.slice().sort((a,b)=>a.id.localeCompare(b.id)))||!same(parsed.labelCatalog,envelope.labelCatalog))throw Error('reader_diff');
 console.log('WAYS_REAL_R2_READBACK count='+parsed.count+' bytes='+Buffer.byteLength(body));
}catch(e){console.log('WAYS_REAL_R2_FAILED phase='+phase);process.exitCode=1}
finally{
 if(attempted){
  try{
   // Unique random proof key only; resolve an ambiguous write before cleanup.
   let hit;try{hit=await read()}catch(e){if(e?.name!=='NoSuchKey'||e?.$metadata?.httpStatusCode!==404)throw e;}
   if(hit){const v=JSON.parse(hit.raw);if(v.revision!==rev)throw Error('ownership_mismatch');await run(new DeleteObjectCommand({Bucket:bucket,Key:key}));}
   try{await read();throw Error('cleanup_unconfirmed')}catch(e){if(e?.name!=='NoSuchKey'||e?.$metadata?.httpStatusCode!==404)throw e;}
   console.log('WAYS_REAL_R2_CLEANUP missing=true');
  }catch{console.log('WAYS_REAL_R2_CLEANUP missing=unconfirmed key='+key);process.exitCode=1}
 }
 client.destroy();
}
