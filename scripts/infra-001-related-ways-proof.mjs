import assert from 'node:assert/strict';
import {relatedWaysEntries} from '../lib/related-ways-entries.js';
let calls=0;const catalog=[{id:'a',title:'A'},{id:'b',title:'B'}],load=async()=>{calls++;return catalog};
assert.deepEqual(await relatedWaysEntries([],load),[]);assert.equal(calls,0);
assert.deepEqual(await relatedWaysEntries(undefined,load),[]);assert.equal(calls,0);
assert.deepEqual(await relatedWaysEntries(['b','missing','a'],load),[catalog[1],catalog[0]]);assert.equal(calls,1);
assert.deepEqual(await relatedWaysEntries(['a','a'],load),[catalog[0],catalog[0]]);assert.equal(calls,2);
console.log('RELATED_WAYS_PROOF 4/4 PASS');
