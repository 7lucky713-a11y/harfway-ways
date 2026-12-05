import assert from 'node:assert/strict';
import {getSql,readSnapshot} from '../api/_sales-snapshot-store.js';
import {verifyLocalWaysDb} from '../api/_ways-local-owner.js';
import salesCatalog from '../api/sales-catalog.js';
import {reconcileArticleScope} from '../lib/sale-article-scope.mjs';
import {sourceFenceQuery} from '../lib/archive-article-transaction.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='preview/infra-001-a107-article-scope-proof-20261205')process.exit(0);
const sql=getSql();await verifyLocalWaysDb(sql);
const snapshot=await readSnapshot(sql);
const revision='12345678-1234-1234-1234-123456789abc';
let status=200,catalog;
await salesCatalog({method:'GET',query:{},headers:{}},{setHeader(){},status(s){status=s;return this},json(v){catalog=v;return this}},{dailyRefresh:true});
assert.equal(status,200);assert.equal(catalog.summary.catalogComplete,true);assert.equal(catalog.summary.scrapsBackendOk,true);
const oldBy=new Map(snapshot.daily.rows.map(r=>[r.id,r]));
const target=catalog.rows.find(r=>oldBy.get(r.id)?.appid===r.appid&&r.appid&&oldBy.get(r.id)?.articleUrl&&r.articleUrl&&r.salvagedArticle?.status!=='draft');
assert.ok(target,'no suitable real linked article fixture');
const previous={...snapshot,metadata:{...snapshot.metadata,saleSourceRevision:revision,saleSourceDirty:true,manualInheritedDirty:false}};
let external=0;
const changed={...catalog,rows:catalog.rows.map(r=>r.id===target.id?{...r,title:r.title+' [synthetic]'}:r)};
const out=await reconcileArticleScope(previous,changed,revision,{allowedChangedIds:new Set([target.id]),lookup:async()=>{external++;throw Error('unexpected_lookup')},fetchSteam:async()=>{external++;throw Error('unexpected_steam')},fetchFan:async()=>{external++;throw Error('unexpected_fan')}});
assert.deepEqual(out.plan.changed,[target.id]);assert.equal(external,0);assert.equal(out.states,snapshot.states);
console.log('A107 real-data scope PASS '+JSON.stringify({catalogRows:catalog.rows.length,dailyRows:snapshot.daily.rows.length,changed:out.plan.changed.length,external,legacyStates:Object.keys(snapshot.states).length}));
// Execute the actual fence query against a session-local synthetic table only.
// All temp rows disappear on commit/rollback. Never reference a live source row.
const query=(strings,...args)=>sql.query(strings.join('PLACEHOLDER').split('PLACEHOLDER').map((v,i)=>i?v:'').join(''),args); // not used
function redirect(strings,...args){let q=strings[0];for(let i=0;i<args.length;i++)q+='$'+(i+1)+strings[i+1];return sql.query(q.replaceAll('core.contents','pg_temp.infra_lease_proof'),args)}
const setup=meta=>[sql`CREATE TEMP TABLE infra_lease_proof(id text,content_type text,source text,status text,metadata jsonb) ON COMMIT DROP`,sql`INSERT INTO infra_lease_proof VALUES ('runtime-sale-watch-live-v1','sale_snapshot','sale-watch','active',${JSON.stringify(meta)}::jsonb)`];
const rows=await sql.transaction([...setup({}),sourceFenceQuery(redirect,revision),sql`SELECT metadata FROM infra_lease_proof`]);
assert.equal(rows.at(-1)[0].metadata.saleSourceRevision,revision);assert.equal(rows.at(-1)[0].metadata.saleSourceDirty,true);
let blocked=false;try{await sql.transaction([...setup({dailyAttemptStartedAt:new Date().toISOString()}),sourceFenceQuery(redirect,revision)])}catch(e){if(e.code==='22012'||String(e.message).includes('division by zero'))blocked=true;else throw e}
assert.equal(blocked,true);
console.log('A107 real PostgreSQL temp-only fence PASS acquire and active-daily refusal');
