import {loadCandidatesWithCounts,chooseWithCounts} from '../lib/ads-fair-selection.js';
import {
  cors,
  getSql,
  cleanPlacement,
  cleanSid,
  cleanTags,
  loadRule,
  normalizeCampaign,
  compareCandidates,
} from './ads-fair-core.js';

function cleanCampaignId(value) {
  const id = String(value || '').trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : '';
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'method_not_allowed' });

  const placement = cleanPlacement(req.query?.placement);
  if (!placement) return res.status(400).json({ ok: false, error: 'invalid_placement' });

  const sid = cleanSid(req.query?.sid);
  const tags = cleanTags(req.query?.tags);
  const avoidCampaignId = cleanCampaignId(req.query?.avoid);

  try {
    const sql = getSql();
    const rule = await loadRule(sql, placement);
    if (!rule.enabled) {
      return res.status(200).json({
        ok: true,
        ad: null,
        placement,
        tags,
        frequencyBlocked: false,
        pacing: 'fair-v2',
        rotation: { avoidCampaignId, applied: false, fallback: false },
        rule: { everyNItems: rule.everyNItems, sessionCap: rule.sessionCap },
      });
    }

    const candidates=await loadCandidatesWithCounts(sql,placement,sid);
    const now=Date.now();
    candidates.sort((a,b)=>compareCandidates(a.campaign,b.campaign,tags,now));
    const {chosen,frequencyBlocked,rotationFallback,rotationApplied}=chooseWithCounts(candidates,avoidCampaignId,rule.sessionCap);

    return res.status(200).json({
      ok: true,
      ad: normalizeCampaign(chosen),
      placement,
      tags,
      frequencyBlocked,
      pacing: 'fair-v2',
      candidateCount: candidates.length,
      rotation: {
        avoidCampaignId,
        applied: rotationApplied,
        fallback: rotationFallback,
      },
      rule: { everyNItems: rule.everyNItems, sessionCap: rule.sessionCap },
    });
  } catch (error) {
    const notConfigured = error?.code === 'ADS_DB_NOT_CONFIGURED';
    console.error('[ads-fair-serve]', placement, notConfigured ? 'not_configured' : String(error?.message || error));
    return res.status(notConfigured ? 503 : 500).json({
      ok: false,
      error: notConfigured ? 'ads_database_not_configured' : 'ads_temporarily_unavailable',
    });
  }
}
