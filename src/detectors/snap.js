import { allParams, hostIs, parseJson, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'snap',
  name: 'Snap Pixel',
  category: 'ads',
  globals: ['snaptr'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    if (hostIs(u.hostname, 'sc-static.net') && /scevent\.min\.js$/.test(u.pathname)) {
      return [{ vendor: 'snap', kind: 'library', tagId: null }];
    }
    if (hostIs(u.hostname, 'tr.snapchat.com') || hostIs(u.hostname, 'tr-shadow.snapchat.com')) {
      if (/^\/cm\//.test(u.pathname)) return [{ vendor: 'snap', kind: 'echo', tagId: null }];
      if (!/^\/p\/?$/.test(u.pathname)) return [];
      const json = parseJson(req.postData);
      const p = json && typeof json === 'object' && !Array.isArray(json) ? json : allParams(req.url, req.postData);
      if (!p.pid || !p.ev) return [];
      const ev = String(p.ev);
      return [
        {
          vendor: 'snap',
          kind: 'event',
          tagId: String(p.pid),
          event: ev,
          isPageView: ev === 'PAGE_VIEW',
          eventId: p.client_dedup_id ? String(p.client_dedup_id) : null,
          value: p.price != null ? String(p.price) : null,
          currency: p.currency != null ? String(p.currency) : null,
          params: {},
        },
      ];
    }
    return [];
  },
};
