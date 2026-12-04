import assert from 'node:assert/strict';
import {readMaintenanceGuard,assertFrozenEmpty} from '../lib/ways-maintenance-guard.js';
const base={project_id:'wispy-recipe-34518010',branch_id:'br-noisy-boat-awncea92',guards:10,frozen:true,enforced:true,owner_revision:null,owner_etag:null};
assert.equal((await assertFrozenEmpty(async()=>[base])).frozen,true);
for(const bad of [{frozen:false},{owner_revision:'old',owner_etag:'e'},{guards:9},{branch_id:'wrong'}])await assert.rejects(()=>assertFrozenEmpty(async()=>[{...base,...bad}]),/ways_maintenance/);
console.log('WAYS_A37_MAINTENANCE_GUARD PASS checks=5');
