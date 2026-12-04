import {neon} from '@neondatabase/serverless';
const PROJECT='wispy-recipe-34518010',BRANCH='br-noisy-boat-awncea92';
function ownerOk(owner){if(typeof owner?.revision!=='string'||!owner.revision||typeof owner?.etag!=='string'||!owner.etag)throw Error('ways_db_owner_invalid')}
export function guardSql(){
 if(process.env.VERCEL_ENV!=='production'||process.env.WAYS_EDITOR_URL||process.env.HARFWAY_CORE_API_URL)throw Error('ways_db_owner_environment');
 const url=process.env.WAYS_DATABASE_URL||process.env.DATABASE_URL||process.env.NEON_DATABASE_URL||process.env.POSTGRES_URL;
 if(!url)throw Error('ways_db_owner_environment');return neon(url);
}
export async function openDbOwner(owner,sql=guardSql()){
 ownerOk(owner);
 const rows=await sql`UPDATE core.ways_maintenance_control SET owner_revision=${owner.revision},owner_etag=${owner.etag},changed_at=now() WHERE id='ways-publication-v1' AND enforced AND NOT frozen AND owner_revision IS NULL AND owner_etag IS NULL AND current_setting('neon.project_id',true)=${PROJECT} AND current_setting('neon.branch_id',true)=${BRANCH} RETURNING id`;
 if(rows.length!==1)throw Error('ways_db_owner_open_failed');
}
export async function sealDbOwner(owner,sql=guardSql()){
 ownerOk(owner);
 const rows=await sql`UPDATE core.ways_maintenance_control SET owner_revision=NULL,owner_etag=NULL,changed_at=now() WHERE id='ways-publication-v1' AND enforced AND NOT frozen AND owner_revision=${owner.revision} AND owner_etag=${owner.etag} AND current_setting('neon.project_id',true)=${PROJECT} AND current_setting('neon.branch_id',true)=${BRANCH} RETURNING id`;
 if(rows.length!==1)throw Error('ways_db_owner_seal_failed');
}
export function ownerSql(sql,owner){
 if(!owner)return sql;
 ownerOk(owner);
 return async(strings,...values)=>{
  const [,rows]=await sql.transaction([sql`SELECT set_config('ways.owner_revision',${owner.revision},true),set_config('ways.owner_etag',${owner.etag},true)`,sql(strings,...values)]);
  return rows;
 };
}
