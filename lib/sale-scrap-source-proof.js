import {validateScrapsEnvelope,planScrapSourceChanges,assertScrapContinuity,selectScrapMergeTarget} from './sale-scrap-source.js';
export async function proofScrapSource(){
 const checks=[],row=(id='a',weekSlug='w1')=>({id,weekSlug,title:'Sample',store:'https://store.steampowered.com/app/123/'});
 const feed=(...items)=>({totalScraps:items.length,totalWeeks:1,weeks:[{slug:'w1',count:items.length}],items});
 const rec=(id='a',rowId='core1',hash='a',extra={})=>({id:'scrap:'+id,rowId,appid:'123',fingerprint:hash.repeat(64),ambiguous:false,...extra});
 function test(name,fn){try{checks.push({name,pass:!!fn()});}catch(e){checks.push({name,pass:false,error:e.message});}}
 function rejects(fn,msg){try{fn();return false;}catch(e){return e.message===msg;}}
 test('valid-feed',()=>validateScrapsEnvelope(feed(row())).length===1);
 test('missing-items-rejected',()=>rejects(()=>validateScrapsEnvelope({ok:true}), 'scraps_envelope_invalid'));
 test('empty-feed-rejected',()=>rejects(()=>validateScrapsEnvelope(feed()), 'scraps_envelope_invalid'));
 test('count-mismatch-rejected',()=>rejects(()=>validateScrapsEnvelope({...feed(row()),totalScraps:2}), 'scraps_envelope_invalid'));
 test('week-mismatch-rejected',()=>rejects(()=>validateScrapsEnvelope({...feed(row()),weeks:[{slug:'w1',count:2}]}), 'scraps_week_count_mismatch'));
 test('duplicate-id-rejected',()=>rejects(()=>validateScrapsEnvelope(feed(row(),row())), 'scraps_item_invalid'));
 test('unknown-week-rejected',()=>rejects(()=>validateScrapsEnvelope(feed(row('a','w2'))), 'scraps_item_invalid'));
 test('first-baseline',()=>assertScrapContinuity(undefined,[rec()]).bootstrap);
 test('same-identity-no-change',()=>planScrapSourceChanges([rec()],[rec()]).affected.length===0);
 test('new-source-target',()=>{const p=planScrapSourceChanges([rec()],[rec(),rec('b','core2')]);return p.added[0]==='scrap:b'&&p.affected[0]==='core2';});
 test('metadata-change-target',()=>planScrapSourceChanges([rec()],[rec('a','core1','b')]).changed.length===1);
 test('reassignment-old-and-new',()=>{const p=planScrapSourceChanges([rec()],[rec('a','core2')]);return p.affected.includes('core1')&&p.affected.includes('core2');});
 test('unconfirmed-drop-blocked-even-valid-feed',()=>{validateScrapsEnvelope(feed(row('b')));return rejects(()=>assertScrapContinuity([rec(),rec('b')],[rec('b')]),'scraps_unconfirmed_disappearance');});
 test('ambiguous-change-flagged',()=>planScrapSourceChanges([rec()],[rec('a','core2','b',{ambiguous:true})]).ambiguous);
 test('duplicate-index-rejected',()=>rejects(()=>planScrapSourceChanges([rec(),rec()],[rec()]),'scrap_index_invalid'));
 const a={id:'core-a',title:'Same',appid:'123'},b={id:'core-b',title:'Same',appid:'456'},c={id:'core-c',title:'Other',appid:'123'};
 test('same-title different Steam ID remains separate',()=>{const p=selectScrapMergeTarget([a],b);return p.target===null&&!p.ambiguous});
 test('exact app identity wins over conflicting title',()=>selectScrapMergeTarget([a,b],{title:'Same',appid:'123'}).target===a);
 test('multiple exact app identities held',()=>selectScrapMergeTarget([a,c],{title:'Same',appid:'123'}).ambiguous);
 test('unique no-ID title remains compatible',()=>selectScrapMergeTarget([{title:'Same',appid:''}],a).target?.appid==='');
 test('ambiguous ID-less title held',()=>selectScrapMergeTarget([a,b],{title:'Same',appid:''}).ambiguous);
 test('ambiguous first baseline cannot publish',()=>rejects(()=>assertScrapContinuity(undefined,[rec('a','core1','a',{ambiguous:true})]),'scraps_ambiguous_identity'));
 return {ok:checks.every(c=>c.pass),checks};
}
