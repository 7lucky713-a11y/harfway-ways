// Read-only proof, never a release candidate. Output aggregate results only.
import {neon} from '@neondatabase/serverless';
import {readWaysPublicationSources} from '../api/_ways-publication-source.js';
import {buildWaysCatalog,validateWaysEnvelope} from '../lib/ways-public-catalog.js';
import {isDeepStrictEqual} from 'node:util';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a29-live-read-proof-20261204')throw Error('proof_scope');
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const same=(a,b)=>isDeepStrictEqual(canon(a),canon(b));
let phase='init';
try{
 phase='editor';
 const key=process.env.WAYS_EDITOR_ADMIN_KEY;
 if(!key)throw Error('missing_key');
 const er=await fetch('https://harfway-playback-editor.vercel.app/api/proxy?target=state',{headers:{'x-showcase-admin-key':key,accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!er.ok){console.log('WAYS_A29_EDITOR auth='+er.status);throw Error('editor_read')}
 const editor=(await er.json()).state;
 if(editor?._meta?.version!==2||!Array.isArray(editor.games))throw Error('editor_state');
 const eligible=editor.games.filter(g=>g.status==='published'&&(g.video||g.video_url));
 console.log('WAYS_A29_EDITOR auth=200 version=2 published='+eligible.length);
 phase='live';
 const r=await fetch('https://ways.harf-way.com/api/games-live?includeLabels=1',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('live');
 const live=await r.json();
 if(live.ok!==true||live.core?.ok!==true||live.labelCatalog?.ok!==true||!Array.isArray(live.entries)||live.count!==live.entries.length)throw Error('live_shape');
 const envelope=validateWaysEnvelope({schema:'ways-catalog-public-v1',revision:'a29-proof',status:'ready',generatedAt:new Date().toISOString(),entries:live.entries,labelCatalog:live.labelCatalog});
 const old=new Map(live.entries.map(e=>[e.id,e]));const diffs={};
 for(const e of envelope.entries){const prior=old.get(e.id);if(!prior)throw Error('missing_id');for(const k of Object.keys(e)){let a=prior[k];if(['coreId','coreMatch'].includes(k))a=a??'';if(['video','articleUrl','storeUrl','thumbnailUrl'].includes(k)&&a){try{a=new URL(a).href}catch{}}if(!same(a,e[k]))diffs[k]=(diffs[k]||0)+1}}
 const editorIdsSame=same(eligible.map(e=>e.id).sort(),live.entries.map(e=>e.id).sort());
 const labelsSame=same(live.labelCatalog,envelope.labelCatalog);
 console.log('WAYS_A29_NATIVE count='+envelope.entries.length+' editorIdsSame='+editorIdsSame+' fields='+JSON.stringify(diffs)+' labelsSame='+labelsSame);
 if(Object.keys(diffs).length||!labelsSame||!editorIdsSame)throw Error('public_diff');
 phase='db_identity';
 const url=process.env.DATABASE_URL;
 if(!url){console.log('WAYS_A29_DB identity=unconfigured');process.exit(0)}
 const sql=neon(url);
 const rows=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id`;
 const matched=rows.length===1&&rows[0].project_id==='wispy-recipe-34518010'&&rows[0].branch_id==='br-noisy-boat-awncea92';
 console.log('WAYS_A29_DB identity='+ (matched?'production_match':'different_or_unknown'));
 if(!matched)process.exit(0);
 phase='source';
 const sources=await readWaysPublicationSources(sql);
 const editorSame=same(editor.games,sources.editorGames);
 const direct=buildWaysCatalog({...sources,revision:'a29-proof'});
 const byId=v=>v.entries.slice().sort((a,b)=>a.id.localeCompare(b.id));
 const entriesSame=same(byId(direct),byId(envelope)),directLabelsSame=same(direct.labelCatalog,envelope.labelCatalog);
 console.log('WAYS_A29_DIRECT count='+direct.entries.length+' editorSame='+editorSame+' entriesSame='+entriesSame+' labelsSame='+directLabelsSame);
 if(!editorSame||!entriesSame||!directLabelsSame)throw Error('source_diff');
}catch{console.log('WAYS_A29_PROOF_FAILED phase='+phase);process.exitCode=1}
