import { safeUrl } from '../util/params.js';

/** @type {import('./types.js').Detector} */
export default {
  id: 'gtm',
  name: 'Google Tag Manager',
  category: 'tag-manager',
  globals: ['google_tag_manager'],
  match(req) {
    const u = safeUrl(req.url);
    if (!u) return [];
    // Matches the standard loader and first-party custom loaders.
    if (!/\/gtm\.js$/.test(u.pathname)) return [];
    const id = u.searchParams.get('id') || '';
    if (!/^GTM-[A-Z0-9]+$/i.test(id)) return [];
    return [{ vendor: 'gtm', kind: 'library', tagId: id.toUpperCase() }];
  },
};
