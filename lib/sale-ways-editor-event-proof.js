import { editorEventScope,planEditorEvent } from './sale-ways-editor-event.js';
import { proofSnapshot,readDaily } from './sale-daily-generator.js';
export async function proofWaysEditorEvent(){
 const checks=[],rev='r1',daily=proofSnapshot().daily,m={waysStateRevision:rev,waysDirtyIds:['w1'],manualDirtyIds:[],waysUnlinkedIds:[]};
 const w=(id='w1',app='123',status='published')=>({id,status,videoUrl:'https://example.com/v',video:'https://example.com/v',steamAppId:app,storeUrl:'https://store.steampowered.com/app/'+app+'/'});
 const g=(id='c1',app='123',refs=[])=>({id,storeUrl:'https://store.steampowered.com/app/'+app+'/',refs});
 const scope=editorEventScope({daily,metadata:m},rev);
 const linked=g('c1','123',[{service:'ways',externalId:'w1'}]);
 function test(name,fn){try{checks.push({name,pass:!!fn()});}catch(e){checks.push({name,pass:false,error:e.message});}}
 test('owner-revision-required',()=>editorEventScope({daily,metadata:m},'old').reason==='superseded');
 test('duplicate-claim-noop',()=>editorEventScope({daily,metadata:{...m,waysEventClaimRevision:rev}},rev).reason==='already_claimed');
 test('scope-overflow',()=>editorEventScope({daily,metadata:{...m,waysDirtyIds:Array.from({length:21},(_,i)=>'w'+i)}},rev).reason==='event_scope_limit');
 test('no-daily-pending',()=>editorEventScope({metadata:m},rev).reason==='daily_snapshot_not_ready');
 test('new-game-only',()=>{const p=planEditorEvent({scope,games:[w(),w('unrelated','456')],core:[]});return p.pending.length===1&&p.affected[0]==='game-ways-steam-123';});
 test('existing-game-reuse',()=>{const p=planEditorEvent({scope,games:[w()],core:[linked]});return !p.pending.length&&p.affected[0]==='c1';});
 test('withdraw-old-core',()=>{const p=planEditorEvent({scope,games:[w('w1','123','draft')],core:[linked]});return !p.pending.length&&p.affected[0]==='c1';});
 test('delete-old-core',()=>planEditorEvent({scope,games:[],core:[linked]}).affected[0]==='c1');
 test('manual-unlink-respected',()=>!planEditorEvent({scope:{...scope,unlinked:['w1']},games:[w()],core:[]}).pending.length);
 test('app-id-conflict-hold',()=>{try{planEditorEvent({scope,games:[w('w1','999')],core:[linked]});return false;}catch(e){return e.message==='ways_editor_core_conflict';}});
 test('other-manual-dirty-retained',()=>planEditorEvent({scope:{...scope,manual:['c2']},games:[w()],core:[linked]}).affected.includes('c2'));
 test('dirty-reader-hold',()=>{try{readDaily({daily,metadata:m});return false;}catch(e){return e.message==='daily_snapshot_ways_dirty';}});
 return {ok:checks.every(c=>c.pass),checks};
}
