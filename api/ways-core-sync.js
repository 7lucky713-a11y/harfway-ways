import { neon } from '@neondatabase/serverless';
import { lockManualSnapshotQuery,guardDailyWaysQuery } from './_sales-snapshot-store.js';
import { validateWaysState,normalizeUnlinkedWays,planDailyWaysActions } from '../lib/sale-ways-delta.js';

const EDITOR_URL = process.env.WAYS_EDITOR_URL || 'https://harfway-playback-editor.vercel.app';
const PRODUCTION_BASE = 'https://harfway-playback.vercel.app';

function text(value, max = 4000) {
  return String(value || '').trim().slice(0, max);
}

function array(value) {
  return Array.isArray(value) ? value : [];
}

function environment() {
  return String(process.env.VERCEL_ENV || 'development');
}

function databaseUrl() {
  return (
    process.env.WAYS_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  );
}

function steamAppId(value = '') {
  const match = text(value, 4000).match(/store\.steampowered\.com\/app\/(\d+)/i);
  return match ? match[1] : '';
}

export function normalizeWay(game = {}, index = 0) {
  const storeUrl = text(game.storeUrl || game.store_url, 4000);
  return {
    id: text(game.id || `game-${index}`, 500),
    title: text(game.title, 1000),
    description: text(game.description, 4000),
    category: text(game.category, 1000),
    storeUrl,
    steamAppId: steamAppId(storeUrl),
    videoUrl: text(game.video || game.video_url, 4000),
    status: text(game.status, 100)
  };
}

async function fetchWays() {
  const key = text(process.env.WAYS_EDITOR_ADMIN_KEY, 1000);
  if (!key) throw new Error('WAYS_EDITOR_ADMIN_KEY_missing');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let data;
  try {
    const response = await fetch(`${EDITOR_URL}/api/proxy?target=${encodeURIComponent('state')}`, {
      cache: 'no-store', signal: controller.signal,
      headers: { accept: 'application/json', 'x-showcase-admin-key': key }
    });
    data = await response.json();
    if (!response.ok) throw new Error(data?.error || `editor_state_${response.status}`);
    validateWaysState(data?.state);
  } finally { clearTimeout(timer); }

  return data.state.games;
}

function buildIndexes(coreGames) {
  const byWays = new Map();
  const bySteam = new Map();
  const steamConflicts = new Set();

  for (const game of coreGames) {
    const gameId = text(game?.id, 500);
    if (!gameId) continue;

    for (const ref of array(game?.refs)) {
      const service = text(ref?.service, 100).toLowerCase();
      const externalId = text(ref?.externalId || ref?.external_id, 500);
      if (service === 'ways' && externalId) byWays.set(externalId, game);
    }

    const ids = new Set();
    const fromStore = steamAppId(game?.storeUrl || game?.store_url || '');
    if (fromStore) ids.add(fromStore);
    for (const ref of array(game?.refs)) {
      if (text(ref?.service, 100).toLowerCase() === 'steam') {
        const externalId = text(ref?.externalId || ref?.external_id, 100);
        if (externalId) ids.add(externalId);
        const fromUrl = steamAppId(ref?.externalUrl || ref?.external_url || '');
        if (fromUrl) ids.add(fromUrl);
      }
    }

    for (const id of ids) {
      if (bySteam.has(id) && bySteam.get(id)?.id !== gameId) steamConflicts.add(id);
      else bySteam.set(id, game);
    }
  }

  for (const id of steamConflicts) bySteam.delete(id);
  return { byWays, bySteam, steamConflicts };
}

