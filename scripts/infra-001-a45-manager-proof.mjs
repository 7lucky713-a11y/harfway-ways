// One-time real manager verification; no game/showcase content edits.
import {neon} from '@neondatabase/serverless';
import {S3Client,GetObjectCommand} from '@aws-sdk/client-s3';
import {isDeepStrictEqual} from 'node:util';
import {validateWaysEnvelope,buildWaysCatalog} from '../lib/ways-public-catalog.js';
import {catalogDigest} from '../lib/ways-maintenance.js';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {readMaintenanceGuard} from '../lib/ways-maintenance-guard.js';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a45-manager-proof-20261204'||process.env.WAYS_PUBLICATION_ENABLED||process.env.WAYS_PUBLICATION_WRITES_ENABLED||!process.env.DATABASE_URL||!process.env.WAYS_EDITOR_ADMIN_KEY)throw Error('scope');
const account=process.env.SALE_PUBLICATION_R2_ACCOUNT_ID,bucket=process.env.SALE_PUBLICATION_R2_BUCKET;
if(!/^[a-f0-9]{32}$/i.test(account||'')||bucket!=='harf-way-publication'||!process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID||!process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY)throw Error('config');
const client=new S3Client({region:'auto',endpoint:'https://'+account+'.r2.cloudflarestorage.com',credentials:{accessKeyId:process.env.SALE_PUBLICATION_R2_ACCESS_KEY_ID,secretAccessKey:process.env.SALE_PUBLICATION_R2_SECRET_ACCESS_KEY},maxAttempts:1,forcePathStyle:true,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
const sql=neon(process.env.DATABASE_URL);
let phase='preflight';
async function snapshot(){
 const hit=await client.send(new GetObjectCommand({Bucket:bucket,Key:'publication/ways/v1/current.json'}),{abortSignal:AbortSignal.timeout(8000)});
 if(Number(hit.ContentLength)>2097152||!hit.ETag){hit.Body?.destroy?.();throw Error('size')}
 return {v:validateWaysEnvelope(JSON.parse(await hit.Body.transformToString())),etag:hit.ETag};
}
async function idle(){const g=await readMaintenanceGuard(sql);if(g.frozen!==false||g.enforced!==true||g.ownerRevision!==null||g.ownerETag!==null)throw Error('not_idle')}
async function state(){const rows=await sql`SELECT theme_json FROM public.showcases WHERE id='_manager_preview_state'`;if(rows.length!==1||rows[0]?.theme_json?._meta?.version!==2)throw Error('state');return rows[0].theme_json}
const publicDigest=async()=>catalogDigest(buildWaysCatalog({...await readWaysPublicationSources(sql),revision:'a45-proof'}));
try{
 await idle();const before=await snapshot();const digest=catalogDigest(before.v);if(await publicDigest()!==digest)throw Error('source_mismatch');const old=await state();
 phase='manager_request';
 const r=await fetch('https://harfway-showcase-manager-v2.vercel.app/api/state',{method:'POST',headers:{'content-type':'application/json','x-showcase-admin-key':process.env.WAYS_EDITOR_ADMIN_KEY},body:JSON.stringify({action:'verify-publication'}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(55000)});
 const b=await r.json();
 console.log('WAYS_A45_MANAGER_RESPONSE '+JSON.stringify({http:r.status,ok:b.ok,publication:b.waysPublication?.status}));
 if(!r.ok||b.ok!==true||b.waysPublication?.status!=='published')throw Error('manager_failed');
 phase='verify';
 await idle();const after=await snapshot();const next=await state();
 const withoutMeta=v=>Object.fromEntries(Object.entries(v).filter(([k])=>k!=='_meta'));
 const unchanged=isDeepStrictEqual(withoutMeta(old),withoutMeta(next));
 if(!unchanged||next._meta?.waysPublicationOwner?.revision!==b.waysPublication.revision||after.v.revision!==b.waysPublication.revision||after.v.revision===before.v.revision||after.etag===before.etag||catalogDigest(after.v)!==digest||await publicDigest()!==digest)throw Error('verification_mismatch');
 console.log('WAYS_A45_MANAGER_LIVE PASS contentUnchanged=true receipt=true digestSame=true ownerEmpty=true count='+after.v.entries.length+' labels='+after.v.labelCatalog.count+' revision='+after.v.revision);
}catch(e){console.log('WAYS_A45_MANAGER_LIVE FAILED phase='+phase+' code='+(e?.name||'Error'));process.exitCode=1}
finally{client.destroy()}
