import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers/server.js';
import { hooks, offlineLog } from './helpers/vendors.js';
import { audit } from '../src/audit.js';
import { resolveConfig } from '../src/config.js';

/** @type {Awaited<ReturnType<typeof startServer>>} */
let server;
before(async () => {
  server = await startServer();
});
after(async () => {
  await server.close();
});

const fast = (/** @type {any} */ extra = {}) => resolveConfig({ crawl: { delayMs: 0, waitMs: 600, timeoutMs: 15000 }, ...extra });
/** @param {any} r */
const ids = (r) => r.findings.map((/** @type {any} */ f) => f.ruleId);

test('clean page: every tag detected, no errors', async () => {
  const r = await audit({ config: fast({ expect: ['gtm:GTM-TEST1', 'ga4:G-TEST1', 'meta:1111111111'] }), urls: [server.base + '/clean.html'], hooks });
  assert.equal(r.summary.error, 0, JSON.stringify(r.findings, null, 1));
  const vendors = new Set(r.pages[0].hits.map((/** @type {any} */ h) => h.vendor + ':' + h.tagId));
  for (const k of ['gtm:GTM-TEST1', 'ga4:G-TEST1', 'meta:1111111111']) assert.ok(vendors.has(k), k);
  assert.ok(r.pages[0].attribution, 'attribution ran on the first page');
  assert.deepEqual(r.pages[0].attribution.lost, []);
});

test('no request in the test suite reaches a real vendor host', () => {
  // Every non-localhost request was answered by the local interceptor.
  assert.ok(offlineLog.length > 0);
  for (const r of offlineLog) assert.ok(!/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url));
});

test('duplicates: double page views, double installs and an extra pixel', async () => {
  const r = await audit({ config: fast({ attribution: { check: 'off' } }), urls: [server.base + '/duplicate.html'], hooks });
  const f = ids(r);
  assert.equal(f.filter((/** @type {string} */ x) => x === 'duplicate/pageview').length, 2);
  assert.ok(f.includes('duplicate/init'));
  assert.ok(f.includes('duplicate/multiple-ids'));
});

test('missing expected tag and a missing expected ID', async () => {
  const r = await audit({ config: fast({ expect: ['tiktok', 'meta:123'], attribution: { check: 'off' } }), urls: [server.base + '/clean.html'], hooks });
  assert.equal(ids(r).filter((/** @type {string} */ x) => x === 'presence/missing-tag').length, 2);
});

test('all other vendors are detected with their IDs', async () => {
  const r = await audit({ config: fast({ attribution: { check: 'off' } }), urls: [server.base + '/vendors.html'], hooks });
  const tags = new Set(r.pages[0].hits.filter((/** @type {any} */ h) => h.kind === 'event').map((/** @type {any} */ h) => h.vendor + ':' + h.tagId));
  for (const k of ['tiktok:CTESTTIKTOK1', 'linkedin:123456', 'snap:snap-pixel-1', 'x:o1x2y', 'clarity:clar1ty', 'hotjar:3210987', 'yandex:98765432']) assert.ok(tags.has(k), k);
  assert.ok(r.pages[0].hits.some((/** @type {any} */ h) => h.vendor === 'yandex' && h.event === 'goal:signup'));
  assert.ok(r.pages[0].hits.some((/** @type {any} */ h) => h.vendor === 'x' && h.kind === 'echo'));
});

test('consent: a banner that is ignored', async () => {
  const r = await audit({ config: fast({ attribution: { check: 'off' } }), urls: [server.base + '/consent-bad.html'], hooks });
  const p = r.pages[0];
  assert.equal(p.cmp.id, 'cookiebot');
  assert.ok(p.consent.accept.clicked && p.consent.reject.clicked);
  const f = ids(r);
  for (const id of ['consent/ads-before-consent', 'consent/analytics-before-consent', 'consent/mode-default-granted', 'consent/reject-ignored']) assert.ok(f.includes(id), id);
});

test('consent: a banner that is respected', async () => {
  const r = await audit({ config: fast({ attribution: { check: 'off' }, expect: ['meta:5555555555'] }), urls: [server.base + '/consent-good.html'], hooks });
  const p = r.pages[0];
  assert.equal(p.cmp.id, 'onetrust');
  assert.equal(r.summary.error, 0, JSON.stringify(r.findings, null, 1));
  assert.ok(ids(r).includes('consent/cookieless-ping'));
  assert.ok(p.consent.accept.hits.some((/** @type {any} */ h) => h.vendor === 'meta' && h.event === 'PageView'));
  assert.ok(!p.consent.reject.hits.some((/** @type {any} */ h) => h.vendor === 'meta'));
  assert.deepEqual(p.consentDefaults, { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
});

test('attribution: server and client redirects that strip, and one that keeps', async () => {
  const strip = await audit({ config: fast(), urls: [server.base + '/go-strip'], hooks });
  const f = strip.findings.find((/** @type {any} */ x) => x.ruleId === 'attribution/params-stripped');
  assert.ok(f);
  assert.match(f.message, /fbclid/);
  assert.match(f.message, /HTTP 301/);
  const js = await audit({ config: fast(), urls: [server.base + '/js-strip'], hooks });
  assert.match(js.findings.find((/** @type {any} */ x) => x.ruleId === 'attribution/params-stripped')?.message || '', /client-side/);
  const keep = await audit({ config: fast(), urls: [server.base + '/go-keep'], hooks });
  assert.ok(!ids(keep).includes('attribution/params-stripped'));
  assert.ok(keep.pages[0].attribution.cookies._fbc, '_fbc set from fbclid');
  assert.ok(keep.pages[0].attribution.cookies._gcl_aw, '_gcl_aw set from gclid');
  assert.ok(ids(keep).includes('attribution/internal-utm'));
});

test('event quality on a real page load', async () => {
  const r = await audit({ config: fast({ attribution: { check: 'off' } }), urls: [server.base + '/pii.html'], hooks });
  const f = ids(r);
  for (const id of ['quality/pii-in-event', 'quality/meta-event-case', 'quality/missing-value-currency', 'quality/value-not-number', 'quality/currency-format']) assert.ok(f.includes(id), id);
});

test('sitemap, max pages, HTTP errors and load failures', async () => {
  const r = await audit({ config: fast({ sitemap: server.base + '/sitemap.xml', maxPages: 2, attribution: { check: 'off' } }), hooks });
  assert.equal(r.pages.length, 2);
  const bad = await audit({ config: fast({ attribution: { check: 'off' } }), urls: [server.base + '/missing', 'http://127.0.0.1:1/'], hooks });
  assert.ok(ids(bad).includes('page/http-error'));
  assert.ok(ids(bad).includes('page/load-failed'));
});
