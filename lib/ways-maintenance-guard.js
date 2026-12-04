// Operator-only checks; no production reader uses this module.
const P='wispy-recipe-34518010',B='br-noisy-boat-awncea92';
export async function readMaintenanceGuard(sql){
 const rows=await sql`SELECT current_setting('neon.project_id',true) AS project_id,current_setting('neon.branch_id',true) AS branch_id,frozen,enforced,owner_revision,owner_etag,(SELECT count(*)::int FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='A' AND tgname IN ('ways_maintenance_row','ways_maintenance_truncate') AND tgrelid IN ('core.games'::regclass,'core.game_tags'::regclass,'core.game_refs'::regclass,'core.contents'::regclass,'public.showcases'::regclass)) AS guards FROM core.ways_maintenance_control WHERE id='ways-publication-v1'`;
 const r=rows[0];if(rows.length!==1||r.project_id!==P||r.branch_id!==B||r.guards!==10)throw Error('ways_maintenance_guard_invalid');
 return {frozen:r.frozen,enforced:r.enforced,ownerRevision:r.owner_revision,ownerETag:r.owner_etag};
}
export async function assertFrozenEmpty(sql){
 const c=await readMaintenanceGuard(sql);
 if(c.frozen!==true||c.ownerRevision!==null||c.ownerETag!==null)throw Error('ways_maintenance_not_frozen_empty');
 return c;
}
