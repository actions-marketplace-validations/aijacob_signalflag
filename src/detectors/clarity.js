import { hostIs, safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'clarity',
  name: 'Microsoft Clarity',
  category: 'analytics',
  globals: ['clarity'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u || !hostIs(u.hostname, 'clarity.ms')) return [];
    const tag = /^\/tag\/([a-z0-9]+)/i.exec(u.pathname);
    if (tag) return [{ vendor: 'clarity', kind: 'library', tagId: tag[1] }];
    if (/^\/s\/.+\.js$/.test(u.pathname)) return [{ vendor: 'clarity', kind: 'library', tagId: null }];
    if (/^\/collect\/?$/.test(u.pathname)) {
      // The project ID is inside a compressed body; it is filled in from the
      // loader on the same page by the classifier.
      return [{ vendor: 'clarity', kind: 'event', tagId: null, event: 'collect', isPageView: false, params: {} }];
    }
    return [];
  },
};
