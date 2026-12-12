/**
 * Detector registry. To add a vendor, create a file next to this one that
 * default-exports a Detector (see types.js) and add it to the list below.
 */
import meta from './meta.js';
import ga4 from './ga4.js';
import gtm from './gtm.js';
import googleAds from './google-ads.js';
import tiktok from './tiktok.js';
import linkedin from './linkedin.js';
import snap from './snap.js';
import x from './x.js';
import clarity from './clarity.js';
import hotjar from './hotjar.js';
import yandex from './yandex.js';

/** @type {import('./types.js').Detector[]} */
export const detectors = [meta, ga4, gtm, googleAds, tiktok, linkedin, snap, x, clarity, hotjar, yandex];

/** @type {Record<string, import('./types.js').Detector>} */
export const detectorsById = Object.fromEntries(detectors.map((d) => [d.id, d]));

export const vendorIds = detectors.map((d) => d.id);

/**
 * Run every detector over one request.
 * @param {import('./types.js').CapturedRequest} req
 * @returns {import('./types.js').Hit[]}
 */
export function classifyRequest(req) {
  /** @type {import('./types.js').Hit[]} */
  const out = [];
  for (const d of detectors) {
    let hits = [];
    try {
      hits = d.match(req);
    } catch {
      hits = [];
    }
    for (const h of hits) out.push(h);
  }
  return out;
}

/**
 * Hosts whose requests count as tracking calls. Used to decide what to hold
 * back in simulate mode.
 * @param {import('./types.js').CapturedRequest} req
 */
export function isTrackingCall(req) {
  return classifyRequest(req).some((h) => h.kind === 'event' || h.kind === 'echo');
}
