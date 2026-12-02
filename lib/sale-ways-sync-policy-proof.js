import {planDailyWaysActions,filterVerifiedWays,normalizeUnlinkedWays} from './sale-ways-delta.js';
export async function proofWaysSyncPolicy(){
 const checks=[],w=(id='w1',app='123')=>({id,status:'published',video:'https://example.com/v.mp4',storeUrl:'https://store.steampowered.com/app/'+app+'/'});
 const g=(id='c1',app='123',refs=[])=>({id,storeUrl:'https://store.steampowered.com/app/'+app+'/',sourceOfTruth:'ways',refs});
 function test(name,fn){try{checks.push({name,pass:!!fn()});}catch(e){checks.push({name,pass:false,error:e.message});}}
 const linked=g('c1','123',[{service:'ways',externalId:'w1'}]);
 test('manual-unlink-survives-daily',()=>planDailyWaysActions([w()],[g()],['w1']).summary.suppressed===1);
 test('manual-relink-permits-link',()=>planDailyWaysActions([w()],[g()],[]).summary['link-existing']===1);
 test('already-linked-no-write',()=>planDailyWaysActions([w()],[linked]).summary['already-linked']===1);
 test('new-unique-create',()=>planDailyWaysActions([w()],[]).items[0].coreGameId==='game-ways-steam-123');
 test('changed-appid-conflict',()=>planDailyWaysActions([w('w1','999')],[linked]).summary.conflict===1);
 test('duplicate-core-appid-conflict',()=>planDailyWaysActions([w()],[g('c1'),g('c2')]).summary.conflict===1);
 test('suppressed-ref-not-public',()=>filterVerifiedWays([linked],[w()],['w1'])[0].refs.length===0);
 test('draft-ref-not-public',()=>filterVerifiedWays([linked],[{...w(),status:'draft'}])[0].refs.length===0);
 test('other-source-retained',()=>filterVerifiedWays([{...linked,refs:[...linked.refs,{service:'playlist',externalId:'p1'}]}],[w()],['w1'])[0].refs[0].service==='playlist');
 test('invalid-intent-rejected',()=>{try{normalizeUnlinkedWays(['w1','w1']);return false;}catch(e){return e.message==='ways_unlink_intent_invalid';}});
 test('legacy-metadata-empty',()=>normalizeUnlinkedWays(undefined).length===0);
 return {ok:checks.every(c=>c.pass),checks};
}
