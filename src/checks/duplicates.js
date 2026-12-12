import { finding } from '../rules.js';
import { detectorsById } from '../detectors/index.js';
import { isConversionEvent } from '../util/events.js';
import { firedHits } from './presence.js';

/** @param {string} v */
const vname = (v) => detectorsById[v]?.name || v;

/**
 * Check 2: double page views, double installs, extra IDs, double conversions.
 * @param {any[]} pages
 * @param {{expect: {vendor: string, id?: string}[]}} config
 * @returns {import('../rules.js').Finding[]}
 */
export function checkDuplicates(pages, config) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  for (const page of pages) {
    if (page.error) continue;

    // Page views per load. Accept and accept-reload are separate loads.
    for (const phaseHits of [page.hits || [], ...(page.consent?.accept ? [page.consent.accept.hits.filter((/** @type {any} */ h) => h.phase === 'accept-reload')] : [])]) {
      /** @type {Map<string, number>} */
      const pv = new Map();
      for (const h of phaseHits) {
        if (h.kind === 'event' && h.isPageView) pv.set(h.vendor + '|' + h.tagId, (pv.get(h.vendor + '|' + h.tagId) || 0) + 1);
      }
      for (const [key, n] of pv) {
        if (n < 2) continue;
        const [vendor, tagId] = key.split('|');
        out.push(
          finding('duplicate/pageview', `${vname(vendor)} ${tagId} sent ${n} page views in one load`, {
            page: page.url,
            vendor,
            tagId,
            details: { count: n },
          })
        );
      }
    }

    // Same ID installed more than once: inline init calls, script tags, or
    // per-ID config fetches.
    /** @type {Map<string, number>} */
    const installs = new Map();
    const bump = (/** @type {string} */ k, /** @type {number} */ n) => installs.set(k, Math.max(installs.get(k) || 0, n));
    /** @type {Map<string, number>} */
    const inline = new Map();
    for (const i of page.inlineInits || []) inline.set(i.vendor + '|' + i.id, (inline.get(i.vendor + '|' + i.id) || 0) + 1);
    for (const [k, n] of inline) bump(k, n);
    /** @type {Map<string, number>} */
    const scriptCount = new Map();
    for (const src of page.scripts || []) {
      try {
        const u = new URL(src);
        const id = u.searchParams.get('id');
        if (!id) continue;
        if (/\/gtm\.js$/.test(u.pathname)) scriptCount.set('gtm|' + id.toUpperCase(), (scriptCount.get('gtm|' + id.toUpperCase()) || 0) + 1);
        if (u.pathname === '/gtag/js') {
          const v = id.startsWith('AW-') ? 'google-ads' : 'ga4';
          scriptCount.set(v + '|' + id, (scriptCount.get(v + '|' + id) || 0) + 1);
        }
      } catch {
        // ignore
      }
    }
    for (const [k, n] of scriptCount) bump(k, n);
    /** @type {Map<string, number>} */
    const inits = new Map();
    for (const h of page.hits || []) if (h.kind === 'init' && h.tagId) inits.set(h.vendor + '|' + h.tagId, (inits.get(h.vendor + '|' + h.tagId) || 0) + 1);
    for (const [k, n] of inits) bump(k, n);
    for (const [k, n] of installs) {
      if (n < 2) continue;
      const [vendor, tagId] = k.split('|');
      out.push(finding('duplicate/init', `${vname(vendor)} ${tagId} is installed ${n} times on this page`, { page: page.url, vendor, tagId, details: { count: n } }));
    }

    // More than one ID per platform.
    /** @type {Map<string, Set<string>>} */
    const ids = new Map();
    for (const h of firedHits(page)) {
      if (!h.tagId || h.kind === 'echo') continue;
      if (h.vendor === 'ga4' && /^GT-/.test(h.tagId)) continue;
      if (h.kind !== 'event' && h.vendor !== 'gtm') continue;
      if (!ids.has(h.vendor)) ids.set(h.vendor, new Set());
      /** @type {Set<string>} */ (ids.get(h.vendor)).add(String(h.tagId));
    }
    for (const [vendor, set] of ids) {
      const expected = (config.expect || []).filter((e) => e.vendor === vendor && e.id).map((e) => String(e.id).toUpperCase());
      if (expected.length) {
        const extra = [...set].filter((id) => !expected.includes(id.toUpperCase()));
        if (extra.length) {
          out.push(
            finding('duplicate/multiple-ids', `${vname(vendor)} fired unexpected ID ${extra.join(', ')} (expected ${expected.join(', ')})`, {
              page: page.url,
              vendor,
              details: { found: [...set], expected },
            })
          );
        }
      } else if (set.size > 1) {
        out.push(finding('duplicate/multiple-ids', `${vname(vendor)} fired ${set.size} IDs: ${[...set].join(', ')}`, { page: page.url, vendor, details: { found: [...set] } }));
      }
    }

    // One action, many conversions.
    for (const r of page.simulation?.results || []) {
      /** @type {Map<string, number>} */
      const counts = new Map();
      for (const h of r.hits || []) {
        if (!isConversionEvent(h)) continue;
        const k = h.vendor + '|' + h.tagId + '|' + h.event;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      for (const [k, n] of counts) {
        if (n < 2) continue;
        const [vendor, tagId, event] = k.split('|');
        out.push(
          finding('duplicate/conversion', `${vname(vendor)} ${tagId} sent ${event} ${n} times for one ${r.target.label}`, {
            page: page.url,
            vendor,
            tagId,
            details: { count: n, target: r.target.label },
          })
        );
      }
    }
  }
  return out;
}
