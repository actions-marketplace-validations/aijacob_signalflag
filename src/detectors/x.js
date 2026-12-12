import { allParams, hostIs, safeUrl } from '../util/params.js';

/**
 * The events parameter looks like [["pageview",{}]] or [["tw-abc-def",{"value":"1"}]].
 * @param {string|undefined} raw
 * @returns {{name: string, data: Record<string, any>}|null}
 */
function firstEvent(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
      return { name: String(parsed[0][0]), data: parsed[0][1] || {} };
    }
  } catch {
    // fall through
  }
  return null;
}

/** @type {import('./types.js').Detector} */
export default {
  id: 'x',
  name: 'X (Twitter) Pixel',
  category: 'ads',
  globals: ['twq'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    if (hostIs(u.hostname, 'static.ads-twitter.com') && /\/(uwt|oct)\.js$/.test(u.pathname)) {
      return [{ vendor: 'x', kind: 'library', tagId: null }];
    }
    if (!/^\/i\/adsct\/?$/.test(u.pathname)) return [];
    // uwt.js reports every event to both hosts; t.co is the copy.
    if (hostIs(u.hostname, 't.co')) return [{ vendor: 'x', kind: 'echo', tagId: null }];
    if (!hostIs(u.hostname, 'analytics.twitter.com') && !hostIs(u.hostname, 'ads-twitter.com')) return [];
    const p = allParams(req.url, req.postData);
    if (!p.txn_id) return [];
    const ev = firstEvent(p.events);
    const name = ev ? ev.name : 'PageView';
    const isPageView = /^page_?view$/i.test(name);
    return [
      {
        vendor: 'x',
        kind: 'event',
        tagId: p.txn_id,
        event: isPageView ? 'PageView' : name,
        isPageView,
        eventId: ev?.data?.conversion_id ?? null,
        value: ev?.data?.value != null ? String(ev.data.value) : null,
        currency: ev?.data?.currency != null ? String(ev.data.currency) : null,
        params: {},
      },
    ];
  },
};
