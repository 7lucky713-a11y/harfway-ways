import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a32-db-freeze-proof-20261204')throw Error('proof_scope');
const db=new PGlite();
const read=name=>readFile(new URL('../db/ways-maintenance/'+name+'.sql',import.meta.url),'utf8');
let checks=0;
try{
 await db.exec(`CREATE SCHEMA core; CREATE TABLE core.games(id text primary key,status text); CREATE TABLE core.game_tags(game_id text,tag text); CREATE TABLE core.game_refs(game_id text,service text); CREATE TABLE core.contents(id text primary key,content_type text,source text,status text); CREATE TABLE public.showcases(id text primary key,theme_json jsonb); INSERT INTO core.games VALUES ('g','active'); INSERT INTO core.game_tags VALUES ('g','tag'); INSERT INTO core.game_refs VALUES ('g','steam'),('g','ways'); INSERT INTO core.contents VALUES ('label','ways_label','ways-label-editor','active'),('note','note','private-game-notes','draft'); INSERT INTO public.showcases VALUES ('_manager_preview_state','{}'),('other','{}'); SET neon.project_id='wispy-recipe-34518010'; SET neon.branch_id='br-noisy-boat-awncea92';`);
 await db.exec(await read('a32-install'));
 const state=async()=> (await db.query("SELECT frozen FROM core.ways_maintenance_control")).rows[0].frozen;
 assert.equal(await state(),false);checks++;
 await db.exec("UPDATE core.games SET status='active' WHERE id='g'");checks++;
 await db.exec(await read('a32-freeze'));assert.equal(await state(),true);checks++;
 const blocked=async sql=>{await assert.rejects(()=>db.exec(sql),e=>e.code==='55000');checks++};
 for(const sql of ["INSERT INTO core.games VALUES ('new','active')","UPDATE core.games SET status='inactive'","DELETE FROM core.games","INSERT INTO core.game_tags VALUES ('g','x')","DELETE FROM core.game_tags","UPDATE core.game_refs SET service='steam' WHERE service='ways'","UPDATE core.game_refs SET service='ways' WHERE service='steam'","DELETE FROM core.game_refs WHERE service='steam'","INSERT INTO core.contents VALUES ('l2','ways_label','ways-label-editor','active')","UPDATE core.contents SET content_type='ways_label',source='ways-label-editor' WHERE id='note'","UPDATE core.contents SET source='other' WHERE id='label'","DELETE FROM core.contents WHERE id='label'","UPDATE public.showcases SET theme_json='{\"v\":2}' WHERE id='_manager_preview_state'","UPDATE public.showcases SET id='new' WHERE id='_manager_preview_state'","DELETE FROM public.showcases WHERE id='_manager_preview_state'","TRUNCATE core.games","TRUNCATE core.contents"])await blocked(sql);
 for(const sql of ["UPDATE core.contents SET status='published' WHERE id='note'","UPDATE public.showcases SET theme_json='{}' WHERE id='other'","INSERT INTO core.game_refs VALUES ('g','other')","SELECT count(*) FROM core.games"]){await db.exec(sql);checks++}
 await db.exec(await read('a32-thaw'));assert.equal(await state(),false);checks++;
 await db.exec("UPDATE core.games SET status='inactive';UPDATE public.showcases SET theme_json='{}' WHERE id='_manager_preview_state'");checks++;
 console.log('WAYS_A32_FREEZE_PROOF PASS checks='+checks+' blocked=17 unrelated=4');
}catch(e){console.log('WAYS_A32_FREEZE_PROOF FAILED code='+(e?.code||'assertion')+' checks='+checks);process.exitCode=1}
finally{await db.close()}
