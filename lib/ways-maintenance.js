import {createHash,randomUUID} from 'node:crypto';
import {buildWaysCatalog,validateWaysEnvelope} from './ways-public-catalog.js';
import {bootstrapWaysCatalog,recoverWaysCatalog} from './ways-catalog-update.js';
const SCHEMA='ways-catalog-public-v1',KEY='publication/ways/v1/current.json';
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
export function catalogDigest(catalog){
 return createHash('sha256').update(JSON.stringify(canon({entries:catalog.entries,labelCatalog:catalog.labelCatalog}))).digest('hex');
}
function project(sources){return buildWaysCatalog({...sources,revision:'maintenance-preflight'})}
function inspect(hit){
 if(hit===null)return {status:'missing',revision:null,etag:null,digest:null};
 if(!hit?.etag||typeof hit.raw!=='string')throw Error('ways_maintenance_object_invalid');
 const v=JSON.parse(hit.raw);
 if(v?.schema!==SCHEMA||typeof v.revision!=='string'||!['closed','ready'].includes(v.status))throw Error('ways_maintenance_object_invalid');
 return {status:v.status,revision:v.revision,etag:hit.etag,digest:v.status==='ready'?catalogDigest(validateWaysEnvelope(v)):null};
}
export async function maintenanceStatus({storage,readSources}){
 const current=inspect(await storage.readVersionOrMissing());
 const catalog=project(await readSources());
 const sourceDigest=catalogDigest(catalog);
 return {key:KEY,current,sourceDigest,count:catalog.entries.length,labels:catalog.labelCatalog.count,bytes:Buffer.byteLength(JSON.stringify(catalog)),matches:current.digest===sourceDigest};
}
function checkManifest(m,mode){
 if(m?.schema!=='ways-maintenance-v1'||m.action!==mode||m.key!==KEY||m.project!=='wispy-recipe-34518010'||m.branch!=='br-noisy-boat-awncea92'||m.writersQuiesced!==true||typeof m.reviewedBy!=='string'||!m.reviewedBy.trim()||typeof m.evidence!=='string'||!m.evidence.trim()||!/^\w{64}$/.test(m.sourceDigest||'')||!m.expectedCurrent)throw Error('ways_maintenance_manifest_invalid');
}
export async function runWaysMaintenance({mode,storage,readSources,manifest,apply=false,revision=randomUUID()}){
 if(mode==='status')return maintenanceStatus({storage,readSources});
 if(!['bootstrap','recover'].includes(mode)||!apply)throw Error('ways_maintenance_apply_required');
 checkManifest(manifest,mode);
 const pre=await maintenanceStatus({storage,readSources});
 const e=manifest.expectedCurrent;
 if(pre.sourceDigest!==manifest.sourceDigest||pre.current.status!==e.status||pre.current.revision!==e.revision||pre.current.etag!==e.etag)throw Error('ways_maintenance_preflight_changed');
 if((mode==='bootstrap'&&pre.current.status!=='missing')||(mode==='recover'&&pre.current.status!=='closed'))throw Error('ways_maintenance_state_invalid');
 // Operator evidence is not automatically verified by this program.
 // External writer drain must be maintained through the final readback.
 const maintenance={writersQuiesced:true,evidence:manifest.evidence};
 const checkedRead=async()=>{const s=await readSources();if(catalogDigest(project(s))!==manifest.sourceDigest)throw Error('ways_maintenance_source_changed');return s};
 const deps={storage,readSources:checkedRead,maintenance,revision};
 const result=mode==='bootstrap'?await bootstrapWaysCatalog(deps):await recoverWaysCatalog({...deps,expectedOwner:{revision:e.revision,etag:e.etag}});
 const after=inspect(await storage.readVersionOrMissing());
 if(after.status!=='ready'||after.revision!==revision||after.digest!==manifest.sourceDigest)throw Error('ways_maintenance_final_mismatch');
 return {...result,current:after};
}
