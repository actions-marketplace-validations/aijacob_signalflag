import { finding } from '../rules.js';
import { detectorsById } from '../detectors/index.js';
import { ADS_VENDORS, ANALYTICS_VENDORS, GOOGLE_VENDORS } from '../util/events.js';
import { consentState, parseGcd } from '../util/consent.js';
import { matchesPage } from '../util/misc.js';

/** @param {string} v */
const vname = (v) => detectorsById[v]?.name || v;

/**
 * Group event hits by vendor and ID.
 * @param {any[]} hits
 */
function byTag(hits) {
  /** @type {Map<string, any[]>} */
  const m = new Map();
  for (const h of hits) {
    if (h.kind !== 'event') continue;
    const k = h.vendor + '|' + (h.tagId ?? '?');
    if (!m.has(k)) m.set(k, []);
    /** @type {any[]} */ (m.get(k)).push(h);
  }
  return m;
}

/**
 * Summarise the default consent state from the first Google hit with gcd.
 * @param {any[]} hits
 */
export function consentDefaults(hits) {
  const h = hits.find((x) => GOOGLE_VENDORS.has(x.vendor) && x.consent?.gcd);
  if (!h) return null;
  const gcd = parseGcd(h.consent.gcd);
  if (!gcd) return null;
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(gcd)) out[k] = v.default;
  return out;
}

/**
 * Is any tracking library on the page at all (loaded, configured or global)?
 * @param {any} page
 */
function hasTracking(page) {
  const hits = [...(page.hits || []), ...(page.consent?.accept?.hits || []), ...(page.consent?.reject?.hits || [])];
  return hits.length > 0 || Object.values(page.globals || {}).some(Boolean);
}

/**
 * Check 3: consent. Uses the no-interaction load, and the accept and reject
 * flows where they ran.
 * @param {any[]} pages
 * @param {{expect: {vendor: string, id?: string}[]}} config
 * @returns {import('../rules.js').Finding[]}
 */
export function checkConsent(pages, config) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  const anyCmp = pages.some((p) => p.cmp);
  const firstTracked = pages.find((p) => !p.error && (p.hits || []).some((/** @type {any} */ h) => h.kind === 'event'));
  if (!anyCmp && firstTracked) {
    out.push(finding('consent/no-cmp', 'Tracking fires but no consent banner was detected on any audited page', { page: firstTracked.url }));
  }

  for (const page of pages) {
    if (page.error || !page.cmp) continue;
    const cmpName = page.cmp.generic ? 'cookie banner' : `${page.cmp.name} banner`;

    if (page.cmp.visible) {
      let cookieless = false;
      for (const [key, hits] of byTag(page.hits || [])) {
        const [vendor, tagId] = key.split('|');
        const events = [...new Set(hits.map((h) => h.event))].slice(0, 5).join(', ');
        if (GOOGLE_VENDORS.has(vendor)) {
          const states = hits.map((h) => consentState(h));
          if (states.every((s) => !s.known)) {
            out.push(finding('consent/mode-missing', `${vname(vendor)} ${tagId} fired with no Consent Mode parameters while the ${cmpName} was showing`, { page: page.url, vendor, tagId }));
            const rule = vendor === 'google-ads' ? 'consent/ads-before-consent' : 'consent/analytics-before-consent';
            out.push(finding(rule, `${vname(vendor)} ${tagId} fired before consent (${events})`, { page: page.url, vendor, tagId }));
          } else if (states.some((s) => s.ad === 'granted' || s.analytics === 'granted')) {
            out.push(
              finding('consent/mode-default-granted', `${vname(vendor)} ${tagId} reported consent as granted before the visitor answered the ${cmpName}`, {
                page: page.url,
                vendor,
                tagId,
                details: { gcs: hits[0].consent?.gcs, gcd: hits[0].consent?.gcd },
              })
            );
          } else {
            cookieless = true;
          }
          continue;
        }
        if (ADS_VENDORS.has(vendor)) {
          out.push(finding('consent/ads-before-consent', `${vname(vendor)} ${tagId} fired before consent (${events})`, { page: page.url, vendor, tagId }));
        } else if (ANALYTICS_VENDORS.has(vendor)) {
          out.push(finding('consent/analytics-before-consent', `${vname(vendor)} ${tagId} fired before consent`, { page: page.url, vendor, tagId }));
        }
      }
      if (cookieless) {
        const defaults = consentDefaults(page.hits || []);
        const desc = defaults ? Object.entries(defaults).map(([k, v]) => `${k}=${v}`).join(', ') : 'denied';
        out.push(finding('consent/cookieless-ping', `Google tags sent cookieless pings before consent. Default state: ${desc}`, { page: page.url, details: { defaults } }));
      }
    }

    const accept = page.consent?.accept;
    if (accept) {
      if (!accept.clicked) {
        out.push(finding('consent/button-missing', `Could not click the ${cmpName} accept button: ${accept.error || 'not found'}`, { page: page.url, details: { action: 'accept' } }));
      } else {
        const events = (accept.hits || []).filter((/** @type {any} */ h) => h.kind === 'event');
        const allHits = [...(page.hits || []), ...(accept.hits || [])];
        const expected = (config.expect || []).filter(
          (e) => e.vendor !== 'gtm' && (e.pages || ['*']).some((/** @type {string} */ p) => matchesPage(p, page.finalUrl || page.url))
        );
        if (expected.length) {
          for (const exp of expected) {
            const ok = events.some((/** @type {any} */ h) => h.vendor === exp.vendor && (!exp.id || String(h.tagId).toUpperCase() === String(exp.id).toUpperCase()));
            // A tag that is not installed at all is a presence problem, not a
            // consent one. Only blame consent when the library is on the page.
            const installed = allHits.some((/** @type {any} */ h) => h.vendor === exp.vendor) || Boolean(page.globals?.[exp.vendor]);
            if (!ok && installed) {
              out.push(
                finding('consent/accept-no-tags', `${vname(exp.vendor)}${exp.id ? ' ' + exp.id : ''} did not fire after clicking accept on the ${cmpName}`, {
                  page: page.url,
                  vendor: exp.vendor,
                  tagId: exp.id || null,
                })
              );
            }
          }
        } else if (!events.length && hasTracking(page)) {
          out.push(finding('consent/accept-no-tags', `No tracking fired after clicking accept on the ${cmpName}`, { page: page.url }));
        }
      }
    }

    const reject = page.consent?.reject;
    if (reject) {
      if (!reject.clicked) {
        out.push(finding('consent/button-missing', `Could not click the ${cmpName} reject button: ${reject.error || 'not found'}`, { page: page.url, details: { action: 'reject' } }));
      } else {
        for (const [key, hits] of byTag(reject.hits || [])) {
          const [vendor, tagId] = key.split('|');
          if (GOOGLE_VENDORS.has(vendor)) {
            const granted = hits.filter((h) => {
              const s = consentState(h);
              return !s.known || s.ad === 'granted' || s.analytics === 'granted';
            });
            if (!granted.length) continue;
            out.push(finding('consent/reject-ignored', `${vname(vendor)} ${tagId} still tracks with consent granted or unset after reject`, { page: page.url, vendor, tagId }));
            continue;
          }
          const events = [...new Set(hits.map((h) => h.event))].slice(0, 5).join(', ');
          out.push(finding('consent/reject-ignored', `${vname(vendor)} ${tagId} still fired after reject (${events})`, { page: page.url, vendor, tagId }));
        }
      }
    }
  }
  return out;
}
