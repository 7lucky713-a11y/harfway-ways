import {S3Client,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
const KEY='publication/ways/v1/current.json',MAX=2*1024*1024;
export function createWaysPublicationStorage(){
 if(process.env.VERCEL_ENV!=='production'||process.env.WAYS_PUBLICATION_ENABLED!=='1')throw Error('ways_publication_storage_disabled');
 const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,accessKeyId=process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey=process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!accessKeyId||!secretAccessKey||bucket!=='harf-way-publication')throw Error('ways_publication_storage_unconfigured');
 const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId,secretAccessKey},maxAttempts:1});
 async function run(command,consume){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  try{return await consume(await client.send(command,{abortSignal:ctrl.signal}))}finally{clearTimeout(timer)}
 }
 return {
  async readVersion(){return run(new GetObjectCommand({Bucket:bucket,Key:KEY}),async out=>{
   if(!out.Body||!out.ETag||Number(out.ContentLength)>MAX){out.Body?.destroy?.();throw Error('ways_publication_object_invalid')}
   let size=0;const chunks=[];
   for await(const part of out.Body){const b=Buffer.from(part);size+=b.length;if(size>MAX){out.Body.destroy?.();throw Error('ways_publication_size')}chunks.push(b)}
   return {raw:Buffer.concat(chunks).toString('utf8'),etag:out.ETag};
  })},
  async readVersionOrMissing(){try{return await this.readVersion()}catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)return null;throw e}},
  async putConditional(raw,expectedETag){
   if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX||!(expectedETag===null||typeof expectedETag==='string'&&expectedETag))throw Error('ways_publication_precondition');
   return run(new PutObjectCommand({Bucket:bucket,Key:KEY,Body:raw,ContentType:'application/json; charset=utf-8',CacheControl:'no-store',...(expectedETag===null?{IfNoneMatch:'*'}:{IfMatch:expectedETag})}),async out=>{if(!out.ETag)throw Error('ways_publication_write_unconfirmed');return out.ETag});
  }
 };
}
