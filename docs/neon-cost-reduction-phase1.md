# Neon cost reduction — Phase 1 release candidate (2026-12-01)

Base production commit: 1ecce6182e33977dc7d6ba004bfc035337edc2b4
Source: preview/neon-cost-reduction-20261124, docs/neon-cost-reduction-phase1.md (blob 331c31a0a37083d29a7adb033212840daec7e398).
User reported returning to Vercel Pro on 2026-12-01; production release remains separate approval.

Scope: exactly five previously prepared public API changes. Existing cron configuration retained (no Hobby workaround). No private data/auth, analytics, ad accounting, schema or DB setting changes.
TTL: core games and sale catalog 600s (successful nondegraded production responses); notes/words 300s; sitemap 3600s. Preview no-store for affected routes. Existing 24h latest feed unchanged.
Freshness: published content may remain cached for TTL. Before production approval verify emergency cache invalidation procedure; never add private drafts to shared cache. No bulk cache-busting.
Baseline from Neon 2026-11-01 through 2026-12-01 exclusive UTC: org 142.0722 CU-h, playback 136.2056 CU-h, main 126.6975 CU-h, old ad branch 9.5081 CU-h. Nov 28–30 UTC main 11.9708 CU-h, 72/72 nonzero hourly buckets. Cause per API not yet measured.
Checks: build READY; preview public route status/payload/headers and no-store; error/redirect/404 no-store; ensure private paths unchanged. Production after explicit approval: repeat identical GETs, HIT/Age, privacy, freshness and emergency unpublish/invalidation; compare 3–7 complete UTC days and equal traffic windows; 30% initial target not guaranteed. Revert if regression. Do not release cron changes or Editing Lab in this phase.
