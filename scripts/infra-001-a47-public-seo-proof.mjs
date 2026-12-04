import assert from 'node:assert/strict';
import {readPublicSeoBundle} from '../lib/game-public-seo.js';
const branch='br-noisy-boat-awncea92',base={project_id:'wispy-recipe-34518010',branch_id:branch,contents_table:'core.contents',notes:[],words:[],settings:null};let count=0;
const result=await readPublicSeoBundle(async(strings,...values)=>{count++;const q=strings.join('?');assert.match(q,/original.status='active'/);assert.match(q,/CROSS JOIN gate/);assert.match(q,/pub.status='active'/);assert.ok(values.includes(branch));return [base]},{expectedBranchId:branch,notes:true,words:true,settings:true});
assert.equal(count,1);assert.equal(result.notes.length,0);assert.equal(result.words.length,0);assert.ok(result.settings.intro);
await assert.rejects(()=>readPublicSeoBundle(async()=>[{...base,branch_id:'wrong'}],{expectedBranchId:branch}),/database_identity_mismatch/);
await assert.rejects(()=>readPublicSeoBundle(async()=>[{...base,notes:null}],{expectedBranchId:branch}),/public_bundle_invalid/);
console.log('PUBLIC_SEO_A47_PROOF PASS single=1 scope=1 identity=1 invalid=1');
