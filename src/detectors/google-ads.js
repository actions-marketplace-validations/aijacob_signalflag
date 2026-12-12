import { allParams, hostIs, safeUrl } from '../util/params.js';

/**
 * @param {Record<string, string>} p
 */
function consentOf(p) {
  return p.gcs || p.gcd ? { gcs: p.gcs, gcd: p.gcd } : null;
}

/** @type {import('./types.js').Detector} */
export default {
  id: 'google-ads',
  name: 'Google Ads',
  category: 'ads',
  globals: ['gtag'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    const host = u.hostname;
    const path = u.pathname;

    if (hostIs(host, 'googletagmanager.com') && path === '/gtag/js') {
      const id = u.searchParams.get('id') || '';
      if (/^AW-/.test(id)) return [{ vendor: 'google-ads', kind: 'library', tagId: id }];
      return [];
    }

    const primary =
      (hostIs(host, 'googleadservices.com') && /^\/pagead\/conversion\/(\d+)/.exec(path)) ||
      (hostIs(host, 'doubleclick.net') && /^\/pagead\/viewthroughconversion\/(\d+)/.exec(path));
    if (primary) {
      const p = allParams(req.url, req.postData);
      const label = p.label || null;
      return [
        {
          vendor: 'google-ads',
          kind: 'event',
          tagId: 'AW-' + primary[1],
          event: label ? 'conversion:' + label : 'remarketing',
          isPageView: false,
          eventId: p.oid || p.transaction_id || null,
          value: p.value ?? null,
          currency: p.currency_code || null,
          params: label ? { label } : {},
          consent: consentOf(p),
        },
      ];
    }

    // The 1p endpoints duplicate a primary call for the same event.
    const echo = hostIs(host, 'google.com') && /^\/pagead\/1p-(?:conversion|user-list)\/(\d+)/.exec(path);
    if (echo) return [{ vendor: 'google-ads', kind: 'echo', tagId: 'AW-' + echo[1] }];

    // Newer conversion endpoint.
    if (/\/ccm\/collect$/.test(path)) {
      const p = allParams(req.url, req.postData);
      if (p.tid && /^AW-/.test(p.tid)) {
        return [
          {
            vendor: 'google-ads',
            kind: 'event',
            tagId: p.tid,
            event: p.en || 'conversion',
            isPageView: false,
            eventId: null,
            value: p.value ?? null,
            currency: p.currency_code || null,
            params: {},
            consent: consentOf(p),
          },
        ];
      }
    }
    return [];
  },
};
