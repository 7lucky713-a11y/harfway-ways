import { neon } from '@neondatabase/serverless';
import { steamAppIdFromUrl } from './_steam-sale-core.js';

const SCRAPS_BACKEND_URL = process.env.SCRAPS_RECOVERY_URL || 'https://harfway-scraps-recovery.vercel.app/api/scraps';
const SCRAPBOOK_PUBLIC_URL = process.env.SCRAPBOOK_PUBLIC_URL || 'https://harf-way-game-scrapbook.vercel.app/';
const CONTENT_REF_SERVICES = ['playlist','ways','playback','yorimichi','scrap','scraps','scrapbook'];

function getDatabaseUrl() {
  return (
    process.env.WAYS_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  );
}

const STORE_SERVICES = ['steam','nintendo','playstation','xbox','itch','dlsite','booth','google_play','app_store','epic','gog','gamejolt','unityroom','novelgame','freem','official','web'];

export async function fetchCatalogCore(sql) {
  const rows = await sql`
    WITH games AS (
      SELECT c.id,c.title,c.description,c.store_url,c.category,c.source_of_truth,c.tags,c.updated_at,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('service',r.service,'metadata',
          COALESCE((SELECT jsonb_object_agg(k,v) FROM jsonb_each(CASE WHEN jsonb_typeof(r.metadata)='object' THEN r.metadata ELSE '{}'::jsonb END) e(k,v)
            WHERE k IN ('thumbnail','thumbnailUrl','playlist_id','url','scrap','scrap_url','scrapUrl')),'{}'::jsonb)
          ) ORDER BY r.service,r.external_id) FROM core.game_refs r
          WHERE r.game_id=c.id AND r.service=ANY(${STORE_SERVICES}::text[])), '[]'::jsonb) AS refs
      FROM core.game_catalog c WHERE c.status='active'
      ORDER BY c.updated_at DESC,c.title ASC LIMIT 500
    ), content_refs AS (
      SELECT r.game_id,r.service,r.external_id,
        COALESCE((SELECT jsonb_object_agg(k,v) FROM jsonb_each(CASE WHEN jsonb_typeof(r.metadata)='object' THEN r.metadata ELSE '{}'::jsonb END) e(k,v)
          WHERE k IN ('thumbnail','thumbnailUrl','playlist_id','url','scrap','scrap_url','scrapUrl')),'{}'::jsonb) AS metadata
      FROM core.game_refs r WHERE r.service=ANY(${CONTENT_REF_SERVICES}::text[])
    ), articles AS (
      SELECT DISTINCT ON (l.game_id) l.game_id,c.url,c.title,c.status
      FROM core.content_game_links l JOIN core.contents c ON c.id=l.content_id
      WHERE c.content_type='article' AND c.source='archive-salvager' AND COALESCE(c.url,'')<>''
      ORDER BY l.game_id,CASE c.status WHEN 'published' THEN 0 WHEN 'reviewed' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END,
        COALESCE(c.published_at,c.updated_at) DESC NULLS LAST,c.updated_at DESC NULLS LAST
    )
    SELECT COALESCE((SELECT jsonb_agg(to_jsonb(g)-'updated_at' ORDER BY g.updated_at DESC,g.title ASC) FROM games g),'[]'::jsonb) AS games,
      COALESCE((SELECT jsonb_agg(to_jsonb(r)-'external_id' ORDER BY r.game_id,r.service,r.external_id) FROM content_refs r),'[]'::jsonb) AS content_refs,
      COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.game_id) FROM articles a),'[]'::jsonb) AS articles
  `;
  const row=rows[0];
  if(rows.length!==1||!Array.isArray(row?.games)||!Array.isArray(row.content_refs)||!Array.isArray(row.articles)||row.games.length>500)throw Error('catalog_core_invalid');
  const games=row.games.map(r=>({id:String(r.id||''),title:String(r.title||''),description:String(r.description||''),storeUrl:String(r.store_url||''),category:String(r.category||''),sourceOfTruth:String(r.source_of_truth||''),tags:Array.isArray(r.tags)?r.tags:[],refs:Array.isArray(r.refs)?r.refs:[]}));
  const contentRefs=new Map();
  for(const r of row.content_refs){const id=String(r.game_id||'');if(!id)continue;if(!contentRefs.has(id))contentRefs.set(id,[]);contentRefs.get(id).push({service:String(r.service||''),metadata:r.metadata&&typeof r.metadata==='object'?r.metadata:{}});}
  const salvagedArticles=new Map(row.articles.map(r=>[String(r.game_id||''),{url:String(r.url||''),title:String(r.title||''),status:String(r.status||'')}]));
  return {games,contentRefs,salvagedArticles};
}

