import { hostIs, parseJson, safeUrl } from '../util/params.js';

/**
 * @param {any} e
 * @returns {import('./types.js').Hit|null}
 */
function toHit(e) {
  if (!e || typeof e !== 'object') return null;
  const code = e.context?.pixel?.code || e.pixel_code || null;
  const name = e.event || null;
  if (!code || !name) return null;
  const props = e.properties && typeof e.properties === 'object' ? e.properties : {};
  /** @type {Record<string, string>} */
  const params = {};
  for (const [k, v] of Object.entries(props)) {
    params[k] = typeof v === 'string' ? v : JSON.stringify(v);
  }
  const user = e.context?.user;
  if (user && typeof user === 'object') {
    for (const [k, v] of Object.entries(user)) {
      if (typeof v === 'string') params['user.' + k] = v;
    }
  }
  return {
    vendor: 'tiktok',
    kind: 'event',
    tagId: code,
    event: name,
    isPageView: /^page_?view$/i.test(name),
    eventId: e.event_id || null,
    value: props.value != null ? String(props.value) : null,
    currency: props.currency != null ? String(props.currency) : null,
    params,
  };
}

/** @type {import('./types.js').Detector} */
export default {
  id: 'tiktok',
  name: 'TikTok Pixel',
  category: 'ads',
  globals: ['ttq'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u || !hostIs(u.hostname, 'analytics.tiktok.com')) return [];

    if (/\/pixel\/events\.js$/.test(u.pathname)) {
      return [{ vendor: 'tiktok', kind: 'library', tagId: u.searchParams.get('sdkid') }];
    }
    if (/^\/api\/v2\/pixel(\/act)?\/?$/.test(u.pathname)) {
      const body = parseJson(req.postData);
      const list = Array.isArray(body?.batch) ? body.batch : [body];
      return /** @type {import('./types.js').Hit[]} */ (list.map(toHit).filter(Boolean));
    }
    return [];
  },
};
