import {runEditorialUpdate} from './editorial-publication-update.js';
import {fixtureEditorialPublication,parseEditorialPublication,buildEditorialPublication} from './editorial-publication.js';
import {notePublicSlug,notePublicPath,wordPublicPath} from './game-public-seo.js';
import {decodeEditorialSources} from '../api/_editorial-publication-source.js';
export async function proofEditorialUpdate(){
 const now=Date.now(),clock=()=>now,raw=fixtureEditorialPublication(now),v=JSON.parse(raw),checks=[];
 const source={notes:v.notes,words:v.words,settings:v.settings,complete:{notes:true,words:true,settings:true}};
 function fixture({disabled=false,failClose=false,failWrite=false,failRead=false,failOpen=false,withdraw=false}={}){
  let value={raw,etag:'e0'},i=0;const calls=[];
  const storage={readVersionOrMissing:async()=>{calls.push('get');return {...value}},readVersion:async()=>{calls.push('verify');return {...value}},putConditional:async(body,etag)=>{const status=JSON.parse(body).status;calls.push(status);if(etag!==value.etag||status==='closed'&&failClose||status==='ready'&&failOpen)throw Error('conflict');value={raw:body,etag:'e'+(++i)};return value.etag}};
  const run=()=>runEditorialUpdate({storage:disabled?null:storage,revision:'new-rev',clock,mutate:async()=>{calls.push('mutate');if(failWrite)throw Error('write_failed');return {saved:true}},readSources:async()=>{calls.push('source-read');if(failRead)throw Error('source_failed');return {...source,notes:withdraw?[]:source.notes}}});
  return {run,calls,status:()=>JSON.parse(value.raw).status,view:()=>parseEditorialPublication(value.raw,now)};
 }
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 await test('disabled adds no reads',async()=>{const f=fixture({disabled:true});return (await f.run()).publication.status==='disabled'&&f.calls.join()==='mutate'});
 await test('one source read after mutation',async()=>{const f=fixture(),r=await f.run();return r.publication.status==='published'&&f.calls.join()==='get,closed,verify,mutate,verify,source-read,ready,verify'});
 await test('withdrawal omitted from object',async()=>{const f=fixture({withdraw:true});return (await f.run()).publication.notes===0&&f.view().notes.length===0});
 await test('close failure blocks mutation',async()=>{const f=fixture({failClose:true});return await fails(f.run,'conflict')&&!f.calls.includes('mutate')});
 await test('mutation failure stays closed',async()=>{const f=fixture({failWrite:true});return await fails(f.run,'write_failed')&&f.status()==='closed'});
 await test('read failure stays closed',async()=>{const f=fixture({failRead:true});return (await f.run()).publication.status==='publication_unconfirmed'&&f.status()==='closed'});
 await test('final conflict no retry',async()=>{const f=fixture({failOpen:true});return (await f.run()).publication.status==='publication_unconfirmed'&&f.calls.filter(x=>x==='ready').length===1});
 await test('legacy long generated note URL parity',()=>{const n={...v.notes[0],publicSlug:'',gameName:'長'.repeat(100),title:'題'.repeat(100)};const b=buildEditorialPublication({...source,notes:[n],revision:'rev'});return b.notes[0].url===notePublicPath(n)&&parseEditorialPublication(JSON.stringify(b),now).notes[0].url===notePublicPath(n)&&notePublicSlug(n).length===150});
 await test('fixed long note and word URL parity',()=>{const n={...v.notes[0],publicSlug:'長'.repeat(140)},w={...v.words[0],publicSlug:'語'.repeat(140)};const b=buildEditorialPublication({...source,notes:[n],words:[w],revision:'rev'});return b.notes[0].url===notePublicPath(n)&&b.words[0].url===wordPublicPath(w)});
 await test('database identity mismatch rejected',()=>fails(()=>decodeEditorialSources({project_id:'other',branch_id:'other',notes:[],words:[],settings:[]}),'editorial_database_identity'));
 await test('source count overflow rejected',()=>fails(()=>decodeEditorialSources({project_id:'wispy-recipe-34518010',branch_id:'br-noisy-boat-awncea92',notes:Array(2001).fill({}),words:[],settings:[]}),'editorial_source_incomplete'));
 return {ok:checks.every(x=>x.pass),checks};
}
