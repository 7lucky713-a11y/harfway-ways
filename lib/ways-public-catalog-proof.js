import {buildWaysCatalog,fixtureWaysCatalog,parseWaysCatalog,readWaysCatalog} from './ways-public-catalog.js';
export async function proofWaysPublicCatalog(){
 const now=Date.now(),raw=fixtureWaysCatalog(now),opts={now,random:()=>0.5},checks=[];
 const read=()=>parseWaysCatalog(raw,opts);
 const source={editorGames:[{id:'w1',status:'published',title:'editor',video:'https://example.invalid/test.mp4',storeUrl:'https://store.steampowered.com/app/123/',tags:['__ways_label:alpha','__ways_type:tip','Puzzle']},{id:'w2',status:'draft',video:'https://example.invalid/draft.mp4',labels:['hidden']}],coreGames:[{id:'c1',title:'core',storeUrl:'https://store.steampowered.com/app/123/',articleUrl:'https://harf-way.com/test/'}],definitions:[{key:'alpha',name:'Label A'}],complete:{editor:true,core:true,labels:true},revision:'rev1',generatedAt:new Date(now).toISOString()};
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 await test('combined reader 100 reads no source calls',async()=>{let calls=0;const v=await Promise.all(Array.from({length:100},()=>readWaysCatalog(async()=>{calls++;return raw},opts)));return calls===100&&v.every(x=>x.count===2&&x.labelCatalog.count===1)});
 await test('draft excluded',()=>!read().entries.some(e=>e.id==='sample-draft'));
 await test('tip and discover preserved',()=>read().entries.some(e=>e.contentType==='tip')&&read().entries.some(e=>e.contentType==='discover'));
 await test('labels match only published entries',()=>read().labelCatalog.labels[0].count===2&&Object.keys(read().labelCatalog.assignments).length===2);
 await test('legacy core merge',()=>{const e=buildWaysCatalog(source).entries[0];return e.title==='core'&&e.coreLinked&&e.coreMatch==='steam'&&e.articleUrl==='https://harf-way.com/test/'});
 await test('marker removal and type preserved',()=>{const e=buildWaysCatalog(source).entries[0];return e.contentType==='tip'&&e.tags.join()==='Puzzle'});
 await test('internal fields stripped',()=>!JSON.stringify(buildWaysCatalog({...source,editorGames:source.editorGames.map(g=>({...g,adminKey:'DO_NOT_EXPORT'}))})).includes('DO_NOT_EXPORT'));
 await test('partial source rejected',()=>fails(()=>buildWaysCatalog({...source,complete:{...source.complete,core:false}}),'ways_catalog_source_incomplete'));
 await test('duplicate game IDs rejected',()=>fails(()=>buildWaysCatalog({...source,editorGames:[source.editorGames[0],source.editorGames[0]]}),'ways_catalog_identity'));
 await test('unsafe link stripped',()=>!buildWaysCatalog({...source,coreGames:[{...source.coreGames[0],articleUrl:'https://harf-way.com/?preview=true',storeUrl:'javascript:alert(1)'}],editorGames:[{...source.editorGames[0],storeUrl:'javascript:alert(1)'}]}).entries[0].storeUrl);
 await test('closed object rejected',()=>fails(()=>parseWaysCatalog(JSON.stringify({schema:'ways-catalog-public-v1',status:'closed'}),opts),'ways_catalog_not_ready'));
 await test('storage failure no fallback',async()=>{let calls=0;return await fails(()=>readWaysCatalog(async()=>{calls++;throw Error('offline')},opts),'offline')&&calls===1});
 await test('out-of-scope assignment rejected',()=>{const v=JSON.parse(raw);v.labelCatalog.assignments.private=['SAMPLE LABEL'];return fails(()=>parseWaysCatalog(JSON.stringify(v),opts),'ways_catalog_labels_invalid')});
 await test('repeated shuffle preserves identity',()=>{const a=read().entries.map(e=>e.id).sort().join(),b=parseWaysCatalog(raw,{now,random:()=>0}).entries.map(e=>e.id).sort().join();return a===b});
 await test('explicit complete empty catalog allowed',()=>buildWaysCatalog({...source,editorGames:[],coreGames:[],definitions:[]}).entries.length===0);
 return {ok:checks.every(c=>c.pass),checks};
}
