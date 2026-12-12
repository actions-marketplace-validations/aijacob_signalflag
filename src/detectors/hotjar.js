import { hostIs, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'hotjar',
  name: 'Hotjar',
  category: 'analytics',
  globals: ['hj', '_hjSettings'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    if (hostIs(u.hostname, 'static.hotjar.com')) {
      const m = /\/c\/hotjar-(\d+)\.js$/.exec(u.pathname);
      if (m) return [{ vendor: 'hotjar', kind: 'library', tagId: m[1] }];
      return [];
    }
    if (hostIs(u.hostname, 'script.hotjar.com')) return [{ vendor: 'hotjar', kind: 'library', tagId: null }];
    if (hostIs(u.hostname, 'in.hotjar.com') || hostIs(u.hostname, 'insights.hotjar.com')) {
      const m = /\/sites\/(\d+)\/(visit-data|[\w-]+)/.exec(u.pathname);
      if (m) {
        return [
          {
            vendor: 'hotjar',
            kind: 'event',
            tagId: m[1],
            event: m[2],
            isPageView: m[2] === 'visit-data',
            params: {},
          },
        ];
      }
    }
    return [];
  },
};
