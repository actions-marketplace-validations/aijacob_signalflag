import { finding } from '../rules.js';
import { hostOf, siteOf, truncate } from '../util/misc.js';

/**
 * Check 4: do UTMs and click IDs survive landing redirects, and do internal
 * links overwrite the source?
 * @param {any[]} pages
 * @returns {import('../rules.js').Finding[]}
 */
export function checkAttribution(pages) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  for (const page of pages) {
    if (page.error) continue;
    const a = page.attribution;
    if (a && !a.error) {
      if (a.lost.length) {
        // Find the first hop that dropped something.
        let culprit = null;
        for (let i = 1; i < a.hops.length; i++) {
          const dropped = a.hops[i].lost.filter((/** @type {string} */ p) => !a.hops[i - 1].lost.includes(p));
          if (dropped.length) {
            culprit = { from: a.hops[i - 1].url, to: a.hops[i].url, status: a.hops[i - 1].status, kind: a.hops[i].kind, dropped };
            break;
          }
        }
        const via = culprit
          ? ` on the ${culprit.kind === 'client' ? 'client-side redirect' : 'HTTP ' + (culprit.status ?? '3xx') + ' redirect'} to ${truncate(culprit.to.split('?')[0], 80)}`
          : '';
        out.push(
          finding('attribution/params-stripped', `Lost ${a.lost.join(', ')}${via}`, {
            page: page.url,
            details: { startUrl: a.startUrl, finalUrl: a.finalUrl, hops: a.hops, culprit },
          })
        );
      }
      const metaPresent = (page.hits || []).some((/** @type {any} */ h) => h.vendor === 'meta' && h.kind === 'event');
      const adsPresent = (page.hits || []).some((/** @type {any} */ h) => h.vendor === 'google-ads' && h.kind === 'event');
      const gated = Boolean(page.cmp?.visible);
      if (!gated && !a.lost.includes('fbclid') && metaPresent && !a.cookies?._fbc) {
        out.push(finding('attribution/fbc-missing', 'Landed with fbclid but the _fbc cookie was not set', { page: page.url, vendor: 'meta' }));
      }
      if (!gated && !a.lost.includes('gclid') && adsPresent && !a.cookies?._gcl_aw) {
        out.push(finding('attribution/gclid-not-stored', 'Landed with gclid but the _gcl_aw cookie was not set', { page: page.url, vendor: 'google-ads' }));
      }
    }

    const site = siteOf(hostOf(page.finalUrl || page.url));
    const internal = [];
    const seen = new Set();
    for (const l of page.links || []) {
      if (!/[?&]utm_[a-z]+=/i.test(l.href)) continue;
      if (siteOf(hostOf(l.href)) !== site) continue;
      if (seen.has(l.href)) continue;
      seen.add(l.href);
      internal.push(l);
    }
    if (internal.length) {
      out.push(
        finding('attribution/internal-utm', `${internal.length} internal link${internal.length > 1 ? 's carry' : ' carries'} UTMs, for example ${truncate(internal[0].href, 100)}`, {
          page: page.url,
          details: { links: internal.slice(0, 20) },
        })
      );
    }
  }
  return out;
}
