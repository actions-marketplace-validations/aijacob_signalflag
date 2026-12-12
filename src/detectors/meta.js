import { allParams, hostIs, pickParams, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'meta',
  name: 'Meta Pixel',
  category: 'ads',
  globals: ['fbq', '_fbq'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    const host = u.hostname;

    if (hostIs(host, 'connect.facebook.net')) {
      const cfg = /\/signals\/config\/(\d+)/.exec(u.pathname);
      if (cfg) return [{ vendor: 'meta', kind: 'init', tagId: cfg[1] }];
      if (/\/fbevents(\.[\w.]+)?\.js$/.test(u.pathname)) {
        return [{ vendor: 'meta', kind: 'library', tagId: null }];
      }
      return [];
    }

    if (hostIs(host, 'facebook.com') && /^\/tr\/?$/.test(u.pathname)) {
      const p = allParams(req.url, req.postData);
      if (!p.id || !p.ev) return [];
      const custom = pickParams(p, /^cd\[(.+)\]$/);
      const userData = pickParams(p, /^ud\[(.+)\]$/);
      /** @type {Record<string, string>} */
      const params = {};
      for (const [k, v] of Object.entries(custom)) params[k] = v;
      for (const [k, v] of Object.entries(userData)) params['ud.' + k] = v;
      if (p.dl) params.dl = p.dl;
      if (p.rl) params.rl = p.rl;
      return [
        {
          vendor: 'meta',
          kind: 'event',
          tagId: p.id,
          event: p.ev,
          isPageView: p.ev === 'PageView',
          eventId: p.eid || null,
          value: custom.value ?? null,
          currency: custom.currency ?? null,
          params,
        },
      ];
    }
    return [];
  },
};
