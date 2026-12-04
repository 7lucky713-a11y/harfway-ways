-- A33 candidate. Install only after A32 and a verified freeze.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE core.games,core.game_tags,core.game_refs,core.contents,public.showcases IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM core.ways_maintenance_control WHERE id='ways-publication-v1' AND frozen) THEN RAISE EXCEPTION 'ways_guard_requires_freeze'; END IF; END $$;
ALTER TABLE core.ways_maintenance_control ADD COLUMN enforced boolean NOT NULL DEFAULT false, ADD COLUMN owner_revision text, ADD COLUMN owner_etag text, ADD CONSTRAINT ways_owner_pair CHECK ((owner_revision IS NULL)=(owner_etag IS NULL));
CREATE FUNCTION core.ways_editor_public_projection(value jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(value->'games')='array' AND value#>'{_meta,version}'='2'::jsonb THEN
 (SELECT COALESCE(jsonb_agg(jsonb_build_array(ord,g) ORDER BY ord),'[]'::jsonb) FROM jsonb_array_elements(value->'games') WITH ORDINALITY AS x(g,ord) WHERE g->>'status'='published' AND (COALESCE(g->>'video','')<>'' OR COALESCE(g->>'video_url','')<>''))
 ELSE NULL END
$$;
CREATE FUNCTION core.ways_check_gate(require_owner boolean) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$
DECLARE c core.ways_maintenance_control%ROWTYPE;
BEGIN
 SELECT * INTO c FROM core.ways_maintenance_control WHERE id='ways-publication-v1' FOR SHARE;
 IF NOT FOUND OR c.frozen IS DISTINCT FROM false THEN RAISE EXCEPTION 'ways_maintenance_frozen' USING ERRCODE='55000'; END IF;
 IF require_owner AND c.enforced AND (c.owner_revision IS NULL OR c.owner_etag IS NULL OR current_setting('ways.owner_revision',true) IS DISTINCT FROM c.owner_revision OR current_setting('ways.owner_etag',true) IS DISTINCT FROM c.owner_etag) THEN RAISE EXCEPTION 'ways_publication_owner_required' USING ERRCODE='55000'; END IF;
END $$;
CREATE OR REPLACE FUNCTION core.ways_assert_not_frozen() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$ BEGIN PERFORM core.ways_check_gate(true); END $$;
CREATE OR REPLACE FUNCTION core.ways_maintenance_row_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$
DECLARE relevant boolean:=false; require_owner boolean:=true; old_public jsonb; new_public jsonb;
BEGIN
 IF TG_ARGV[0]='all' THEN relevant:=true;
 ELSIF TG_ARGV[0]='steam' THEN
  IF TG_OP<>'INSERT' THEN relevant:=relevant OR OLD.service IS NOT DISTINCT FROM 'steam'; END IF;
  IF TG_OP<>'DELETE' THEN relevant:=relevant OR NEW.service IS NOT DISTINCT FROM 'steam'; END IF;
 ELSIF TG_ARGV[0]='labels' THEN
  IF TG_OP<>'INSERT' THEN relevant:=relevant OR (OLD.content_type IS NOT DISTINCT FROM 'ways_label' AND OLD.source IS NOT DISTINCT FROM 'ways-label-editor'); END IF;
  IF TG_OP<>'DELETE' THEN relevant:=relevant OR (NEW.content_type IS NOT DISTINCT FROM 'ways_label' AND NEW.source IS NOT DISTINCT FROM 'ways-label-editor'); END IF;
 ELSIF TG_ARGV[0]='editor' THEN
  IF TG_OP<>'INSERT' THEN relevant:=relevant OR OLD.id IS NOT DISTINCT FROM '_manager_preview_state'; END IF;
  IF TG_OP<>'DELETE' THEN relevant:=relevant OR NEW.id IS NOT DISTINCT FROM '_manager_preview_state'; END IF;
  IF relevant AND TG_OP='UPDATE' AND OLD.id=NEW.id AND OLD.status=NEW.status THEN
   old_public:=core.ways_editor_public_projection(OLD.theme_json);new_public:=core.ways_editor_public_projection(NEW.theme_json);
   IF old_public IS NOT NULL AND old_public=new_public AND OLD.theme_json#>'{_meta,waysPublicationOwner}' IS NOT DISTINCT FROM NEW.theme_json#>'{_meta,waysPublicationOwner}' THEN require_owner:=false; END IF;
  END IF;
 ELSE RAISE EXCEPTION 'ways_maintenance_unknown_scope'; END IF;
 IF relevant THEN PERFORM core.ways_check_gate(require_owner); END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
COMMIT;
