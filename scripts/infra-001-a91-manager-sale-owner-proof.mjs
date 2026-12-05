import assert from 'node:assert/strict';
import {runManagerSalePhase} from '../lib/sale-manager-owner.mjs';
const revision='12345678-abcd-1234-abcd-123456789abc',waysOwner={revision,etag:'ways'};
function fixture(){
 let meta={},events=[];
 const read=async()=>({body:'same',snapshot:{daily:{},metadata:{...meta}}});
 const opts={phase:'prepare',waysOwner,verified:true,verify:async()=>events.push('verify'),read,acquireSale:async()=>{events.push('sale-close');return {revision,etag:'sale'}},reserve:async(e,o)=>{events.push('reserve');meta={saleSourceRevision:revision,saleSourceDirty:true,managerSaleRevision:revision,managerSaleETag:o.etag,managerSaleClaimed:false}},prepareWays:async()=>{events.push('ways-close');return waysOwner},assertSale:async()=>events.push('assert-sale'),checkWaysReceipt:async()=>events.push('editor-receipt'),claim:async()=>{events.push('claim');meta.managerSaleClaimed=true},applyWays:async()=>events.push('sync'),finalizeWays:async()=>{events.push('ways-open');return {status:'published',revision}},reconcile:async()=>{events.push('delta');return {}},commit:async()=>{events.push('db-commit');return {}},finalizeSale:async()=>{events.push('sale-open');return {status:'published',revision}}};
 return {opts,events};
}
let f=fixture();assert.deepEqual(await runManagerSalePhase(f.opts),waysOwner);assert.deepEqual(f.events,['verify','sale-close','reserve','ways-close']);
assert.equal((await runManagerSalePhase({...f.opts,phase:'commit'})).salePublication.status,'published');assert.deepEqual(f.events.slice(4),['verify','assert-sale','editor-receipt','claim','sync','ways-open','delta','db-commit','sale-open']);
await assert.rejects(()=>runManagerSalePhase({...f.opts,phase:'commit'}),/manager_sale_owner_pending/);
f=fixture();await assert.rejects(()=>runManagerSalePhase({...f.opts,verified:false}),/manager_sale_gate/);assert.equal(f.events.length,0);
f=fixture();await runManagerSalePhase(f.opts);await assert.rejects(()=>runManagerSalePhase({...f.opts,phase:'commit',checkWaysReceipt:async()=>{throw Error('receipt')}}),/receipt/);assert.equal(f.events.includes('claim'),false);
f=fixture();await runManagerSalePhase(f.opts);await assert.rejects(()=>runManagerSalePhase({...f.opts,phase:'commit',applyWays:async()=>{throw Error('sync')}}),/sync/);assert.equal(f.events.includes('delta'),false);assert.equal(f.events.includes('sale-open'),false);
console.log('A91 manager owner PASS prepare order, commit order, duplicate, gate, missing receipt, sync failure');