function asArray(value) { return Array.isArray(value) ? value : []; }
function pickString(obj, keys) {
  for (const key of keys) {
    const value = obj?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}
export function unwrapScraps(payload,depth=0) {
  if (depth>4||!payload||typeof payload!=='object'||payload.ok===false||payload.success===false) throw Error('scraps_payload_invalid');
  if (Array.isArray(payload)) return payload;
  for (const key of ['scraps', 'rows', 'items', 'results', 'games']) if (Array.isArray(payload[key])) return payload[key];
  if (payload.data) return unwrapScraps(payload.data,depth+1);
  throw Error('scraps_payload_invalid');
}
function validContentUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || /store\.steampowered\.com/i.test(raw)) return '';
  try { const u = new URL(raw); return /^https?:$/.test(u.protocol) ? raw : ''; } catch { return ''; }
}

function normalizeScrap(raw, index) {
  const nested = raw?.game && typeof raw.game === 'object' ? raw.game : {};
  const merged = { ...nested, ...raw };
  const title = pickString(merged, ['post_title', 'game_title', 'gameTitle', 'title', 'name']);
  const explicitAppid = pickString(merged, ['appid', 'appId', 'app_id', 'steam_appid', 'steamAppId']);
  const steamCandidates = [
    pickString(merged, ['store', 'steam_url', 'steamUrl', 'store_url', 'storeUrl', 'sourceStore', 'overrideStore', 'game_url', 'gameUrl']),
    pickString(nested, ['store', 'steam_url', 'steamUrl', 'store_url', 'storeUrl', 'sourceStore', 'overrideStore'])
  ].filter(Boolean);
  let appid = /^\d+$/.test(explicitAppid) ? explicitAppid : '';
  let storeUrl = '';
  for (const candidate of steamCandidates) {
    const hit = steamAppIdFromUrl(candidate);
    if (hit) { appid = appid || hit; storeUrl = candidate; break; }
  }
  if (!storeUrl && appid) storeUrl = `https://store.steampowered.com/app/${appid}/`;
  const scrapUrl = [
    pickString(merged, ['scrap', 'scrap_url', 'scrapUrl', 'public_url', 'publicUrl', 'permalink', 'page_url', 'pageUrl', 'source_url', 'sourceUrl']),
    pickString(merged, ['url'])
  ].map(validContentUrl).find(Boolean) || SCRAPBOOK_PUBLIC_URL;
  const thumbnail = pickString(merged, ['post_thumbnail', 'thumbnail', 'thumbnailUrl', 'image', 'imageUrl', 'featured_image', 'featuredImage']);
  const rawTags = Array.isArray(merged.tags) ? merged.tags : typeof merged.tags === 'string' ? merged.tags.split(',') : [];
  const id = pickString(merged, ['id', 'post_id', 'postId', 'slug']) || `scrap-${index}`;
  return {
    id: `scrap:${id}`, title,
    description: pickString(merged, ['petit_summary', 'summary', 'description', 'excerpt', 'note']),
    storeUrl, articleUrl: '', salvagedArticle: null, category: pickString(merged, ['category']),
    tags: rawTags.map(String).map(x => x.trim()).filter(Boolean),
    appid: appid || null, steamUrl: appid ? `https://store.steampowered.com/app/${appid}/` : '',
    sources: ['scrap'], sourceOfTruth: 'scrapbook', thumbnail, playlists: [], scrapUrl
  };
}

