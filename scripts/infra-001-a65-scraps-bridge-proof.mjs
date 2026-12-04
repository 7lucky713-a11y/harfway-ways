import assert from 'node:assert/strict';
import vm from 'node:vm';
import {steamLinkIndex} from '../lib/ways-steam-link-index.js';
import {readFile} from 'node:fs/promises';
const raw=await readFile('public/scrapbook-ways-bridge.js','utf8');
const source=raw.replace(/\s+load\(\);\s*\}\)\(\);\s*$/,'\n globalThis.proof={load,waysAppIds,isReady:()=>ready};})();');
assert.notEqual(raw,source);
async function test(response){
 const calls=[],ctx={URL,URLSearchParams,location:{search:'',origin:'https://ways.harf-way.com'},document:{querySelector:()=>null,querySelectorAll:()=>[],head:{appendChild(){}},createElement:()=>({})},fetch:async(url)=>{calls.push(url);return response}};
 vm.runInNewContext(source,ctx);await ctx.proof.load();return {calls,ids:[...ctx.proof.waysAppIds],ready:ctx.proof.isReady()};
}
const entry=(id,status='published',video='https://example.com/v.mp4')=>({storeUrl:'https://store.steampowered.com/app/'+id+'/',status,video});
const catalog={ok:true,source:'published-ways-catalog',entries:[entry(1),entry(1),entry(2,'draft'),entry(3,'published',''),entry(4)]};
const data=steamLinkIndex(catalog);
assert.deepEqual(data.ids,['1','4']);assert.equal(data.count,2);
assert.throws(()=>steamLinkIndex({...catalog,source:'playback-editor-fallback'}),/ways_catalog_not_ready/);
assert.throws(()=>steamLinkIndex({...catalog,entries:null}),/ways_catalog_not_ready/);
let r=await test({ok:true,json:async()=>data});assert.deepEqual(r.calls,['/api/games-live?view=steam-ids']);assert.deepEqual(r.ids,['1','4']);assert.equal(r.ready,true);
for(const response of [{ok:false},{ok:true,json:async()=>({...data,source:'playback-editor-fallback'})},{ok:true,json:async()=>({...data,ids:null})}]){
 r=await test(response);assert.deepEqual(r.calls,['/api/games-live?view=steam-ids']);assert.deepEqual(r.ids,[]);assert.equal(r.ready,false);
}
r=await test({ok:true,json:async()=>({...data,ids:['1','1']})});assert.equal(r.ready,false);assert.deepEqual(r.ids,[]);
r=await test({ok:true,json:async()=>({...data,count:3})});assert.equal(r.ready,false);
const build=await readFile('scripts/build-scrapbook-mirror.mjs','utf8');assert.ok(build.includes('/scrapbook-ways-bridge.js?v=a65'));
console.log('SCRAPS_A66_INDEX PASS projection=1 draft_excluded=1 no_fallback=3 malformed=2 versioned=1');
