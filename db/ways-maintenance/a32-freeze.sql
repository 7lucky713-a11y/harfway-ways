-- A32 CANDIDATE ONLY. Requires explicit operational approval and installed guards.
-- Acquire locks before updating the control row; fail rather than wait indefinitely.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_setting('neon.project_id',true) IS DISTINCT FROM 'wispy-recipe-34518010'
 OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-noisy-boat-awncea92'
 THEN RAISE EXCEPTION 'ways_maintenance_wrong_database'; END IF;
END $$;
LOCK TABLE core.games,core.game_tags,core.game_refs,core.contents,public.showcases IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='A' AND tgname IN ('ways_maintenance_row','ways_maintenance_truncate')
 AND tgrelid IN ('core.games'::regclass,'core.game_tags'::regclass,'core.game_refs'::regclass,'core.contents'::regclass,'public.showcases'::regclass))<>10
 THEN RAISE EXCEPTION 'ways_maintenance_guard_missing'; END IF;
 UPDATE core.ways_maintenance_control SET frozen=true,changed_at=now() WHERE id='ways-publication-v1' AND frozen=false;
 IF NOT FOUND THEN RAISE EXCEPTION 'ways_maintenance_state_conflict'; END IF;
END $$;
COMMIT;
SELECT id,frozen,changed_at FROM core.ways_maintenance_control WHERE id='ways-publication-v1';
