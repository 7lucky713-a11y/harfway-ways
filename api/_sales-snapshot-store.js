import {editorRevisionGuard} from '../lib/sale-editor-revision-guard.js';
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

export async function readSnapshot() {
  const sql = getSql();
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
      AND COALESCE(metadata->>'manualRevision','') = ${previous.metadata?.manualRevision||''}
      AND COALESCE(metadata->>'waysStateRevision','') = ${previous.metadata?.waysStateRevision||''}
      AND COALESCE(metadata->>'waysEventClaimRevision','') = ${previous.metadata?.waysEventClaimRevision||''}
    RETURNING id
  `;
  return rows.length === 1;
}

export async function writeSnapshot(snapshot, metadata = {}, previous) {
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

  const meta = {
    version: SALES_SNAPSHOT_VERSION,
    country: 'JP',
    currency: 'JPY',
    ...metadata,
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
      AND COALESCE(metadata->>'manualRevision','') = ${previous.metadata?.manualRevision||''}
      AND COALESCE(metadata->>'waysStateRevision','') = ${previous.metadata?.waysStateRevision||''}
      AND COALESCE(metadata->>'waysEventClaimRevision','') = ${previous.metadata?.waysEventClaimRevision||''}
    RETURNING id
  `;
  if(rows.length!==1)throw Error('sale_snapshot_write_conflict');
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

// A source edit and this statement MUST commit in the same transaction.
// Keep a bounded union of dirty IDs. 21 means overflow: daily full rebuild only.
export function lockManualSnapshotQuery(sql) {
  return sql`SELECT id FROM core.contents WHERE id=${SALES_SNAPSHOT_ID}
    AND content_type='sale_snapshot' AND source='sale-watch' AND status='active' FOR UPDATE`;
}

export function markManualDirtyQuery(sql,gameIds,revision,articleUrl=null,wayId=null,wayIntent=null) {
  if (!Array.isArray(gameIds)||gameIds.length>100||(!gameIds.length&&!articleUrl&&!wayId)||gameIds.some(id=>typeof id!=='string'||!id||id.length>500)||typeof revision!=='string'||!revision||(articleUrl!==null&&(typeof articleUrl!=='string'||!articleUrl||articleUrl.length>4000)))throw Error('manual_marker_invalid');
  if(wayId!==null&&(typeof wayId!=='string'||!wayId||wayId.length>500))throw Error('manual_way_id_invalid');
  if(wayIntent!==null&&(!wayId||!['unlink','link'].includes(wayIntent)))throw Error('manual_way_intent_invalid');
  return sql`
    UPDATE core.contents
    SET metadata=COALESCE(metadata,'{}'::jsonb) || jsonb_build_object(
      'waysUnlinkedIds', CASE
        WHEN ${wayIntent}::text IS NULL THEN COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb)
        WHEN ${wayIntent}::text='link' THEN COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb)-${wayId}::text
        ELSE (SELECT COALESCE(jsonb_agg(u.id ORDER BY u.id),'[]'::jsonb)
          FROM (SELECT DISTINCT x.id FROM (
            SELECT jsonb_array_elements_text(COALESCE(metadata->'waysUnlinkedIds','[]'::jsonb)) AS id
            UNION ALL SELECT ${wayId}::text
          ) x) u)
        END,
      'manualRevision', ${revision}::text,
      'manualDirtyIds', (
        SELECT COALESCE(jsonb_agg(d.id ORDER BY d.id),'[]'::jsonb)
        FROM (SELECT DISTINCT x.id FROM (
          SELECT jsonb_array_elements_text(COALESCE(metadata->'manualDirtyIds','[]'::jsonb)) AS id
          UNION ALL SELECT unnest(${gameIds}::text[]) AS id
          UNION ALL SELECT l.game_id AS id
            FROM core.content_game_links l JOIN core.contents a ON a.id=l.content_id
            WHERE a.url=${articleUrl} AND a.content_type='article' AND a.source='archive-salvager'
          UNION ALL SELECT r.game_id AS id FROM core.game_refs r WHERE r.service='ways' AND r.external_id=${wayId}
        ) x ORDER BY x.id LIMIT 21) d
      )
    )
    WHERE id=${SALES_SNAPSHOT_ID} AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
    RETURNING id
  `;
}

// Preserve daily generation time, legacy state, and daily-attempt reservation.
// Match both the exact body and the mutation revision; no automatic retry.
export async function saveManualDaily(previous,daily,revision,{clearWays=false,publication=null,eventRevision=null}={}) {
  const editorGuard=editorRevisionGuard(previous?.metadata,clearWays,eventRevision);
  if(publication!==null&&(publication.revision!==revision||!['manual','editor'].includes(publication.kind)))throw Error('manual_publication_stamp_invalid');
  if (!previous||typeof previous[READ_BODY]!=='string'||!revision||previous.metadata?.manualRevision!==revision)throw Error('manual_delta_precondition');
  const sql=getSql();
  const rows=await sql`
    UPDATE core.contents SET
      body_text=jsonb_set(body_text::jsonb,'{daily}',${JSON.stringify(daily)}::jsonb,false)::text,
      metadata=metadata || jsonb_build_object('manualDirtyIds','[]'::jsonb,'manualDeltaUpdatedAt',now()::text)
        || CASE WHEN ${clearWays}::boolean THEN jsonb_build_object('waysDirtyIds','[]'::jsonb) ELSE '{}'::jsonb END
        || CASE WHEN ${publication!==null}::boolean THEN jsonb_build_object('publicationRevision',${publication?.revision||''}::text,'publicationKind',${publication?.kind||''}::text) ELSE '{}'::jsonb END
    WHERE id=${SALES_SNAPSHOT_ID} AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
      AND body_text=${previous[READ_BODY]} AND metadata->>'manualRevision'=${revision}
      AND COALESCE(metadata->>'dailyAttemptDay','')=${previous.metadata?.dailyAttemptDay||''}
      AND COALESCE(metadata->>'dailyAttemptStartedAt','')=${previous.metadata?.dailyAttemptStartedAt||''}
      AND COALESCE(metadata->>'waysStateRevision','')=${editorGuard.state}
      AND COALESCE(metadata->>'waysEventClaimRevision','')=${editorGuard.claim}
      AND (${clearWays}::boolean OR jsonb_array_length(COALESCE(metadata->'waysDirtyIds','[]'::jsonb))=0)
    RETURNING id
  `;
  if(rows.length!==1)throw Error('manual_delta_write_conflict');
}

export function guardDailyWaysQuery(sql,previous,day,startedAt) {
  if(!previous||typeof previous[READ_BODY]!=='string')throw Error('daily_ways_precondition');
  return sql`SELECT 1 / CASE WHEN EXISTS (
    SELECT 1 FROM core.contents WHERE id=${SALES_SNAPSHOT_ID}
      AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
      AND body_text=${previous[READ_BODY]}
      AND COALESCE(metadata->>'manualRevision','')=${previous.metadata?.manualRevision||''}
      AND COALESCE(metadata->>'waysStateRevision','')=${previous.metadata?.waysStateRevision||''}
      AND COALESCE(metadata->>'waysEventClaimRevision','')=${previous.metadata?.waysEventClaimRevision||''}
      AND metadata->>'dailyAttemptDay'=${day} AND metadata->>'dailyAttemptStartedAt'=${startedAt}
  ) THEN 1 ELSE 0 END AS daily_ways_guard`;
}

export function claimWaysEditorEventQuery(sql,previous,eventRevision){
  if(!previous||typeof previous[READ_BODY]!=='string'||!eventRevision)throw Error('ways_event_precondition');
  // The transaction must roll back if this guard fails, before creating any links.
  return sql`SELECT 1 / CASE WHEN EXISTS (
    SELECT 1 FROM core.contents WHERE id=${SALES_SNAPSHOT_ID}
      AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
      AND body_text=${previous[READ_BODY]}
      AND metadata->>'manualRevision'=${previous.metadata?.manualRevision||''}
      AND metadata->>'waysStateRevision'=${eventRevision}
      AND COALESCE(metadata->>'waysEventClaimRevision','')<>${eventRevision}
      AND COALESCE(metadata->>'dailyAttemptDay','')=${previous.metadata?.dailyAttemptDay||''}
      AND COALESCE(metadata->>'dailyAttemptStartedAt','')=${previous.metadata?.dailyAttemptStartedAt||''}
  ) THEN 1 ELSE 0 END AS ways_event_guard`;
}
export function reserveWaysEditorEventQuery(sql,eventRevision){
  return sql`UPDATE core.contents SET metadata=metadata||jsonb_build_object('waysEventClaimRevision',${eventRevision}::text)
    WHERE id=${SALES_SNAPSHOT_ID} AND content_type='sale_snapshot' AND source='sale-watch' AND status='active'
    RETURNING id`;
}
