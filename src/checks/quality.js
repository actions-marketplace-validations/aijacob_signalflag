import { finding } from '../rules.js';
import { detectorsById } from '../detectors/index.js';
import { META_STANDARD_EVENTS } from '../util/events.js';
import { truncate } from '../util/misc.js';

const EMAIL = /[a-z0-9._%+-]+(?:@|%40)[a-z0-9.-]+\.[a-z]{2,}/i;
const HASHED = /^[a-f0-9]{64}$/i;
const PHONE_KEY = /(^|[^a-z])(phone|mobile|tel|telephone|whatsapp|msisdn|cell)([^a-z]|$)/i;
const PHONE_VALUE = /^\+?[\d\s().-]{7,20}$/;

/**
 * Look for an email, or a phone number under a phone-like key, in a URL.
 * @param {string} url
 * @returns {string|null} what was found
 */
export function piiInUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return EMAIL.test(url) ? 'email' : null;
  }
  for (const [k, v] of u.searchParams) {
    if (EMAIL.test(v)) return `email in ${k}`;
    if (PHONE_KEY.test(k) && PHONE_VALUE.test(v) && v.replace(/\D/g, '').length >= 7) return `phone number in ${k}`;
    // A full page URL passed as a parameter (dl, dr, page-url).
    if (/^https?:/i.test(v)) {
      const inner = piiInUrl(v);
      if (inner) return `${inner} (inside ${k})`;
    }
  }
  if (EMAIL.test(decodeURIComponentSafe(u.pathname))) return 'email in path';
  return null;
}

/** @param {string} s */
function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * @param {any} page
 */
function everyHit(page) {
  return [
    ...(page.hits || []),
    ...(page.consent?.accept?.hits || []),
    ...(page.consent?.reject?.hits || []),
    ...(page.simulation?.results || []).flatMap((/** @type {any} */ r) => r.hits || []),
  ];
}

/**
 * Check 7: event quality and personal data.
 * @param {any[]} pages
 * @param {{meta: {capi: boolean}, events: {requireValue: string[]}}} config
 * @returns {import('../rules.js').Finding[]}
 */
export function checkQuality(pages, config) {
  /** @type {import('../rules.js').Finding[]} */
  const out = [];
  const requireValue = new Set(config.events?.requireValue || []);
  const lowerStandard = new Map(META_STANDARD_EVENTS.map((e) => [e.toLowerCase(), e]));

  for (const page of pages) {
    if (page.error) continue;
    /** @type {Set<string>} */
    const seen = new Set();
    const once = (/** @type {string} */ key, /** @type {() => void} */ fn) => {
      if (seen.has(key)) return;
      seen.add(key);
      fn();
    };

    const pageUrl = page.finalUrl || page.url;
    const inPage = piiInUrl(pageUrl);
    if (inPage) out.push(finding('quality/pii-in-url', `Page URL contains ${inPage}`, { page: page.url }));

    // GET forms that would put test data into the URL.
    for (const b of page.simulation?.blocked || []) {
      if (b.kind !== 'navigation') continue;
      const found = piiInUrl(b.url);
      if (found) {
        once('nav-pii', () =>
          out.push(finding('quality/pii-in-url', `Submitting a form navigates to a URL with ${found}: ${truncate(b.url, 100)}`, { page: page.url, details: { url: b.url } }))
        );
      }
    }

    /** @type {Map<string, string[]>} */
    const missingEid = new Map();
    for (const h of everyHit(page)) {
      if (h.kind !== 'event') continue;
      const name = detectorsById[h.vendor]?.name || h.vendor;
      const label = `${name} ${h.tagId ?? ''} ${h.event}`.replace(/\s+/g, ' ');
      const params = h.params || {};

      for (const [k, v] of Object.entries(params)) {
        if (typeof v !== 'string' || !v) continue;
        if (['dl', 'dr', 'rl', 'page-url', 'url'].includes(k)) {
          const found = piiInUrl(v);
          if (found) once('url|' + h.vendor + '|' + found, () => out.push(finding('quality/pii-in-url', `${name} received a page URL with ${found}`, { page: page.url, vendor: h.vendor, tagId: h.tagId })));
          continue;
        }
        const userField = k.startsWith('ud.') || k.startsWith('user.');
        const plainEmail = EMAIL.test(v) && !HASHED.test(v);
        const plainPhone = (PHONE_KEY.test(k) || /^(ud\.|user\.)(ph|phone|phone_number)$/.test(k)) && PHONE_VALUE.test(v) && !HASHED.test(v);
        const plainUser = userField && !HASHED.test(v) && /^(ud\.(em|ph|fn|ln)|user\.(email|phone_number|phone))$/.test(k);
        if (plainEmail || plainPhone || plainUser) {
          once('ev|' + h.vendor + '|' + k, () =>
            out.push(finding('quality/pii-in-event', `${label} sends unhashed personal data in "${k}"`, { page: page.url, vendor: h.vendor, tagId: h.tagId, details: { param: k } }))
          );
        }
      }

      if (requireValue.has(String(h.event)) && (h.value == null || h.value === '' || !h.currency)) {
        const missing = [h.value == null || h.value === '' ? 'value' : null, !h.currency ? 'currency' : null].filter(Boolean).join(' and ');
        once('val|' + label, () => out.push(finding('quality/missing-value-currency', `${label} has no ${missing}`, { page: page.url, vendor: h.vendor, tagId: h.tagId })));
      }
      if (h.value != null && h.value !== '' && !/^-?\d+(\.\d+)?$/.test(String(h.value).trim())) {
        once('num|' + label, () => out.push(finding('quality/value-not-number', `${label} value "${h.value}" is not a plain number`, { page: page.url, vendor: h.vendor, tagId: h.tagId })));
      }
      if (h.currency && !/^[A-Z]{3}$/.test(String(h.currency))) {
        once('cur|' + label, () => out.push(finding('quality/currency-format', `${label} currency "${h.currency}" is not a three-letter ISO code`, { page: page.url, vendor: h.vendor, tagId: h.tagId })));
      }

      if (h.vendor === 'meta') {
        const std = lowerStandard.get(String(h.event).toLowerCase());
        if (std && std !== h.event) {
          once('case|' + h.event, () =>
            out.push(finding('quality/meta-event-case', `Meta event "${h.event}" should be "${std}"; as written it is a custom event`, { page: page.url, vendor: 'meta', tagId: h.tagId }))
          );
        }
        if (!h.eventId && h.event !== 'PageView') {
          const k = String(h.tagId);
          if (!missingEid.has(k)) missingEid.set(k, []);
          const arr = /** @type {string[]} */ (missingEid.get(k));
          if (!arr.includes(String(h.event))) arr.push(String(h.event));
        }
      }
    }
    for (const [tagId, events] of missingEid) {
      out.push(
        finding('quality/missing-event-id', `Meta ${tagId} events without event_id: ${events.join(', ')}. The server side of CAPI cannot be seen from a browser; signalflag checks the browser half.`, {
          page: page.url,
          vendor: 'meta',
          tagId,
          severity: config.meta?.capi ? 'error' : 'info',
        })
      );
    }
  }
  return out;
}
