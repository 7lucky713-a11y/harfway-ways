import assert from 'node:assert/strict';
import {readCoreLabelBundle,localCoreBundleAvailable} from '../api/_ways-core-label-bundle.js';
import {mergeCoreRows} from '../api/games-live.js';
import {buildLabelCatalog,normalizeDefinitions} from '../api/ways-labels.js';
let calls=0;const fixture=[{games:[{id:'core',title:'Core title',store_url:'https://store.steampowered.com/app/123/',refs:[{service:'steam',externalId:'123'}],tags:['core']}],definitions:[{id:'l',title:'Display',metadata:{key:'raw'},excerpt:'Description'}]}];
const b=await readCoreLabelBundle(async()=>{calls++;return fixture});assert.equal(calls,1);
const m=mergeCoreRows([{id:'way',title:'Editor',storeUrl:'https://store.steampowered.com/app/123/',tags:[]}],b.games);assert.equal(m.entries[0].coreMatch,'steam');assert.equal(m.entries[0].title,'Core title');
const labels=buildLabelCatalog([{id:'way',status:'published',video:'https://example.invalid/v',labels:['raw']}],normalizeDefinitions(b.definitions));assert.equal(labels.labels[0].name,'Display');assert.deepEqual(labels.assignments.way,['Display']);
assert.equal(localCoreBundleAvailable({VERCEL_ENV:'production',DATABASE_URL:'mock'}),true);assert.equal(localCoreBundleAvailable({VERCEL_ENV:'preview',DATABASE_URL:'mock'}),false);assert.equal(localCoreBundleAvailable({VERCEL_ENV:'production',DATABASE_URL:'mock',HARFWAY_CORE_API_URL:'custom'}),false);await assert.rejects(()=>readCoreLabelBundle(async()=>[]),/bundle_invalid/);console.log('WAYS_CORE_LABEL_BUNDLE_PROOF 7/7 PASS');
