import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STUBS = path.join(here, '..', 'stubs');

/** Vendor library URLs mapped to local stub scripts. */
const LIBRARIES = [
  [/connect\.facebook\.net\/[^/]+\/fbevents\.js/, 'fbevents.js'],
  [/googletagmanager\.com\/gtag\/js/, 'gtag.js'],
  [/googletagmanager\.com\/gtm\.js/, 'gtm.js'],
  [/analytics\.tiktok\.com\/i18n\/pixel\/events\.js/, 'tiktok.js'],
  [/snap\.licdn\.com\/li\.lms-analytics\/insight\.min\.js/, 'linkedin.js'],
  [/sc-static\.net\/scevent\.min\.js/, 'snap.js'],
  [/static\.ads-twitter\.com\/uwt\.js/, 'x.js'],
  [/www\.clarity\.ms\/tag\//, 'clarity.js'],
  [/static\.hotjar\.com\/c\/hotjar-/, 'hotjar.js'],
  [/mc\.yandex\.ru\/metrika\/tag\.js/, 'yandex.js'],
];

/** @type {{url: string, method: string}[]} */
export const offlineLog = [];

/**
 * Route every request that does not go to localhost: vendor libraries get a
 * local stub, everything else (beacons included) gets an empty 204. Tests
 * never reach a real ad platform.
 * @param {import('playwright').BrowserContext} context
 */
export async function offlineVendors(context) {
  await context.route(
    (url) => !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url.toString()),
    async (route) => {
      const url = route.request().url();
      offlineLog.push({ url, method: route.request().method() });
      for (const [re, file] of LIBRARIES) {
        if (/** @type {RegExp} */ (re).test(url)) {
          return route.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(path.join(STUBS, /** @type {string} */ (file)), 'utf8') });
        }
      }
      return route.fulfill({ status: 204, body: '' });
    }
  );
}

export const hooks = { context: offlineVendors };
