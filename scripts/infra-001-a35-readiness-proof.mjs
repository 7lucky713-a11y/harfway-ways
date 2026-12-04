// One-time read-only production readiness check from isolated preview.
import {neon} from '@neondatabase/serverless';
import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {buildWaysCatalog} from '../lib/ways-public-catalog.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a35-readiness-20261204')throw Error('scope');
let client,phase='db';
try{
 const sql=neon(process.env.DATABASE_URL);
 const [a,b]=await sql.transaction([sql`SELECT set_config('ways.owner_revision','a35-read-only',true) AS token`,sql`SELECT current_setting('ways.owner_revision',true) AS token, current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,frozen,enforced,owner_revision IS NULL AND owner_etag IS NULL AS owner_empty FROM core.ways_maintenance_control WHERE id='ways-publication-v1'`]);
 if(a[0]?.token!=='a35-read-only'||b[0]?.token!=='a35-read-only'||b[0]?.project_id!=='wispy-recipe-34518010'||b[0]?.branch_id!=='br-noisy-boat-awncea92'||b[0]?.frozen!==false||b[0]?.enforced!==false||!b[0]?.owner_empty)throw Error('db_readiness');
 const next=await sql`SELECT current_setting('ways.owner_revision',true) AS token`;if(next[0]?.token==='a35-read-only')throw Error('token_leak');
 console.log('WAYS_A35_REAL_DB transaction_local=true cleared=true dormant=true');
 phase='source';const sources=await readWaysPublicationSources(sql);const catalog=buildWaysCatalog({...sources,revision:'a35-read-only'});
 console.log('WAYS_A35_SOURCE count='+catalog.entries.length+' labels='+catalog.labelCatalog.count);
 phase='r2';const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||bucket!=='harf-way-publication'||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY)throw Error('r2_config');
 client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1});
 try{const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:'publication/ways/v1/current.json'}),{abortSignal:AbortSignal.timeout(8000)});hit.Body?.destroy?.();console.log('WAYS_A35_CURRENT exists=true')}catch(e){if(e?.name==='NoSuchKey'&&e?.$metadata?.httpStatusCode===404)console.log('WAYS_A35_CURRENT exists=false');else throw e}
}catch(e){console.log('WAYS_A35_READINESS_FAILED phase='+phase+' code='+(e?.code||e?.$metadata?.httpStatusCode||'check'));process.exitCode=1}finally{client?.destroy()}
