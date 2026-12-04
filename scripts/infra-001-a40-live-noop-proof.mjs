// One-time actual production no-op owner cycle. Never merge or redeploy.
import {neon} from '@neondatabase/serverless';
import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3';
import {randomUUID} from 'node:crypto';
import {validateWaysEnvelope,buildWaysCatalog} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {readMaintenanceGuard} from '../lib/ways-maintenance-guard.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a40-live-noop-proof-20261204'||process.env.WAYS_PUBLICATION_ENABLED||process.env.WAYS_PUBLICATION_WRITES_ENABLED||process.env.WAYS_EDITOR_URL||process.env.HARFWAY_CORE_API_URL)throw Error('scope');
const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,bucket=process.env.SALE_PUBLICATION_R2_BUCKET,key='publication/ways/v1/current.json';
if(bucket!=='harf-way-publication'||!(/^[a-f0-9]{32}$/i.test(account||''))||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY||!process.env.DATABASE_URL||!process.env.WAYS_EDITOR_ADMIN_KEY)throw Error('config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1});
const sql=neon(process.env.DATABASE_URL);
let phase='preflight';
async function snapshot(){
 const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(5000)});
 if(Number(hit.ContentLength)>2097152||!hit.ETag){hit.Body?.destroy?.();throw Error('size')}
 return {v:validateWaysEnvelope(JSON.parse(await hit.Body.transformToString())),etag:hit.ETag};
}
async function idle(){const g=await readMaintenanceGuard(sql);if(g.frozen!==false||g.enforced!==true||g.ownerRevision!==null||g.ownerETag!==null)throw Error('not_idle')}
async function sourceDigest(){return catalogDigest(buildWaysCatalog({...await readWaysPublicationSources(sql),revision:'a40-proof'}))}
try{
 await idle();
 const before=await snapshot();
 const digest=catalogDigest(before.v);if(await sourceDigest()!==digest)throw Error('source_mismatch');
 const gameId='infra-a40-nonexistent-'+randomUUID();
 const exists=await sql`SELECT EXISTS(SELECT 1 FROM core.games WHERE id=${gameId}) AS present`;if(exists[0]?.present!==false)throw Error('id_exists');
 phase='noop';
 const r=await fetch('https://ways.harf-way.com/api/archive-update-store',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({gameId,storeUrl:''}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
 const b=await r.json();if(r.status!==404||b.error!=='game_not_found'||b.waysPublication?.status!=='published')throw Error('noop_failed');
 phase='verify';
 await idle();
 const after=await snapshot();
 if(after.v.revision!==b.waysPublication.revision||after.v.revision===before.v.revision||after.etag===before.etag||catalogDigest(after.v)!==digest||await sourceDigest()!==digest)throw Error('proof_mismatch');
 const check=await sql`SELECT EXISTS(SELECT 1 FROM core.games WHERE id=${gameId}) AS present`;if(check[0]?.present!==false)throw Error('unexpected_row');
 console.log('WAYS_A40_LIVE_NOOP PASS http=404 expectedNotFound=true publication=published revisionChanged=true digestSame=true ownerEmpty=true sourceUnchanged=true count='+after.v.entries.length+' labels='+after.v.labelCatalog.count+' revision='+after.v.revision);
}catch(e){console.log('WAYS_A40_LIVE_NOOP FAILED phase='+phase+' code='+(e?.code||e?.message||'check'));process.exitCode=1}
finally{client.destroy()}
