-- A32 CANDIDATE ONLY. Do not run in production without a separate review.
-- Scoped maintenance freeze, not a live writer ownership protocol.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE core.games,core.game_tags,core.game_refs,core.contents,public.showcases IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE core.ways_maintenance_control (
 id text PRIMARY KEY CHECK(id='ways-publication-v1'),
 frozen boolean NOT NULL DEFAULT false,
 changed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO core.ways_maintenance_control(id,frozen) VALUES ('ways-publication-v1',false);
CREATE FUNCTION core.ways_assert_not_frozen() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$
DECLARE is_frozen boolean;
BEGIN
 SELECT frozen INTO is_frozen FROM core.ways_maintenance_control WHERE id='ways-publication-v1' FOR SHARE;
 IF NOT FOUND OR is_frozen IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'ways_maintenance_frozen' USING ERRCODE='55000';
 END IF;
END;
$$;
CREATE FUNCTION core.ways_maintenance_row_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$
DECLARE relevant boolean := false;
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
 ELSE RAISE EXCEPTION 'ways_maintenance_unknown_scope'; END IF;
 IF relevant THEN PERFORM core.ways_assert_not_frozen(); END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION core.ways_maintenance_truncate_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,core AS $$
BEGIN PERFORM core.ways_assert_not_frozen(); RETURN NULL; END;
$$;
CREATE TRIGGER ways_maintenance_row BEFORE INSERT OR UPDATE OR DELETE ON core.games FOR EACH ROW EXECUTE FUNCTION core.ways_maintenance_row_guard('all');
CREATE TRIGGER ways_maintenance_truncate BEFORE TRUNCATE ON core.games FOR EACH STATEMENT EXECUTE FUNCTION core.ways_maintenance_truncate_guard();
ALTER TABLE core.games ENABLE ALWAYS TRIGGER ways_maintenance_row;
ALTER TABLE core.games ENABLE ALWAYS TRIGGER ways_maintenance_truncate;
CREATE TRIGGER ways_maintenance_row BEFORE INSERT OR UPDATE OR DELETE ON core.game_tags FOR EACH ROW EXECUTE FUNCTION core.ways_maintenance_row_guard('all');
CREATE TRIGGER ways_maintenance_truncate BEFORE TRUNCATE ON core.game_tags FOR EACH STATEMENT EXECUTE FUNCTION core.ways_maintenance_truncate_guard();
ALTER TABLE core.game_tags ENABLE ALWAYS TRIGGER ways_maintenance_row;
ALTER TABLE core.game_tags ENABLE ALWAYS TRIGGER ways_maintenance_truncate;
CREATE TRIGGER ways_maintenance_row BEFORE INSERT OR UPDATE OR DELETE ON core.game_refs FOR EACH ROW EXECUTE FUNCTION core.ways_maintenance_row_guard('steam');
CREATE TRIGGER ways_maintenance_truncate BEFORE TRUNCATE ON core.game_refs FOR EACH STATEMENT EXECUTE FUNCTION core.ways_maintenance_truncate_guard();
ALTER TABLE core.game_refs ENABLE ALWAYS TRIGGER ways_maintenance_row;
ALTER TABLE core.game_refs ENABLE ALWAYS TRIGGER ways_maintenance_truncate;
CREATE TRIGGER ways_maintenance_row BEFORE INSERT OR UPDATE OR DELETE ON core.contents FOR EACH ROW EXECUTE FUNCTION core.ways_maintenance_row_guard('labels');
CREATE TRIGGER ways_maintenance_truncate BEFORE TRUNCATE ON core.contents FOR EACH STATEMENT EXECUTE FUNCTION core.ways_maintenance_truncate_guard();
ALTER TABLE core.contents ENABLE ALWAYS TRIGGER ways_maintenance_row;
ALTER TABLE core.contents ENABLE ALWAYS TRIGGER ways_maintenance_truncate;
CREATE TRIGGER ways_maintenance_row BEFORE INSERT OR UPDATE OR DELETE ON public.showcases FOR EACH ROW EXECUTE FUNCTION core.ways_maintenance_row_guard('editor');
CREATE TRIGGER ways_maintenance_truncate BEFORE TRUNCATE ON public.showcases FOR EACH STATEMENT EXECUTE FUNCTION core.ways_maintenance_truncate_guard();
ALTER TABLE public.showcases ENABLE ALWAYS TRIGGER ways_maintenance_row;
ALTER TABLE public.showcases ENABLE ALWAYS TRIGGER ways_maintenance_truncate;
COMMIT;
