import {sourceRevision,sourceFenceMetadata,sourcePending} from '../lib/sale-source-fence.js';
import { neon } from '@neondatabase/serverless';

export const SALES_SNAPSHOT_ID = 'runtime-sale-watch-live-v1';
export const SALES_SNAPSHOT_URL = 'runtime://sale-watch/live-v1';
export const SALES_SNAPSHOT_VERSION = 1;
const READ_BODY = Symbol('snapshot_read_body');
// Daily refresh after WAYS sync at 06:10 JST; allow a two-hour buffer.
export const SALES_PUBLIC_MAX_AGE_HOURS = 26;

export function getDatabaseUrl() {
  return (
    process.env.WAYS_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  );
}

export function getSql() {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) throw new Error('database_url_missing');
  return neon(databaseUrl);
}

function safeJson(value, fallback) {
  try {
    if (!value) return fallback;
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function emptySnapshot() {
  return {
    version: SALES_SNAPSHOT_VERSION,
    cursor: 0,
    cycle: 0,
    states: {},
    generatedAt: null,
    catalogUpdatedAt: null,
  };
}

export async function readSnapshot(sql=getSql()) {
  const rows = await sql`
    SELECT id, body_text, metadata, updated_at
    FROM core.contents
    WHERE id = ${SALES_SNAPSHOT_ID}
      AND content_type = 'sale_snapshot'
      AND source = 'sale-watch'
      AND status = 'active'
    LIMIT 1
  `;

  if (!rows.length) return null;
  const row = rows[0];
  // Fail closed if the existing record is corrupt; never silently bootstrap.
  let snapshot;
  try { snapshot = typeof row.body_text === 'string' ? JSON.parse(row.body_text) : row.body_text; }
  catch { throw Error('sale_snapshot_corrupt'); }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || snapshot.version !== SALES_SNAPSHOT_VERSION || !snapshot.states || typeof snapshot.states !== 'object' || Array.isArray(snapshot.states)) throw Error('sale_snapshot_corrupt');
  const metadata = safeJson(row.metadata, {});
  const result = {
    ...emptySnapshot(),
    ...snapshot,
    states: snapshot.states && typeof snapshot.states === 'object' ? snapshot.states : {},
    metadata,
    updatedAt: row.updated_at || null,
  };
  if (typeof row.body_text !== 'string') throw Error('sale_snapshot_body_type');
  Object.defineProperty(result, READ_BODY, {value:row.body_text});
  return result;
}

// Reserve one attempt per JST day before any upstream work. The price body and
// updated_at remain unchanged; reservation is retained on failure. No retry.
export async function claimDailyAttempt(previous, day, startedAt) {
  if (!previous || typeof previous[READ_BODY] !== 'string') throw Error('daily_claim_requires_existing_snapshot');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(startedAt))) throw Error('daily_claim_invalid');
  const sql = getSql();
  const rows = await sql`
    UPDATE core.contents
    SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
      'dailyAttemptDay', ${day}::text, 'dailyAttemptStartedAt', ${startedAt}::text)
    WHERE id = ${SALES_SNAPSHOT_ID} AND content_type = 'sale_snapshot'
      AND source = 'sale-watch' AND status = 'active'
      AND body_text = ${previous[READ_BODY]}
      AND COALESCE(metadata->>'dailyAttemptDay', '') < ${day}
      AND COALESCE(metadata->>'saleSourceRevision', '') = ${sourceRevision(previous.metadata)}
    RETURNING id
  `;
  return rows.length === 1;
}

export function snapshotEvidence(snapshot){
 if(!snapshot||typeof snapshot[READ_BODY]!=='string'||!snapshot.metadata||typeof snapshot.metadata!=='object'||Array.isArray(snapshot.metadata))throw Error('sale_snapshot_evidence_invalid');
 return {snapshot,body:snapshot[READ_BODY]};
}

export async function readClaimedSnapshot(previous,day,startedAt,read=readSnapshot) {
  if(!previous||typeof previous[READ_BODY]!=='string')throw Error('daily_claim_requires_existing_snapshot');
  const current=await read();
  if(!current||current[READ_BODY]!==previous[READ_BODY]||current.metadata?.dailyAttemptDay!==day||current.metadata?.dailyAttemptStartedAt!==startedAt)throw Error('daily_post_sync_conflict');
  sourceFenceMetadata(current.metadata);
  return current;
}