export async function fetchScraps(timeoutMs=8000,send=fetch) {
  const startedAt=Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await send(SCRAPS_BACKEND_URL, {
      headers: { accept: 'application/json', 'user-agent': 'HARF-WAY-Sale-Watch/1.0' }, signal: controller.signal, cache: 'no-store'
    });
    if (!response.ok) throw new Error(`scraps_http_${response.status}`);
    const payload = await response.json();
    const rawRows = unwrapScraps(payload);
    const rows = rawRows.map(normalizeScrap).filter(row => row.title || row.appid);
    return { ok: true, rows, rawCount: rawRows.length, durationMs:Date.now()-startedAt };
  } catch (error) {
    const m=String(error?.message||'');
    const reason=['AbortError','TimeoutError'].includes(error?.name)?'timeout':/^scraps_http_[45]\d\d$/.test(m)?m:m==='scraps_payload_invalid'||error?.name==='SyntaxError'?'scraps_payload_invalid':'fetch_failed';
    const durationMs=Date.now()-startedAt;
    console.error('[sales-catalog] scraps fetch failed',reason,durationMs);
    return { ok: false, rows: [], rawCount: 0, error:reason,durationMs };
  } finally { clearTimeout(timer); }
}

function contentSources(game, hasSalvagedArticle = false) {
  const out = new Set();
  const add = value => {
    const v = String(value || '').toLowerCase();
    if (!v || v === 'steam') return;
    if (v === 'archive-salvager' || v === 'archive' || v.includes('article')) return;
    if (v === 'ways' || v === 'playback') out.add('ways');
    else if (v === 'playlist') out.add('playlist');
    else if (v === 'yorimichi') out.add('yorimichi');
    else if (v === 'scrap' || v === 'scraps' || v === 'scrapbook') out.add('scrap');
    else out.add(v);
  };
  add(game.sourceOfTruth);
  for (const ref of asArray(game.refs)) add(ref?.service);
  if (hasSalvagedArticle) out.add('article');
  return [...out];
}
function refMetadata(game, service) { return asArray(game.refs).filter(ref => String(ref?.service || '').toLowerCase() === service).map(ref => ref?.metadata || {}); }
function thumbnailFromRefs(game) {
  for (const ref of asArray(game.refs)) { const value = String(ref?.metadata?.thumbnail || ref?.metadata?.thumbnailUrl || '').trim(); if (value) return value; }
  return '';
}
function keyTitle(value) { return String(value || '').trim().toLocaleLowerCase('ja-JP').replace(/[\s\u3000]+/g, ' '); }
function mergeScraps(coreRows, scrapRows) {
  const rows = coreRows.map(row => ({ ...row, sources: [...new Set(row.sources || [])] }));
  const byApp = new Map(rows.filter(r => r.appid).map(r => [String(r.appid), r]));
  const byTitle = new Map(rows.filter(r => r.title).map(r => [keyTitle(r.title), r]));
  for (const scrap of scrapRows) {
    let target = scrap.appid ? byApp.get(String(scrap.appid)) : null;
    if (!target && scrap.title) target = byTitle.get(keyTitle(scrap.title)) || null;
    if (target) {
      target.sources = [...new Set([...(target.sources || []), 'scrap'])];
      if (!target.scrapUrl) target.scrapUrl = scrap.scrapUrl;
      if (!target.thumbnail && scrap.thumbnail) target.thumbnail = scrap.thumbnail;
      if (!target.appid && scrap.appid) {
        target.appid = scrap.appid; target.steamUrl = scrap.steamUrl; target.storeUrl = scrap.storeUrl; byApp.set(String(scrap.appid), target);
      }
      continue;
    }
    rows.push(scrap);
    if (scrap.appid) byApp.set(String(scrap.appid), scrap);
    if (scrap.title) byTitle.set(keyTitle(scrap.title), scrap);
  }
  return rows;
}

