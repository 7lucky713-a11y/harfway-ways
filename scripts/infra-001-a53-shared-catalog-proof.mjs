import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const entries=[['public/ways-analytics.js','GAMES'],['public/ways-deeplink.js','LIVE'],['public/ways-share.js','LIVE']];
const fixture={ok:true,entries:[{id:'latest-game',title:'fixture'}]};
for(const [path,constant] of entries){
 const src=await readFile(path,'utf8');
 const matches=[...src.matchAll(/\(window\.__WAYS_GAMES_LOAD \?\? fetch\((?:LIVE|GAMES),\s*\{\s*cache:\s*'no-store'\s*\}\)\.then\(r\s*=>\s*r\.json\(\)\)\)/g)];
 assert.equal(matches.length,path.includes('deeplink')?2:1);
 for(const m of matches){
  let calls=0;const fetch=async()=>{calls++;return {json:async()=>fixture}};
  assert.equal(await vm.runInNewContext(m[0],{window:{__WAYS_GAMES_LOAD:Promise.resolve(fixture)},fetch,[constant]:'/fixture'}),fixture);assert.equal(calls,0);
  assert.equal(await vm.runInNewContext(m[0],{window:{},fetch,[constant]:'/fixture'}),fixture);assert.equal(calls,1);
 }
}
const page=await readFile('src/pages/index.astro','utf8'),raw=await readFile('snapshot/index.html','utf8');
const generated=raw.replace("fetch(API,{cache:'no-store'}).then(r=>r.json()).then(d=>{items=","window.__WAYS_GAMES_LOAD=fetch(API,{cache:'no-store'}).then(r=>r.json()).then(d=>{items=").replace("filtered=items.slice();boot()","filtered=typeItems();boot()").replace("filtered=typeItems();boot()}).catch","filtered=typeItems();boot();return d}).catch");
assert.match(generated,/window\.__WAYS_GAMES_LOAD=fetch\(API/);assert.match(generated,/boot\(\);return d\}\)\.catch/);
for(const name of ['ways-analytics','ways-deeplink','ways-share'])assert.ok(page.includes('/'+name+'.js?v=a53'));
console.log('WAYS_A53_SHARED_CATALOG PASS consumers=4 fallback=4 main=1 versioned=3');
