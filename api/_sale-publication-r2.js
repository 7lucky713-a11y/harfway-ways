// Separate explicitly scoped credentials; never use weekly draft or media credentials.
import { S3Client,GetObjectCommand,PutObjectCommand } from '@aws-sdk/client-s3';
import { PUBLICATION_MAX_BYTES } from '../lib/sale-publication.js';
const KEYS=Object.freeze({sale:'publication/sale-watch/v1/current.json',ways:'publication/ways/v1/current.json'});
export function createPublicationStorage(surface='sale'){
 const KEY=Object.hasOwn(KEYS,surface)?KEYS[surface]:null;
 if(!KEY)throw Error('publication_surface_invalid');
 if(process.env.VERCEL_ENV!=='production'||(surface==='sale'?process.env.SALE_PUBLICATION_ENABLED:process.env.WAYS_PUBLICATION_ENABLED)!=='1')throw Error('publication_storage_disabled');
 return storageForKey(KEY);
}
// Dedicated proof branch only; no route accepts a user-controlled object key.
export function createSaleProofStorage(){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a11-sale-r2-20261202')throw Error('proof_environment_invalid');
 return storageForKey('__infra-proof/a11/sale-20261202-1f34b5a3.json');
}
function storageForKey(KEY){
 const accountId=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,accessKeyId=process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,
 secretAccessKey=process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
 if(!/^[a-f0-9]{32}$/i.test(accountId||'')||!accessKeyId||!secretAccessKey||bucket!=='harf-way-publication')throw Error('publication_storage_not_configured');
 const client=new S3Client({region:'auto',endpoint:'https://'+accountId+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},maxAttempts:1});
 async function run(command,consume){
   const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);
   try{return await consume(await client.send(command,{abortSignal:c.signal}),c.signal)}finally{clearTimeout(t)}
 }
 return {
   async readVersion(){
     return run(new GetObjectCommand({Bucket:bucket,Key:KEY}),async out=>{
       if(!out.Body||!out.ETag||Number(out.ContentLength)>PUBLICATION_MAX_BYTES){out.Body?.destroy?.();throw Error('publication_object_invalid');}
       const chunks=[];let size=0;
       for await(const part of out.Body){const b=Buffer.from(part);size+=b.length;if(size>PUBLICATION_MAX_BYTES){out.Body.destroy?.();throw Error('publication_size_limit');}chunks.push(b);}
       return {raw:Buffer.concat(chunks).toString('utf8'),etag:out.ETag};
     });
   },
   // Only an explicit object-missing error permits bootstrap. Permission,
   // bucket-not-found, timeout and unknown 404 must remain hard failures.
   async readVersionOrMissing(){
     try{return await this.readVersion();}
     catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)return null;throw e;}
   },
   // Not exposed through a public route. Call only after a verified publication protocol.
   async putConditional(raw,expectedETag){
     if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>PUBLICATION_MAX_BYTES||!(expectedETag===null||typeof expectedETag==='string'&&expectedETag))throw Error('publication_write_precondition');
     return run(new PutObjectCommand({Bucket:bucket,Key:KEY,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',
       ...(expectedETag===null?{IfNoneMatch:'*'}:{IfMatch:expectedETag})}),async out=>{if(!out.ETag)throw Error('publication_write_unconfirmed');return out.ETag;});
   }
 };
}
