import {neon} from '@neondatabase/serverless';
import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {buildWaysCatalog,validateWaysEnvelope} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
// Authenticated bounded runtime diagnostics, no current-key writes.
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a41-runtime-probe-20261204'||!process.env.WAYS_EDITOR_ADMIN_KEY)throw Error('scope');

// Direct build-side read is independent of production function networking.
const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
if(!/^[a-f0-9]{32}$/i.test(account||'')||bucket!=='harf-way-publication'||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY)throw Error('config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1});
try{
 const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:'publication/ways/v1/current.json'}),{abortSignal:AbortSignal.timeout(8000)});
 if(Number(hit.ContentLength)>2097152||!hit.ETag){hit.Body?.destroy?.();throw Error('size')}
 const obj=JSON.parse(await hit.Body.transformToString());
 const sql=neon(process.env.DATABASE_URL);
 const source=buildWaysCatalog({...await readWaysPublicationSources(sql),revision:'a41-check'});
 const digest=obj.status==='ready'?catalogDigest(validateWaysEnvelope(obj)):null;
 console.log('WAYS_A41_BUILD_READ '+JSON.stringify({status:obj.status,revision:obj.revision,count:obj.entries?.length,sourceCount:source.entries.length,digestMatch:digest===catalogDigest(source)}));
}catch(e){console.log('WAYS_A41_BUILD_READ_FAILED '+(e?.name||'Error'))}
finally{client.destroy()}

for(const transport of ['default','path']){
 try{
 const r=await fetch('https://ways.harf-way.com/api/ways-publication-owner',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({phase:'storage-check',transport,write:true}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(55000)});
 const b=await r.json();
 console.log('WAYS_A41_RUNTIME '+JSON.stringify({transport,http:r.status,ok:b.ok,operations:b.operations,current:b.current,failedPhase:b.failedPhase,cleanup:b.cleanup}));
 }catch(e){console.log('WAYS_A41_RUNTIME '+JSON.stringify({transport,error:e?.name||'Error'}))}
}
