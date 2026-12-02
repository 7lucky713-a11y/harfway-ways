import assert from 'node:assert/strict';
import {buildArchiveCreateQueries} from '../lib/archive-create-queries.js';
const sql=(strings,...params)=>({text:strings.join('?'),params});
const input={gameId:'g',title:'Example',storeUrl:'https://example.invalid',articleUrl:'',links:[{service:'steam',externalId:'1',url:'https://example.invalid',primary:true},{service:'itch',externalId:'2',url:'https://example.invalid/2'}]};
const q=buildArchiveCreateQueries(sql,input);assert.equal(q.length,4);assert.match(q[0].text,/INSERT INTO core.games/);assert.ok(q.slice(1,3).every(x=>/INSERT INTO core.game_refs/.test(x.text)&&!x.text.includes('ON CONFLICT')));assert.ok(q.slice(1,3).every(x=>x.params[2]==='g'));assert.match(q[3].text,/SELECT id,title/);assert.equal(buildArchiveCreateQueries(sql,{...input,links:[]}).length,2);console.log('ARCHIVE_CREATE_PROOF 6/6 PASS');