async function previewCoreGames() {
  const key = text(process.env.WAYS_EDITOR_ADMIN_KEY, 1000);
  if (!key) throw new Error('WAYS_EDITOR_ADMIN_KEY_missing');
  const response = await fetch(`${PRODUCTION_BASE}/api/db-master-core-link`, {
    cache: 'no-store',
    headers: {
      accept: 'application/json',
      'x-showcase-admin-key': key
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) throw new Error(data?.error || `production_core_link_${response.status}`);
  return array(data.coreGames);
}

async function productionCoreGames(sql) {
  const rows = await sql`
    SELECT
      g.id, g.title, g.store_url, g.status,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'service', r.service,
          'externalId', r.external_id,
          'externalUrl', r.external_url,
          'metadata', r.metadata
        ) ORDER BY r.service, r.external_id)
        FROM core.game_refs r
        WHERE r.game_id = g.id
      ), '[]'::jsonb) AS refs
    FROM core.games g
    WHERE g.status = 'active'
    ORDER BY g.updated_at DESC, g.title ASC
    LIMIT 2000
  `;

  if(rows.length>=2000)throw Error('ways_core_scope_limit');
  return rows.map((row) => ({
    id: text(row.id, 500),
    title: text(row.title, 1000),
    storeUrl: text(row.store_url, 4000),
    status: text(row.status, 100),
    refs: array(row.refs)
  }));
}

function planActions(ways, coreGames) {
  const indexes = buildIndexes(coreGames);
  const items = ways.map((way) => {
    const linked = indexes.byWays.get(way.id) || null;
    if (linked) {
      return {
        wayId: way.id,
        title: way.title,
        steamAppId: way.steamAppId,
        action: 'already-linked',
        coreGameId: text(linked.id, 500),
        coreTitle: text(linked.title, 1000)
      };
    }

    if (indexes.steamConflicts.has(way.steamAppId)) {
      return {
        wayId: way.id,
        title: way.title,
        steamAppId: way.steamAppId,
        action: 'conflict',
        coreGameId: '',
        coreTitle: ''
      };
    }

    const steamMatch = indexes.bySteam.get(way.steamAppId) || null;
    if (steamMatch) {
      return {
        wayId: way.id,
        title: way.title,
        steamAppId: way.steamAppId,
        action: 'link-existing',
        coreGameId: text(steamMatch.id, 500),
        coreTitle: text(steamMatch.title, 1000)
      };
    }

    return {
      wayId: way.id,
      title: way.title,
      steamAppId: way.steamAppId,
      action: 'create-and-link',
      coreGameId: `game-ways-steam-${way.steamAppId}`,
      coreTitle: way.title
    };
  });

  const summary = items.reduce((out, item) => {
    out.total += 1;
    out[item.action] = (out[item.action] || 0) + 1;
    return out;
  }, { total: 0, 'already-linked': 0, 'link-existing': 0, 'create-and-link': 0, conflict: 0 });

  return { items, summary };
}

function ensureProductionCron(req) {
  if (environment() !== 'production') return;
  const secret = text(process.env.CRON_SECRET, 2000);
  if (!secret) {
    const error = new Error('cron_secret_not_configured');
    error.status = 503;
    throw error;
  }
  if (text(req.headers.authorization, 3000) !== `Bearer ${secret}`) {
    const error = new Error('unauthorized_cron');
    error.status = 401;
    throw error;
  }
}

// Shared guarded link mutations; caller must hold snapshot lock and validate revision.
export function buildWaysLinkQueries(sql,ways,pending){
  const queries=[];
    const byId=new Map(ways.map(w=>[w.id,w]));
    for(const item of pending){
      const w=byId.get(item.wayId),id=item.coreGameId;
      const steamMeta={source:'ways-auto-sync',label:'Steam',name:w.title,primary:true};
      const wayMeta={source:'ways-auto-sync',title:w.title,video_url:w.videoUrl,store_url:w.storeUrl,linked_at:new Date().toISOString(),link_method:item.action};
      if(item.action==='create-and-link')queries.push(sql`
        INSERT INTO core.games(id,title,description,store_url,article_url,category,status,source_of_truth,updated_at)
        VALUES (${id},${w.title},${w.description},${w.storeUrl},'',${w.category},'active','ways-editor',now())
        ON CONFLICT(id) DO NOTHING
      `);
      queries.push(sql`SELECT 1 / CASE WHEN EXISTS (
        SELECT 1 FROM core.games WHERE id=${id} AND status='active'
          AND store_url ~* ${'^https://store[.]steampowered[.]com/app/'+w.steamAppId+'(/|$)'}
      ) THEN 1 ELSE 0 END AS ways_game_guard`);
      queries.push(sql`
        INSERT INTO core.game_refs(service,external_id,game_id,external_url,metadata,updated_at)
        VALUES ('steam',${w.steamAppId},${id},${w.storeUrl},${JSON.stringify(steamMeta)}::jsonb,now())
        ON CONFLICT(service,external_id) DO NOTHING
      `);
      queries.push(sql`
        INSERT INTO core.game_refs(service,external_id,game_id,external_url,metadata,updated_at)
        VALUES ('ways',${w.id},${id},${PRODUCTION_BASE+'/?game='+encodeURIComponent(w.id)},${JSON.stringify(wayMeta)}::jsonb,now())
        ON CONFLICT(service,external_id) DO NOTHING
      `);
      queries.push(sql`SELECT 1 / CASE WHEN
        EXISTS (SELECT 1 FROM core.game_refs WHERE service='ways' AND external_id=${w.id} AND game_id=${id})
        AND EXISTS (SELECT 1 FROM core.game_refs WHERE service='steam' AND external_id=${w.steamAppId} AND game_id=${id})
        THEN 1 ELSE 0 END AS ways_ref_guard`);
    }

  return queries;
}

// Called only from the authenticated daily writer after reserving its attempt.
// The snapshot lock serializes writes against DB MASTER link/unlink operations.
export async function runDailyWaysSync(previous,day,startedAt){
  if(environment()!=='production')throw Error('daily_ways_production_only');
  const raw=await fetchWays();
  const ways=raw.map(normalizeWay).filter(w=>w.status==='published'&&w.videoUrl&&w.steamAppId);
  const url=databaseUrl();if(!url)throw Error('core_database_not_configured');
  const sql=neon(url),core=await productionCoreGames(sql);
  const unlinked=normalizeUnlinkedWays(previous.metadata?.waysUnlinkedIds);
  const plan=planDailyWaysActions(ways,core,unlinked);
  if(plan.summary.conflict||!plan.summary.total)return {ok:false,summary:plan.summary,applied:0};
  const pending=plan.items.filter(i=>['link-existing','create-and-link'].includes(i.action));
  if(pending.length>100)throw Error('ways_daily_change_limit');
  if(pending.length){
    const queries=[lockManualSnapshotQuery(sql),guardDailyWaysQuery(sql,previous,day,startedAt)];
    queries.push(...buildWaysLinkQueries(sql,ways,pending));
    await sql.transaction(queries);
  }
  // Never send editor raw state through a public HTTP response.
  return {ok:true,summary:plan.summary,applied:pending.length,verifiedWays:raw,unlinked};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });

  try {
    ensureProductionCron(req);
    if(environment()==='production')return res.status(409).json({ok:false,error:'use_reserved_daily_writer'});
    const ways = (await fetchWays()).map(normalizeWay).filter(w=>w.status==='published'&&w.videoUrl&&w.steamAppId);

    if (environment() !== 'production') {
      const coreGames = await previewCoreGames();
      const plan = planActions(ways, coreGames);
      return res.status(200).json({
        ok: true,
        environment: environment(),
        mode: 'preview-dry-run',
        productionMutationEnabled: false,
        summary: plan.summary,
        pending: plan.items.filter((item) => item.action !== 'already-linked'),
        examples: plan.items.slice(0, 20)
      });
    }

    return res.status(409).json({ok:false,error:'use_reserved_daily_writer'});
  } catch (error) {
    const status = Number(error?.status) || 500;
    console.error('[ways-core-sync]', error?.message || error);
    return res.status(status).json({ ok: false, error: text(error?.message || error, 1000) || 'ways_core_sync_failed' });
  }
}
