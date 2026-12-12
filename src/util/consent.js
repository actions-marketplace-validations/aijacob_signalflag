/**
 * Decode Google Consent Mode parameters.
 *
 * gcs: "G1" followed by ad_storage and analytics_storage, 1 granted, 0 denied.
 *   G100 both denied, G111 both granted, G101 analytics only.
 *
 * gcd: letters at positions 2, 4, 6 and 8 describe ad_storage,
 *   analytics_storage, ad_user_data and ad_personalization. Each letter
 *   encodes the default and the update:
 *   l not set; p denied default; q denied default and update;
 *   t granted default; r denied default then granted;
 *   u granted default then denied; v granted default and update;
 *   m denied update, no default; n granted update, no default.
 */

/** @typedef {'granted'|'denied'|'not set'} ConsentValue */

const GCD_LETTERS = /** @type {Record<string, {def: ConsentValue, upd: ConsentValue|null}>} */ ({
  l: { def: 'not set', upd: null },
  p: { def: 'denied', upd: null },
  q: { def: 'denied', upd: 'denied' },
  t: { def: 'granted', upd: null },
  r: { def: 'denied', upd: 'granted' },
  u: { def: 'granted', upd: 'denied' },
  v: { def: 'granted', upd: 'granted' },
  m: { def: 'not set', upd: 'denied' },
  n: { def: 'not set', upd: 'granted' },
  e: { def: 'granted', upd: 'granted' },
});

const GCD_SIGNALS = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization'];

/**
 * @param {string|undefined|null} gcs
 * @returns {{ad_storage: ConsentValue, analytics_storage: ConsentValue}|null}
 */
export function parseGcs(gcs) {
  if (!gcs) return null;
  const m = /^G1([01])([01])/.exec(gcs);
  if (!m) return null;
  return {
    ad_storage: m[1] === '1' ? 'granted' : 'denied',
    analytics_storage: m[2] === '1' ? 'granted' : 'denied',
  };
}

/**
 * @param {string|undefined|null} gcd
 * @returns {Record<string, {default: ConsentValue, update: ConsentValue|null, current: ConsentValue}>|null}
 */
export function parseGcd(gcd) {
  if (!gcd || gcd.length < 9) return null;
  /** @type {Record<string, any>} */
  const out = {};
  GCD_SIGNALS.forEach((sig, i) => {
    const letter = gcd[2 + i * 2];
    const d = GCD_LETTERS[letter];
    if (d) out[sig] = { default: d.def, update: d.upd, current: d.upd || d.def };
  });
  return Object.keys(out).length ? out : null;
}

/**
 * Current ad_storage state for a hit, from gcs first, then gcd.
 * @param {{consent?: {gcs?: string, gcd?: string}|null}} hit
 * @returns {{ad: ConsentValue|null, analytics: ConsentValue|null, known: boolean}}
 */
export function consentState(hit) {
  const gcs = parseGcs(hit.consent?.gcs);
  if (gcs) return { ad: gcs.ad_storage, analytics: gcs.analytics_storage, known: true };
  const gcd = parseGcd(hit.consent?.gcd);
  if (gcd) {
    return { ad: gcd.ad_storage?.current ?? null, analytics: gcd.analytics_storage?.current ?? null, known: true };
  }
  return { ad: null, analytics: null, known: false };
}
