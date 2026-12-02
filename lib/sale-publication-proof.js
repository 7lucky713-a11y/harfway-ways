import {projectPublication,closedPublication,encodePublication,parsePublication,readPublication,previewPublication,PUBLICATION_MAX_BYTES} from './sale-publication.js';
import {previewInput} from './sale-daily-view.js';
export async function proofPublication(){
 const now=Date.now(),snapshot={daily:previewInput(now),metadata:{}},raw=previewPublication(now),checks=[];
 async function test(name,fn){try{checks.push({name,pass:!!await fn()})}catch(e){checks.push({name,pass:false,error:e.message})}}
 async function rejects(fn,message){try{await fn();return false}catch(e){return e.message===message}}
 await test('100 reads from stored publication only',async()=>{let reads=0;const all=await Promise.all(Array.from({length:100},()=>readPublication({read:async()=>{reads++;return raw},now})));return reads===100&&all.every(v=>v.rows.length===3&&v.source==='published-snapshot')});
 await test('public projection drops unknown fields',()=>{const s=structuredClone(snapshot);s.metadata.secret='test';s.daily.rows[0].internalSecret='test';s.daily.prices['266210'].internalSecret='test';return !encodePublication(projectPublication(s,'test',now)).includes('internalSecret')&&!encodePublication(projectPublication(s,'test',now)).includes('"metadata"')});
 await test('dirty manual blocks generation',()=>rejects(()=>projectPublication({...snapshot,metadata:{manualDirtyIds:['x']}},'test',now),'publication_source_pending'));
 await test('dirty ways blocks generation',()=>rejects(()=>projectPublication({...snapshot,metadata:{waysDirtyIds:['x']}},'test',now),'publication_source_pending'));
 await test('dirty scraps blocks generation',()=>rejects(()=>projectPublication({...snapshot,metadata:{scrapDirtyIds:['x']}},'test',now),'publication_source_pending'));
 await test('closed revision blocks all data',()=>rejects(()=>parsePublication(encodePublication(closedPublication('test')),now),'publication_not_ready'));
 await test('missing object no fallback',async()=>{let reads=0;return await rejects(()=>readPublication({read:async()=>{reads++;throw Error('missing_object')},now}),'missing_object')&&reads===1});
 await test('storage timeout no fallback',async()=>{let reads=0;return await rejects(()=>readPublication({read:async()=>{reads++;throw Error('storage_timeout')},now}),'storage_timeout')&&reads===1});
 await test('expired publication rejected',()=>rejects(()=>parsePublication(raw,now+27*3600000),'daily_view_invalid'));
 await test('expired sale not returned',()=>{const s=structuredClone(snapshot);s.daily.prices['266210'].saleEndsAt=new Date(now+1000).toISOString();const p=encodePublication(projectPublication(s,'test',now));return !parsePublication(p,now+2000).prices['266210']});
 await test('corrupt json rejected',()=>rejects(()=>parsePublication('{',now),'publication_invalid_json'));
 await test('oversize rejected',()=>rejects(()=>parsePublication('x'.repeat(PUBLICATION_MAX_BYTES+1),now),'publication_size_limit'));
 await test('duplicate row ids rejected',()=>{const s=structuredClone(snapshot);s.daily.rows.push(s.daily.rows[0]);return rejects(()=>projectPublication(s,'test',now),'publication_row_identity')});
 await test('freshness not extended by read',()=>parsePublication(raw,now+3600000).updatedAt===snapshot.daily.generatedAt);
 return {ok:checks.every(x=>x.pass),checks};
}
