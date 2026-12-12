import { allParams, safeUrl } from '../util/params.js';

const YANDEX_HOST = /^mc\.(yandex\.[a-z.]+|webvisor\.(org|com))$/;

/** @type {import('./types.js').Detector} */
export default {
  id: 'yandex',
  name: 'Yandex Metrika',
  category: 'analytics',
  globals: ['ym'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u || !YANDEX_HOST.test(u.hostname)) return [];
    if (/\/metrika\/tag(_ww)?\.js$/.test(u.pathname)) return [{ vendor: 'yandex', kind: 'library', tagId: null }];

    // /watch/<id>/1 is the cookie-sync redirect of a hit already reported.
    const resync = /^\/watch\/(\d+)\/\d+/.exec(u.pathname);
    if (resync) return [{ vendor: 'yandex', kind: 'echo', tagId: resync[1] }];
    const watch = /^\/watch\/(\d+)/.exec(u.pathname);
    if (watch) {
      const p = allParams(req.url, req.postData);
      const pageUrl = p['page-url'] || '';
      const info = p['browser-info'] || '';
      let event = 'hit';
      let isPageView = false;
      if (pageUrl.startsWith('goal://')) {
        event = 'goal:' + pageUrl.replace(/^goal:\/\/[^/]*\//, '');
      } else if (/(^|:)pv:1(:|$)/.test(info)) {
        event = 'pageview';
        isPageView = true;
      } else if (/(^|:)ar:1(:|$)/.test(info)) {
        event = 'params';
      }
      /** @type {Record<string, string>} */
      const params = {};
      if (pageUrl && !pageUrl.startsWith('goal://')) params['page-url'] = pageUrl;
      return [{ vendor: 'yandex', kind: 'event', tagId: watch[1], event, isPageView, params }];
    }
    const wv = /^\/webvisor\/(\d+)/.exec(u.pathname);
    if (wv) return [{ vendor: 'yandex', kind: 'echo', tagId: wv[1] }];
    return [];
  },
};
