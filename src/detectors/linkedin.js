import { allParams, hostIs, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'linkedin',
  name: 'LinkedIn Insight Tag',
  category: 'ads',
  globals: ['lintrk', '_linkedin_data_partner_ids'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    if (hostIs(u.hostname, 'snap.licdn.com') && /insight\.min\.js$/.test(u.pathname)) {
      return [{ vendor: 'linkedin', kind: 'library', tagId: null }];
    }
    if (hostIs(u.hostname, 'px.ads.linkedin.com') && /^\/(collect|wa)\/?/.test(u.pathname)) {
      const p = allParams(req.url, req.postData);
      if (!p.pid) return [];
      const conv = p.conversionId || null;
      return [
        {
          vendor: 'linkedin',
          kind: 'event',
          tagId: p.pid,
          event: conv ? 'conversion:' + conv : 'PageView',
          isPageView: !conv,
          eventId: p.eventId || null,
          value: p.value ?? null,
          currency: p.currency ?? null,
          params: p.url ? { url: p.url } : {},
        },
      ];
    }
    return [];
  },
};
