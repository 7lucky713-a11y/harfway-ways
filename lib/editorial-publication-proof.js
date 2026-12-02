import {fixtureEditorialPublication,parseEditorialPublication,buildEditorialPublication,readEditorialPublication} from './editorial-publication.js';
export async function proofEditorialPublication(){
 const raw=fixtureEditorialPublication(),v=JSON.parse(raw),checks=[];
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function fails(fn,msg){try{await fn();return false}catch(e){return e.message===msg}}
 await test('public-only fields retained',()=>{const x=parseEditorialPublication(raw);return x.notes.length===1&&x.words.length===1&&x.notes[0].url==='/notes/sample-note/'&&x.words[0].url==='/words/sample-word/'});
 await test('private metadata excluded',()=>{const x=structuredClone(v);x.notes[0].privateBody='PRIVATE';x.words[0].metadata={secret:'PRIVATE'};return !JSON.stringify(parseEditorialPublication(JSON.stringify(x))).includes('PRIVATE')});
 await test('read 100 objects only',async()=>{let reads=0;const values=await Promise.all(Array.from({length:100},()=>readEditorialPublication(async()=>{reads++;return raw})));return reads===100&&values.every(x=>x.notes.length===1)});
 await test('closed publication rejected',()=>fails(()=>parseEditorialPublication(JSON.stringify({...v,status:'closed'})),'editorial_publication_not_ready'));
 await test('incomplete source rejected',()=>fails(()=>buildEditorialPublication({...v,complete:{notes:true,words:false,settings:true}}),'editorial_source_incomplete'));
 await test('media stays gated',()=>fails(()=>parseEditorialPublication(JSON.stringify({...v,notes:[{...v.notes[0],mediaAssetIds:['media-asset:test']}]})),'editorial_media_release_gate'));
 await test('duplicate alias rejected',()=>fails(()=>parseEditorialPublication(JSON.stringify({...v,notes:[v.notes[0],{...v.notes[0],id:'second',publicSlug:'other'}]})),'editorial_duplicate_slug'));
 await test('duplicate id rejected',()=>fails(()=>parseEditorialPublication(JSON.stringify({...v,notes:[v.notes[0],v.notes[0]]})),'editorial_duplicate_id'));
 await test('canonical path ignores external URL',()=>parseEditorialPublication(JSON.stringify({...v,notes:[{...v.notes[0],url:'https://example.invalid/'}]})).notes[0].url==='/notes/sample-note/');
 await test('unsafe store link stripped',()=>parseEditorialPublication(JSON.stringify({...v,notes:[{...v.notes[0],storeUrl:'javascript:alert(1)'}]})).notes[0].storeUrl==='');
 await test('no live fallback on missing object',async()=>{let n=0;return await fails(()=>readEditorialPublication(async()=>{n++;throw Error('missing')}),'missing')&&n===1});
 await test('valid empty editorial catalog',()=>parseEditorialPublication(JSON.stringify({...v,notes:[],words:[]})).notes.length===0);
 return {ok:checks.every(c=>c.pass),checks};
}
