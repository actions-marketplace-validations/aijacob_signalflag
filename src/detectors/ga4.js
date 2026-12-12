import { allParams, hostIs, parseBodyLines, pickParams, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'ga4',
  name: 'Google tag / GA4',
  category: 'analytics',
  globals: ['gtag'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];

    if (hostIs(u.hostname, 'googletagmanager.com') && u.pathname === '/gtag/js') {
      const id = u.searchParams.get('id') || '';
      if (/^(G|GT)-/.test(id)) return [{ vendor: 'ga4', kind: 'library', tagId: id }];
      return [];
    }

    // GA4 hits go to /g/collect on google-analytics.com, on regional hosts,
    // or on a first-party server-side tagging domain.
    if (!/\/g\/collect$/.test(u.pathname)) return [];
    const shared = allParams(req.url, null);
    const lines = parseBodyLines(req.postData);
    const events = lines.length ? lines.map((l) => ({ ...shared, ...l })) : [shared];

    /** @type {import('./types.js').Hit[]} */
    const hits = [];
    for (const p of events) {
      if (!p.tid || !/^G-/.test(p.tid) || !p.en) continue;
      const params = {
        ...pickParams(p, /^ep\.(.+)$/),
        ...pickParams(p, /^epn\.(.+)$/),
      };
      if (p.dl) params.dl = p.dl;
      if (p.dr) params.dr = p.dr;
      hits.push({
        vendor: 'ga4',
        kind: 'event',
        tagId: p.tid,
        event: p.en,
        isPageView: p.en === 'page_view',
        eventId: null,
        value: params.value ?? null,
        currency: p.cu || params.currency || null,
        params,
        consent: p.gcs || p.gcd ? { gcs: p.gcs, gcd: p.gcd } : null,
      });
    }
    return hits;
  },
};