export async function writeSnapshot(snapshot, metadata = {}, previous, owner=null) {
  if(previous!==null && (typeof previous!=='object'||typeof previous[READ_BODY]!=='string'))throw Error('snapshot_write_precondition_required');
  const sql = getSql();
  const now = new Date().toISOString();
  const bodyText = JSON.stringify({
    version: SALES_SNAPSHOT_VERSION,
    cursor: Number(snapshot.cursor || 0),
    cycle: Number(snapshot.cycle || 0),
    states: snapshot.states && typeof snapshot.states === 'object' ? snapshot.states : {},
    generatedAt: snapshot.generatedAt || now,
    catalogUpdatedAt: snapshot.catalogUpdatedAt || null,
    ...(snapshot.daily ? {daily:snapshot.daily} : {}),
  });

  if(owner&&(!previous||previous.metadata?.saleSourceRevision!==owner.revision||previous.metadata?.saleSourceDirty!==true||!owner.etag||metadata.dailyStatus!=='updated'||metadata.catalogMode!=='complete'||metadata.failedChecks!==0||sourcePending({...previous.metadata,saleSourceDirty:false})))throw Error('daily_publication_incomplete');
  const meta = {
    version: SALES_SNAPSHOT_VERSION,
    country: 'JP',
    currency: 'JPY',
    ...metadata,
    ...sourceFenceMetadata(previous?.metadata),
    ...(owner?{saleSourceDirty:false,publicationRevision:owner.revision,publicationKind:'daily',publicationOwnerETag:owner.etag}:{}),
    generatedAt: snapshot.generatedAt || now,
  };

  // Match the exact previously observed body, not a rounded JS timestamp.
  // Missing row is an explicit create-only operation. No automatic retry.
  const rows = previous === null ? await sql`
    INSERT INTO core.contents (
      id, content_type, title, url, published_at, excerpt, body_text,
      featured_image_url, status, source, metadata, created_at, updated_at
    ) VALUES (
      ${SALES_SNAPSHOT_ID},
      'sale_snapshot',
      'SALE WATCH live snapshot',
      ${SALES_SNAPSHOT_URL},
      NOW(),
      'Precomputed current Steam sale snapshot for HARF-WAY reader surfaces.',
      ${bodyText},
      '',
      'active',
      'sale-watch',
      ${JSON.stringify(meta)}::jsonb,
      NOW(),
      NOW()
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id
  ` : await sql`
    UPDATE core.contents SET
      title = 'SALE WATCH live snapshot',
      url = ${SALES_SNAPSHOT_URL},
      published_at = NOW(),
      excerpt = 'Precomputed current Steam sale snapshot for HARF-WAY reader surfaces.',
      body_text = ${bodyText},
      metadata = ${JSON.stringify(meta)}::jsonb,
      updated_at = NOW()
    WHERE id = ${SALES_SNAPSHOT_ID}
      AND content_type = 'sale_snapshot' AND source = 'sale-watch' AND status = 'active'
      AND body_text = ${previous[READ_BODY]}
      AND metadata->>'dailyAttemptDay' = ${metadata.dailyAttemptDay || ''}
      AND metadata->>'dailyAttemptStartedAt' = ${metadata.dailyAttemptStartedAt || ''}
      AND COALESCE(metadata->>'saleSourceRevision', '') = ${sourceRevision(previous.metadata)}
      AND metadata = ${JSON.stringify(previous.metadata)}::jsonb
    RETURNING id
  `;
  if(rows.length!==1)throw Error('sale_snapshot_write_conflict');
  if(owner)return {committed:true,revision:owner.revision,kind:'daily',daily:snapshot.daily,states:snapshot.states};
}

export function snapshotSaleItems(snapshot, maxAgeHours = SALES_PUBLIC_MAX_AGE_HOURS) {
  const cutoff = Date.now() - Math.max(1, Number(maxAgeHours || SALES_PUBLIC_MAX_AGE_HOURS)) * 60 * 60 * 1000;
  return Object.values(snapshot?.states || {})
    .filter((item) => {
      if (!item?.onSale) return false;
      const checked = Date.parse(item.checkedAt || '');
      return Number.isFinite(checked) && checked >= cutoff;
    })
    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ja'));
}

// Read only sale candidates for the public strip, not all prices or internal metadata.
// JSON (not JSONB) preserves the order of the stored state object.
export async function readPublicSaleSnapshot(sql=getSql()) {
  const rows=await sql`
    WITH snapshot AS (
      SELECT body_text::json AS body, updated_at
      FROM core.contents
      WHERE id=${SALES_SNAPSHOT_ID} AND content_type='sale_snapshot'
        AND source='sale-watch' AND status='active'
      LIMIT 1
    )
    SELECT json_typeof(body) AS body_type, body->'version' AS version,
      json_typeof(body->'states') AS states_type, body->'generatedAt' AS generated_at,
      updated_at,
      (SELECT COALESCE(json_agg(value ORDER BY ord),'[]'::json)
       FROM json_each(CASE WHEN json_typeof(body->'states')='object'
                           THEN body->'states' ELSE '{}'::json END) WITH ORDINALITY AS s(key,value,ord)
       WHERE value->'onSale' IS NOT NULL
         AND (value->'onSale')::jsonb NOT IN ('false'::jsonb,'null'::jsonb,'0'::jsonb,'""'::jsonb)
      ) AS candidates
    FROM snapshot`;
  if(!rows.length)return null;
  const r=rows[0];
  if(rows.length!==1||r.body_type!=='object'||r.version!==SALES_SNAPSHOT_VERSION||r.states_type!=='object'||!Array.isArray(r.candidates))throw Error('sale_snapshot_corrupt');
  return {generatedAt:r.generated_at||null,updatedAt:r.updated_at||null,states:r.candidates};
}
