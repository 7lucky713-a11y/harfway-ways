import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a33-owner-proof-20261204')throw Error('proof_scope');
const db=new PGlite();
const read=name=>readFile(new URL('../db/ways-maintenance/'+name+'.sql',import.meta.url),'utf8');
let checks=0;
const block=async sql=>{await assert.rejects(()=>db.exec(sql),e=>e.code==='55000');checks++};
try{
 await db.exec(`CREATE SCHEMA core;CREATE TABLE core.games(id text primary key,status text);CREATE TABLE core.game_tags(game_id text,tag text);CREATE TABLE core.game_refs(game_id text,service text);CREATE TABLE core.contents(id text primary key,content_type text,source text,status text);CREATE TABLE public.showcases(id text primary key,status text,theme_json jsonb);INSERT INTO core.games VALUES ('g','active');INSERT INTO core.game_refs VALUES ('g','steam');INSERT INTO core.contents VALUES ('l','ways_label','ways-label-editor','active'),('n','note','private-game-notes','draft');INSERT INTO public.showcases VALUES ('_manager_preview_state','private','{"_meta":{"version":2},"games":[{"id":"p","status":"published","video":"https://example.invalid/p"},{"id":"d","status":"draft"}]}');SET neon.project_id='wispy-recipe-34518010';SET neon.branch_id='br-noisy-boat-awncea92';`);
 await db.exec(await read('a32-install'));
 await db.exec(await read('a32-freeze'));
 await db.exec(await read('a33-owner-guard'));
 await db.exec("UPDATE core.ways_maintenance_control SET enforced=true");
 await db.exec(await read('a32-thaw'));checks++;
 await block("UPDATE core.games SET status='inactive'");
 await block("INSERT INTO core.game_tags VALUES ('g','x')");
 await block("DELETE FROM core.game_refs WHERE service='steam'");
 await block("UPDATE core.contents SET status='inactive' WHERE id='l'");
 await block("UPDATE public.showcases SET theme_json=jsonb_set(theme_json,'{games,0,status}','\"draft\"') WHERE id='_manager_preview_state'");
 await block("TRUNCATE core.games");
 await db.exec("UPDATE core.contents SET status='published' WHERE id='n';UPDATE public.showcases SET theme_json=jsonb_set(theme_json,'{games,1,title}','\"draft edit\"') WHERE id='_manager_preview_state'");checks+=2;
 await db.exec("UPDATE core.ways_maintenance_control SET owner_revision='a',owner_etag='e'");
 await block("UPDATE core.games SET status='inactive'");
 await db.exec("BEGIN;SELECT set_config('ways.owner_revision','a',true),set_config('ways.owner_etag','e',true);UPDATE core.games SET status='inactive';UPDATE public.showcases SET theme_json=jsonb_set(theme_json,'{games,0,status}','\"draft\"') WHERE id='_manager_preview_state';COMMIT");checks+=2;
 await block("UPDATE core.games SET status='active'");
 await db.exec("UPDATE core.ways_maintenance_control SET owner_revision=NULL,owner_etag=NULL");
 await assert.rejects(async()=>{try{await db.exec("BEGIN;SELECT set_config('ways.owner_revision','a',true),set_config('ways.owner_etag','e',true);UPDATE core.games SET status='active';COMMIT")}catch(e){await db.exec("ROLLBACK");throw e}},e=>e.code==='55000');checks++;
 console.log('WAYS_A33_DB_PROOF PASS checks='+checks+' unowned=8 scoped=2 draft_note=2');
}catch(e){console.log('WAYS_A33_DB_PROOF FAILED code='+(e?.code||'assertion')+' checks='+checks);process.exitCode=1}
finally{await db.close()}
