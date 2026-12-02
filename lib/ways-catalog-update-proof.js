import {readWaysCatalogSources} from '../api/_ways-catalog-source.js';
import {runWaysCatalogUpdate,editorPublicChanged} from './ways-catalog-update.js';
import {fixtureWaysCatalog,parseWaysCatalog,buildWaysCatalog} from './ways-public-catalog.js';
export async function proofWaysCatalogUpdate(){
 const now=Date.now(),clock=()=>now,checks=[],raw=fixtureWaysCatalog(now);
 const source={editorGames:[{id:'sample-discover',status:'published',title:'Editor',video:'https://example.invalid/sample.mp4',tags:['__ways_label:a'],storeUrl:'https://store.steampowered.com/app/123/'}],coreGames:[{id:'ゲーム-123',title:'Core',storeUrl:'https://store.steampowered.com/app/123/'}],definitions:[{key:'a',name:'A'}],complete:{editor:true,core:true,labels:true}};
 function fixture({disabled=false,failClose=false,failMutation=false,failRead=false,failOpen=false}={}){
   let value={raw,etag:'e0'},n=0;const calls=[];
   const storage={readVersionOrMissing:async()=>{calls.push('get');return {...value}},readVersion:async()=>{calls.push('verify');return {...value}},
    putConditional:async(body,expected)=>{const status=JSON.parse(body).status;calls.push(status);if(expected!==value.etag||status==='closed'&&failClose||status==='ready'&&failOpen)throw Error('conflict');value={raw:body,etag:'e'+(++n)};return value.etag}};
   const run=()=>runWaysCatalogUpdate({storage:disabled?null:storage,revision:'new-rev',clock,mutate:async()=>{calls.push('mutate');if(failMutation)throw Error('mutation_failed');return {saved:true}},readSources:async()=>{calls.push('source-read');if(failRead)throw Error('source_failed');return source}});
   return {run,calls,current:()=>JSON.parse(value.raw),view:()=>parseWaysCatalog(value.raw,{now})};
 }
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 await test('Japanese core id retained unchanged',()=>buildWaysCatalog({...source,revision:'test'}).entries[0].coreId==='ゲーム-123');
 await test('control character core id rejected',()=>fails(()=>buildWaysCatalog({...source,coreGames:[{...source.coreGames[0],id:'bad\nid'}],revision:'test'}),'ways_catalog_identity'));
 await test('disabled mode no extra reads',async()=>{const f=fixture({disabled:true}),r=await f.run();return r.publication.status==='disabled'&&f.calls.join()==='mutate'});
 await test('one postcommit source read and publish',async()=>{const f=fixture(),r=await f.run();return r.publication.status==='published'&&f.calls.join()==='get,closed,verify,mutate,verify,source-read,ready,verify'&&f.view().entries[0].coreId==='ゲーム-123'});
 await test('close failure no mutation',async()=>{const f=fixture({failClose:true});return await fails(f.run,'conflict')&&!f.calls.includes('mutate')});
 await test('mutation failure never restores previous',async()=>{const f=fixture({failMutation:true});return await fails(f.run,'mutation_failed')&&f.current().status==='closed'&&!f.calls.includes('source-read')});
 await test('source failure no old publication',async()=>{const f=fixture({failRead:true}),r=await f.run();return r.mutation.saved&&r.publication.status==='publication_unconfirmed'&&f.current().status==='closed'});
 await test('final CAS conflict no retry',async()=>{const f=fixture({failOpen:true}),r=await f.run();return r.publication.status==='publication_unconfirmed'&&f.calls.filter(x=>x==='ready').length===1});
 await test('draft-only edit does not change public projection',()=>!editorPublicChanged([{id:'d',status:'draft',title:'a'}],[{id:'d',status:'draft',title:'b'}]));
 await test('label-only editor change detected',()=>editorPublicChanged(source.editorGames,[{...source.editorGames[0],tags:['__ways_label:b']}]));
 await test('video replacement detected',()=>editorPublicChanged(source.editorGames,[{...source.editorGames[0],video:'https://example.invalid/changed.mp4'}]));
 await test('withdrawal detected',()=>editorPublicChanged(source.editorGames,[{...source.editorGames[0],status:'draft'}]));
 await test('nonpublic editor fields ignored',()=>!editorPublicChanged(source.editorGames,[{...source.editorGames[0],internalNote:'private'}]));
 await test('source adapter import and single bounded read',async()=>{let calls=0;const rows=await readWaysCatalogSources(async(strings,...args)=>{calls++;if(!strings[0].includes('WITH editor AS')||args.length)throw Error('unexpected_query');return [{editorCount:1,editorGames:source.editorGames,coreGames:source.coreGames,definitions:source.definitions}]});return calls===1&&rows.complete.editor===true&&rows.coreGames[0].id==='ゲーム-123'});
 await test('source adapter missing editor rejected',()=>fails(()=>readWaysCatalogSources(async()=>[{editorCount:0,editorGames:[],coreGames:[],definitions:[]}]),'ways_update_source_incomplete'));
 await test('source adapter overflow rejected',()=>fails(()=>readWaysCatalogSources(async()=>[{editorCount:1,editorGames:[],coreGames:Array(2001).fill({}),definitions:[]}]),'ways_update_source_incomplete'));
 return {ok:checks.every(c=>c.pass),checks};
}
