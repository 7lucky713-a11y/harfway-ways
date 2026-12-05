import assert from 'node:assert/strict';
import {managerSaleBudget} from '../lib/sale-manager-budget.mjs';
const b=managerSaleBudget(1000);
assert.equal(b.end,211000);assert.equal(b.providerDeadline,176000);
b.check(()=>175000,35000);assert.throws(()=>b.check(()=>177000,35000),/deadline/);
b.providerCheck(()=>151000);assert.throws(()=>b.providerCheck(()=>151001),/provider_budget/);
assert.throws(()=>b.check(()=>211001),/deadline/);
console.log('A93 manager budget PASS absolute deadline, provider reserve, commit reserve, late refusal');
