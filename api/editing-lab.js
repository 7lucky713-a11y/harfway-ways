import { neon } from '@neondatabase/serverless';
import { archiveDatabaseConfig, authorizeArchiveRequest, requestAdminKey } from './archive-core.js';

const PROJECT = 'wispy-recipe-34518010';
const PROD = 'br-noisy-boat-awncea92';
const PREVIEW = 'br-bold-butterfly-aw2ztgbd';
const EMPTY = { records: [], assets: [], meta: {} };
const fields = ['observations','ideas','relation','title','concept','reflection'];
const modes = ["combine","third","common","context"];
const types = ['material','idea','concept','method','reference'];
const states = ['unclassified','candidate','adopted','published'];
const str = (v,n=24000) => typeof v === 'string' && v.length <= n;
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
const safeId = v => str(v,512) && v.length > 0 && !['__proto__','prototype','constructor'].includes(v);
function validState(d) {
  if (!obj(d) || Object.keys(d).sort().join(',') !== 'assets,meta,records') return false;
  if (!Array.isArray(d.records) || !Array.isArray(d.assets) || !obj(d.meta)) return false;
  if (d.records.length>5000 || d.assets.length>5000 || Object.keys(d.meta).length>25000) return false;
  if (new Set(d.records.map(r=>r?.id)).size!==d.records.length || new Set(d.assets.map(a=>a?.id)).size!==d.assets.length) return false;
  return d.records.every(r=>obj(r)&&safeId(r.id)&&str(r.date,64)&&modes.includes(r.mode)&&Array.isArray(r.pair)&&r.pair.length===2&&r.pair.every(v=>str(v,1000))&&obj(r.fields)&&fields.every(k=>str(r.fields[k]))&&Array.isArray(r.checks)&&r.checks.length===4&&r.checks.every(v=>typeof v==='boolean'))
    && d.assets.every(a=>obj(a)&&safeId(a.id)&&types.includes(a.type)&&['title','body','source','tags','date'].every(k=>str(a[k]))&&a.title.trim())
    && Object.entries(d.meta).every(([k,v])=>safeId(k)&&obj(v)&&typeof v.favorite==='boolean'&&states.includes(v.status)&&str(v.tags));
}
async function auth(req, production) {
  const key=requestAdminKey(req);
  if (!key) return {ok:false,status:401};
  if (production) return authorizeArchiveRequest(req);
  // Existing archive helper deliberately skips auth in Preview. Do not inherit that bypass.
  try {
    const url=process.env.WAYS_EDITOR_URL || 'https://harfway-playback-editor.vercel.app';
    const response=await fetch(url+'/api/proxy?target=state',{cache:'no-store',redirect:'error',headers:{accept:'application/json','x-showcase-admin-key':key}});
    return {ok:response.ok,status:response.ok?200:401};
  } catch { return {ok:false,status:502}; }
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  if (!['GET','POST'].includes(req.method)) return res.status(405).json({ok:false,error:'method_not_allowed'});
  const production=process.env.VERCEL_ENV==='production';
  try {
    const a=await auth(req,production);
    if(!a.ok) return res.status(a.status||401).json({ok:false,error:'authentication_failed'});
    const url=production?archiveDatabaseConfig().url:process.env.SINGLE_GAME_KIT_PREVIEW_DATABASE_URL;
    if(!url) return res.status(503).json({ok:false,error:'database_not_configured'});
    const sql=neon(url);
    const [identity]=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,to_regclass('editing_lab.state')::text AS table_name`;
    if(identity?.project_id!==PROJECT || identity?.branch_id!==(production?PROD:PREVIEW) || !identity?.table_name) return res.status(503).json({ok:false,error:'database_not_ready'});
    if(req.method==='GET'){
      const [row]=await sql`SELECT revision,data FROM editing_lab.state WHERE id=1`;
      return res.status(200).json({ok:true,revision:row?Number(row.revision):0,data:row?.data||EMPTY,environment:production?'production':'preview'});
    }
    let body;
    try {body=typeof req.body==='string'?JSON.parse(req.body):req.body;} catch{return res.status(400).json({ok:false,error:'invalid_json'});}
    if(!obj(body)||!Number.isSafeInteger(body.revision)||body.revision<0||!validState(body.data)) return res.status(400).json({ok:false,error:'invalid_state'});
    const serialized=JSON.stringify(body.data);
    if(Buffer.byteLength(serialized,'utf8')>2_000_000) return res.status(413).json({ok:false,error:'state_too_large'});
    const rows=body.revision===0
      ?await sql`INSERT INTO editing_lab.state(id,revision,data) VALUES(1,1,CAST(${serialized} AS jsonb)) ON CONFLICT(id) DO NOTHING RETURNING revision`
      :await sql`UPDATE editing_lab.state SET revision=revision+1,data=CAST(${serialized} AS jsonb),updated_at=now() WHERE id=1 AND revision=${body.revision} RETURNING revision`;
    if(!rows.length) return res.status(409).json({ok:false,error:'revision_conflict'});
    return res.status(200).json({ok:true,revision:Number(rows[0].revision)});
  } catch(e) {
    console.error('[editing-lab]',e?.code||'request_failed');
    return res.status(500).json({ok:false,error:'request_failed'});
  }
}
