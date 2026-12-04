// One SQL statement: update the editor state and label definition together.
// No remote manager POST (which would acquire a nested R2 owner).
export async function saveLabelAtomically(sql,{before,next,key,name,description,id}){
 const rows=await sql`
 WITH existing AS (
  SELECT id,metadata FROM core.contents
  WHERE content_type='ways_label' AND source='ways-label-editor' AND metadata->>'key'=${key}
 ), changed AS (
  UPDATE public.showcases SET theme_json=${next}::jsonb,status='private',updated_at=now()
  WHERE id='_manager_preview_state' AND theme_json=${before}::jsonb AND theme_json#>'{_meta,version}'='2'::jsonb
   AND current_setting('neon.project_id',true)='wispy-recipe-34518010'
   AND current_setting('neon.branch_id',true)='br-noisy-boat-awncea92'
   AND (SELECT count(*) FROM existing)<=1
   AND NOT EXISTS (SELECT 1 FROM core.contents WHERE content_type='ways_label' AND source='ways-label-editor' AND status='active'
    AND (lower(title)=lower(${name}) OR lower(COALESCE(metadata->>'key',''))=lower(${name})) AND COALESCE(metadata->>'key','')<>${key})
   AND NOT EXISTS (SELECT 1 FROM core.contents WHERE id=${id} AND NOT EXISTS(SELECT 1 FROM existing WHERE existing.id=core.contents.id))
  RETURNING id
 ), written AS (
  INSERT INTO core.contents(id,content_type,title,url,excerpt,body_text,featured_image_url,status,source,metadata,created_at,updated_at)
  SELECT COALESCE((SELECT id FROM existing LIMIT 1),${id}),'ways_label',${name},'ways-label://'||COALESCE((SELECT id FROM existing LIMIT 1),${id}),${description},'','','active','ways-label-editor',
    COALESCE((SELECT metadata FROM existing LIMIT 1),'{}'::jsonb)||jsonb_build_object('key',${name}::text),now(),now()
  FROM changed
  ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,excerpt=EXCLUDED.excerpt,status='active',source='ways-label-editor',metadata=EXCLUDED.metadata,updated_at=now()
  RETURNING id
 ) SELECT (SELECT count(*)::int FROM changed) AS editor_count,(SELECT count(*)::int FROM written) AS label_count
 `;
 if(rows.length!==1||Number(rows[0].editor_count)!==1||Number(rows[0].label_count)!==1)throw Error('ways_label_atomic_conflict');
 return {committed:true};
}