export default async function handler(req, res, internal=null) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'index, follow');
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  try {
    const databaseUrl=getDatabaseUrl();
    if(!databaseUrl)throw Error('database_not_configured');
    const [{games,contentRefs,salvagedArticles},scraps]=await Promise.all([
      fetchCatalogCore(neon(databaseUrl)),
      fetchScraps(internal?.dailyRefresh===true?20000:8000)
    ]);
    const coreRows = games.map(game => {
      const gameId = String(game.id || '');
      const enrichedGame = { ...game, refs: [...asArray(game.refs), ...asArray(contentRefs.get(gameId))] };
      const storeUrl = String(enrichedGame.storeUrl || '');
      const appid = steamAppIdFromUrl(storeUrl);
      const playlistMeta = refMetadata(enrichedGame, 'playlist');
      const salvagedArticle = salvagedArticles.get(gameId) || null;
      const articleUrl = String(salvagedArticle?.url || '');
      const scrapMeta = [...refMetadata(enrichedGame, 'scrap'), ...refMetadata(enrichedGame, 'scraps'), ...refMetadata(enrichedGame, 'scrapbook')];
      const scrapUrl = scrapMeta.map(meta => validContentUrl(meta?.url || meta?.scrap || meta?.scrap_url || meta?.scrapUrl || '')).find(Boolean) || '';
      return {
        id: gameId, title: String(enrichedGame.title || ''), description: String(enrichedGame.description || ''), storeUrl, articleUrl,
        salvagedArticle: salvagedArticle ? { title: salvagedArticle.title, status: salvagedArticle.status, url: articleUrl } : null,
        category: String(enrichedGame.category || ''), tags: Array.isArray(enrichedGame.tags) ? enrichedGame.tags.map(String).filter(Boolean) : [], appid,
        steamUrl: appid ? `https://store.steampowered.com/app/${appid}/` : '', sources: contentSources(enrichedGame, Boolean(salvagedArticle)),
        sourceOfTruth: String(enrichedGame.sourceOfTruth || ''), thumbnail: thumbnailFromRefs(enrichedGame),
        playlists: playlistMeta.map(meta => String(meta?.playlist_id || '')).filter(Boolean), scrapUrl
      };
    });
    const rows = mergeScraps(coreRows, scraps.rows);
    const coreComplete = games.length < 500;
    const catalogComplete = coreComplete && scraps.ok === true;
    if (catalogComplete && internal?.dailyRefresh !== true) {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    }
    const sourceCounts = {};
    for (const row of rows) for (const source of row.sources || []) sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    const steamLinked = rows.filter(row => row.appid).length;
    const articleRows = rows.filter(row => row.salvagedArticle);
    const articleWithoutSteam = articleRows.filter(row => !row.appid && row.articleUrl).length;
    const scrapRows = rows.filter(row => (row.sources || []).includes('scrap'));
    const scrapSteamLinked = scrapRows.filter(row => row.appid).length;
    return res.status(200).json({
      ok: true, source: 'shared-content-core + content-refs + scraps-recovery', articlePolicy: 'archive-salvager-only', scrapPolicy: 'scraps-recovery + core refs',
      updatedAt: new Date().toISOString(),
      summary: {
        coreComplete,
        catalogComplete,
        total: rows.length, steamLinked, articleRows: articleRows.length, articleWithoutSteam,
        scrapRows: scrapRows.length, scrapSteamLinked, scrapsBackendRaw: scraps.rawCount, scrapsBackendOk: scraps.ok, ...(internal?.dailyRefresh===true?{scrapsDiagnostic:{ok:scraps.ok,reason:scraps.error||null,durationMs:scraps.durationMs,rawCount:scraps.rawCount}}:{}), sourceCounts
      },
      rows
    });
  } catch (error) {
    console.error('[sales-catalog]', error?.message || error);
    return res.status(503).json({ ok: false, error: 'sale_catalog_unavailable' });
  }
}
