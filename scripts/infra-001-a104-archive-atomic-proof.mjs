import assert from 'node:assert/strict';
import {saveArchiveArticleAtomic,deleteArchiveArticleAtomic} from '../lib/archive-article-transaction.mjs';
import {runArticleMutation,manualArticlePublicationEnabled} from '../api/_sale-article-mutation.js';
// This proof exercises the disabled path even in an enabled production build.
delete process.env.SALE_MANUAL_ARTICLE_ENABLED;
let transactions=0,queries=[],failure=false;
const sql=(s,...p)=>({sql:s.join('?'),params:p});
sql.transaction=async q=>{transactions++;queries=q;if(failure)throw Error('atomic_failure');return q.map((x,i)=>i===q.length-1?[{id:'content:test',title:'test'}]:[])};
const a={contentId:'content:test',title:'test',url:'https://harf-way.com/test/',publishedAt:null,excerpt:'e',bodyText:'text',featuredImageUrl:'',status:'reviewed',metadata:{}};
const links=[{gameId:'game:1',excerpt:'test',score:80,source:'test'}],assets=[{id:'asset:test',url:'https://harf-way.com/image.png',alt:'test',sortOrder:0,featured:false}];
assert.equal(manualArticlePublicationEnabled(),false);
const saved=await runArticleMutation(sql,true,o=>saveArchiveArticleAtomic(sql,a,links,assets,o));
assert.equal(saved.mutation.id,'content:test');assert.equal(transactions,1);assert.equal(queries.length,7);
assert.ok(queries.every(q=>!q.sql.includes('saleSourceRevision')));assert.match(queries[0].sql,/core.contents.content_type='article'/);assert.match(queries[1].sql,/archive_scope_guard/);
assert.match(queries[2].sql,/DELETE FROM core.content_game_links/);assert.match(queries[3].sql,/INSERT INTO core.content_game_links/);assert.match(queries[4].sql,/DELETE FROM core.content_assets/);assert.match(queries[5].sql,/INSERT INTO core.content_assets/);
await runArticleMutation(sql,true,o=>deleteArchiveArticleAtomic(sql,a.url,o));assert.equal(transactions,2);assert.equal(queries.length,1);assert.match(queries[0].sql,/FOR UPDATE/);assert.match(queries[0].sql,/source='archive-salvager'/);
failure=true;await assert.rejects(()=>runArticleMutation(sql,true,o=>saveArchiveArticleAtomic(sql,a,links,assets,o)),/atomic_failure/);assert.equal(transactions,3);
console.log('A104 archive atomic PASS one transaction, source scope, link/asset order, delete lock, failure propagation, manual publication disabled');
