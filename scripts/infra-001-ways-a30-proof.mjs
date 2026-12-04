import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {waysReleaseMode,waysReaderRequested,waysWriterRequested,assertReaderMode,assertWriterMode} from '../lib/ways-release-mode.js';
for(const [env,mode,r,w] of [
 [{VERCEL_ENV:'preview',WAYS_PUBLICATION_ENABLED:'1',WAYS_PUBLICATION_WRITES_ENABLED:'1'},'legacy',false,false],
 [{VERCEL_ENV:'production'},'legacy',false,false],
 [{VERCEL_ENV:'production',WAYS_PUBLICATION_WRITES_ENABLED:'1'},'shadow',false,true],
 [{VERCEL_ENV:'production',WAYS_PUBLICATION_ENABLED:'1'},'invalid',true,true],
 [{VERCEL_ENV:'production',WAYS_PUBLICATION_ENABLED:'1',WAYS_PUBLICATION_WRITES_ENABLED:'1'},'live',true,true]
]){
 assert.equal(waysReleaseMode(env),mode);assert.equal(waysReaderRequested(env),r);assert.equal(waysWriterRequested(env),w);
 if(mode==='live')assert.doesNotThrow(()=>assertReaderMode(env));else assert.throws(()=>assertReaderMode(env),/invalid/);
 if(['shadow','live'].includes(mode))assert.doesNotThrow(()=>assertWriterMode(env));else assert.throws(()=>assertWriterMode(env),/invalid/);
}
for(const path of ['_ways-local-owner','ways-core-sync','ways-label-admin']){
 const src=await readFile(new URL('../api/'+path+'.js',import.meta.url),'utf8');assert.match(src,/waysWriterRequested\(/);assert.doesNotMatch(src,/waysPublicationRequested\(/)
}
const labels=await readFile(new URL('../api/ways-labels.js',import.meta.url),'utf8');assert.match(labels,/loadPublishedWays\(true\)/);
console.log('WAYS_A30_PROOF PASS mode=5 reader=5 writer=5 local_wiring=3 labels_reader=1');
