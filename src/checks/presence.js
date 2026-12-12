import { finding } from '../rules.js';
import { detectorsById } from '../detectors/index.js';
import { matchesPage } from '../util/misc.js';

/**
 * @typedef {import('../rules.js').Finding} Finding
 * @typedef {{vendor: string, id?: string, pages?: string[]}} Expectation
 */

/**
 * Hits for a page across load and accept phases.
 * @param {any} page
 */
export function firedHits(page) {
  const accept = page.consent?.accept?.hits || [];
  return [...(page.hits || []), ...accept];
}

/**
 * @param {any} page
 * @param {Expectation} exp
 * @param {any[]} hits
 */
function satisfied(page, exp, hits) {
  const idMatch = (/** @type {any} */ h) => !exp.id || String(h.tagId).toUpperCase() === String(exp.id).toUpperCase();
  if (exp.vendor === 'gtm') {
    return hits.some((h) => h.vendor === 'gtm' && idMatch(h)) || (page.gtmKeys || []).some((k) => !exp.id || k.toUpperCase() === exp.id.toUpperCase());
  }
  return hits.some((h) => h.vendor === exp.vendor && h.kind === 'event' && idMatch(h));
}

/**
 * Check 1: expected tags per page, plus page load status.
 * @param {any[]} pages
 * @param {{expect: Expectation[]}} config
 * @returns {Finding[]}
 */
export function checkPresence(pages, config) {
  /** @type {Finding[]} */
  const out = [];
  for (const page of pages) {
    if (page.error) {
      out.push(finding('page/load-failed', `Could not load page: ${page.error}`, { page: page.url }));
      continue;
    }
    if (page.status && page.status >= 400) {
      out.push(finding('page/http-error', `Page returned HTTP ${page.status}`, { page: page.url }));
    }

    const loadHits = page.hits || [];
    const all = firedHits(page);
    const bannerUp = Boolean(page.cmp?.visible);
    const acceptRan = Boolean(page.consent?.accept?.clicked);

    for (const exp of config.expect || []) {
      if (!(exp.pages || ['*']).some((p) => matchesPage(p, page.finalUrl || page.url))) continue;
      if (satisfied(page, exp, all)) continue;
      const name = detectorsById[exp.vendor]?.name || exp.vendor;
      const label = `${name}${exp.id ? ' ' + exp.id : ''}`;
      if (bannerUp && !acceptRan) {
        out.push(
          finding('presence/missing-tag', `${label} did not fire before consent. A consent banner is showing; run with --consent all to check after accept.`, {
            page: page.url,
            vendor: exp.vendor,
            tagId: exp.id || null,
            severity: 'warning',
          })
        );
      } else {
        out.push(finding('presence/missing-tag', `${label} did not fire on this page`, { page: page.url, vendor: exp.vendor, tagId: exp.id || null }));
      }
    }

    // Library present without any events. Skip while a banner may be
    // holding tags back; the consent check covers that case.
    if (!bannerUp) {
      for (const vendor of new Set([...all.filter((h) => h.kind === 'library' || h.kind === 'init').map((h) => h.vendor)])) {
        if (vendor === 'gtm') continue;
        if (all.some((h) => h.vendor === vendor && h.kind === 'event')) continue;
        const d = detectorsById[vendor];
        out.push(finding('presence/library-no-hits', `${d?.name || vendor} script loaded but sent no events`, { page: page.url, vendor }));
      }
    }

    if (!loadHits.length && !all.length) {
      out.push(finding('presence/no-tracking', 'No tracking calls seen on this page', { page: page.url }));
    }
  }
  return out;
}
