import { planWaysStateDelta,filterVerifiedWays } from './sale-ways-delta.js';
export async function proofWaysDelta(){
 const checks=[],state=(...games)=>({games}),w=(id,appid='123',status='published',extra={})=>({id,status,title:'SAMPLE',storeUrl:'https://store.steampowered.com/app/'+appid+'/',video:'https://example.com/a.mp4',...extra});
 const core=(appid='123')=>({id:'c1',storeUrl:'https://store.steampowered.com/app/'+appid+'/',sourceOfTruth:'ways',refs:[{service:'ways',externalId:'w1'},{service:'playlist',externalId:'p1'}]});
 function test(name,fn){try{checks.push({name,pass:!!fn()});}catch(e){checks.push({name,pass:false,error:e.message});}}
 test('no-change-sort-only',()=>!planWaysStateDelta(state(w('w1'),w('w2')),state(w('w2'),w('w1','123','published',{sortOrder:4}))).requiresReconciliation);
 test('draft-only-no-refresh',()=>!planWaysStateDelta(state(w('w1','123','draft')),state(w('w1','456','draft'))).requiresReconciliation);
 test('publish',()=>planWaysStateDelta(state(w('w1','123','draft')),state(w('w1'))).changes[0].kind==='publish');
 test('withdraw',()=>planWaysStateDelta(state(w('w1')),state(w('w1','123','draft'))).changes[0].kind==='withdraw');
 test('deleted',()=>planWaysStateDelta(state(w('w1')),state()).changes[0].kind==='withdraw');
 test('new-appid',()=>planWaysStateDelta(state(w('w1')),state(w('w1','456'))).changes[0].kind==='replace');
 test('metadata-only',()=>planWaysStateDelta(state(w('w1')),state(w('w1','123','published',{title:'changed'}))).changes[0].kind==='metadata');
 test('draft-ref-not-public',()=>{const g=filterVerifiedWays([core()],[w('w1','123','draft')])[0];return g.refs.length===1&&g.refs[0].service==='playlist'&&!g.sourceOfTruth;});
 test('published-ref-retained',()=>filterVerifiedWays([core()],[w('w1')])[0].refs.length===2);
 test('missing-ref-not-public',()=>filterVerifiedWays([core()],[])[0].refs.length===1);
 test('mismatch-stops',()=>{try{filterVerifiedWays([core()],[w('w1','999')]);return false;}catch(e){return e.message==='ways_core_appid_mismatch';}});
 test('duplicate-id-stops',()=>{try{planWaysStateDelta(state(w('w1'),w('w1')),state());return false;}catch(e){return e.message==='ways_state_row_invalid';}});
 test('overflow',()=>planWaysStateDelta(state(),state(...Array.from({length:21},(_,i)=>w('w'+i)))).overflow);
 return {ok:checks.every(c=>c.pass),checks};
}
