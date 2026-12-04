-- A37 candidate: operator-only recovery, not an automatic migration.
-- After verified freeze AND all old requests drained, bind exact observed
-- revision and ETag in a parameterized transaction. Never substitute by hand.
-- Run the UPDATE only after independently verifying that the R2 object is closed
-- with the same revision and ETag. If it differs, stop for investigation.
UPDATE core.ways_maintenance_control
SET owner_revision=NULL,owner_etag=NULL,changed_at=now()
WHERE id='ways-publication-v1' AND frozen AND enforced
 AND current_setting('neon.project_id',true)='wispy-recipe-34518010'
 AND current_setting('neon.branch_id',true)='br-noisy-boat-awncea92'
 AND owner_revision=$1 AND owner_etag=$2
RETURNING id, frozen, enforced, owner_revision IS NULL AND owner_etag IS NULL AS owner_empty;
-- Exactly one row required. No thaw. Run guarded maintenance recovery next.
