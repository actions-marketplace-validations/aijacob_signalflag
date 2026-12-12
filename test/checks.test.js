import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkPresence, checkDuplicates, checkConsent, checkAttribution, checkConversions, checkQuality, runChecks } from '../src/checks/index.js';
import { resolveConfig } from '../src/config.js';

const URL1 = 'https://shop.example.com/';

/**
 * @param {string} vendor
 * @param {string} tagId
 * @param {string} event
 * @param {any} [extra]
 */
const ev = (vendor, tagId, event, extra = {}) => ({
  vendor,
  kind: 'event',
  tagId,
  event,
  isPageView: /^(PageView|page_view|Pageview)$/.test(event),
  phase: 'load',
  time: 10,
  url: 'https://t/',
  params: {},
  ...extra,
});
/** @param {any} [o] */
const page = (o = {}) => ({ url: URL1, finalUrl: URL1, status: 200, error: null, cmp: null, hits: [], links: [], forms: [], scripts: [], inlineInits: [], gtmKeys: [], ...o });
const cfg = (/** @type {any} */ o = {}) => resolveConfig(o);
/** @param {any[]} fs */
const ids = (fs) => fs.map((f) => f.ruleId);

describe('presence', () => {
  test('missing expected tag is an error', () => {
    const fs = checkPresence([page({ hits: [ev('ga4', 'G-1', 'page_view')] })], cfg({ expect: ['meta:123', 'ga4:G-1'] }));
    assert.deepEqual(ids(fs), ['presence/missing-tag']);
    assert.equal(fs[0].severity, 'error');
  });
  test('expected tag honours page patterns', () => {
    const fs = checkPresence([page()], cfg({ expect: [{ vendor: 'meta', id: '1', pages: ['/checkout*'] }] }));
    assert.ok(!ids(fs).includes('presence/missing-tag'));
  });
  test('missing tag behind a visible banner is a warning until accept runs', () => {
    const fs = checkPresence([page({ cmp: { name: 'X', visible: true } })], cfg({ expect: ['meta:1'] }));
    assert.equal(fs.find((f) => f.ruleId === 'presence/missing-tag')?.severity, 'warning');
  });
  test('tag that fires after accept satisfies the expectation', () => {
    const p = page({ cmp: { name: 'X', visible: true }, consent: { accept: { clicked: true, hits: [ev('meta', '1', 'PageView', { phase: 'accept' })] } } });
    assert.ok(!ids(checkPresence([p], cfg({ expect: ['meta:1'] }))).includes('presence/missing-tag'));
  });
  test('GTM is satisfied by the container global', () => {
    assert.deepEqual(ids(checkPresence([page({ gtmKeys: ['GTM-AB1'], hits: [ev('ga4', 'G-1', 'page_view')] })], cfg({ expect: ['gtm:GTM-AB1'] }))), []);
  });
  test('library without events, no tracking, load failures, HTTP errors', () => {
    assert.ok(ids(checkPresence([page({ hits: [{ vendor: 'tiktok', kind: 'library', tagId: 'C1', phase: 'load' }] })], cfg())).includes('presence/library-no-hits'));
    assert.deepEqual(ids(checkPresence([page()], cfg())), ['presence/no-tracking']);
    assert.deepEqual(ids(checkPresence([page({ error: 'net::ERR' })], cfg())), ['page/load-failed']);
    assert.ok(ids(checkPresence([page({ status: 404 })], cfg())).includes('page/http-error'));
  });
});

describe('duplicates', () => {
  test('two page views in one load', () => {
    const fs = checkDuplicates([page({ hits: [ev('meta', '1', 'PageView'), ev('meta', '1', 'PageView')] })], cfg());
    assert.deepEqual(ids(fs), ['duplicate/pageview']);
  });
  test('page views in different loads are not duplicates', () => {
    const p = page({ hits: [ev('meta', '1', 'PageView')], consent: { accept: { hits: [ev('meta', '1', 'PageView', { phase: 'accept-reload' })] } } });
    assert.deepEqual(ids(checkDuplicates([p], cfg())), []);
  });
  test('same ID installed twice via inline code or script tags', () => {
    const p = page({ inlineInits: [{ vendor: 'meta', id: '1' }, { vendor: 'meta', id: '1' }], scripts: ['https://www.googletagmanager.com/gtm.js?id=GTM-A', 'https://www.googletagmanager.com/gtm.js?id=GTM-A'] });
    const fs = checkDuplicates([p], cfg());
    assert.equal(fs.filter((f) => f.ruleId === 'duplicate/init').length, 2);
  });
  test('extra IDs with and without expectations', () => {
    const p = page({ hits: [ev('meta', '1', 'PageView'), ev('meta', '2', 'PageView')] });
    assert.ok(ids(checkDuplicates([p], cfg())).includes('duplicate/multiple-ids'));
    const fs = checkDuplicates([p], cfg({ expect: ['meta:1'] }));
    assert.match(fs.find((f) => f.ruleId === 'duplicate/multiple-ids')?.message || '', /unexpected ID 2/);
    assert.ok(!ids(checkDuplicates([p], cfg({ expect: ['meta:1', 'meta:2'] }))).includes('duplicate/multiple-ids'));
  });
  test('double conversion on one simulated action', () => {
    const p = page({ simulation: { results: [{ target: { label: 'form#a' }, hits: [ev('meta', '1', 'Lead'), ev('meta', '1', 'Lead')] }] } });
    assert.deepEqual(ids(checkDuplicates([p], cfg())), ['duplicate/conversion']);
  });
});

describe('consent', () => {
  const banner = { name: 'Cookiebot', visible: true };
  test('no CMP anywhere is one warning', () => {
    const fs = checkConsent([page({ hits: [ev('meta', '1', 'PageView')] }), page({ url: URL1 + 'b', hits: [ev('meta', '1', 'PageView')] })], cfg());
    assert.deepEqual(ids(fs), ['consent/no-cmp']);
  });
  test('ad pixel and analytics before consent', () => {
    const fs = checkConsent([page({ cmp: banner, hits: [ev('meta', '1', 'PageView'), ev('clarity', 'c', 'collect')] })], cfg());
    assert.deepEqual(ids(fs).sort(), ['consent/ads-before-consent', 'consent/analytics-before-consent']);
  });
  test('Google with denied consent is a cookieless ping, granted default is an error, no signals is mode-missing', () => {
    const denied = checkConsent([page({ cmp: banner, hits: [ev('ga4', 'G-1', 'page_view', { consent: { gcs: 'G100', gcd: '13p3p3p3p1' } })] })], cfg());
    assert.deepEqual(ids(denied), ['consent/cookieless-ping']);
    assert.match(denied[0].message, /ad_storage=denied/);
    const granted = checkConsent([page({ cmp: banner, hits: [ev('ga4', 'G-1', 'page_view', { consent: { gcs: 'G111' } })] })], cfg());
    assert.deepEqual(ids(granted), ['consent/mode-default-granted']);
    const none = checkConsent([page({ cmp: banner, hits: [ev('google-ads', 'AW-1', 'remarketing')] })], cfg());
    assert.deepEqual(ids(none).sort(), ['consent/ads-before-consent', 'consent/mode-missing']);
  });
  test('banner not shown (region) skips before-consent errors', () => {
    assert.deepEqual(ids(checkConsent([page({ cmp: { name: 'X', visible: false }, hits: [ev('meta', '1', 'PageView')] })], cfg())), []);
  });
  test('accept with nothing firing, missing buttons, reject ignored', () => {
    const p = page({
      cmp: banner,
      consent: {
        accept: { clicked: true, hits: [] },
        reject: { clicked: true, hits: [ev('tiktok', 'C1', 'Pageview', { phase: 'reject' }), ev('ga4', 'G-1', 'page_view', { phase: 'reject', consent: { gcs: 'G100' } })] },
      },
    });
    const fs = checkConsent([p], cfg());
    assert.deepEqual(ids(fs).sort(), ['consent/accept-no-tags', 'consent/reject-ignored']);
    assert.match(fs.find((f) => f.ruleId === 'consent/reject-ignored')?.message || '', /TikTok/);
    const missing = checkConsent([page({ cmp: banner, consent: { accept: { clicked: false, error: 'No accept button found' }, reject: { clicked: false } } })], cfg());
    assert.equal(missing.filter((f) => f.ruleId === 'consent/button-missing').length, 2);
  });
  test('a cookie banner on a page with no tracking at all is not an accept failure', () => {
    const generic = { name: 'Cookie banner (generic match)', visible: true, generic: true };
    const p = page({ cmp: generic, consent: { accept: { clicked: true, hits: [] }, reject: { clicked: true, hits: [] } } });
    assert.deepEqual(ids(checkConsent([p], cfg())), []);
    const withLib = page({ cmp: generic, hits: [{ vendor: 'meta', kind: 'library', tagId: null, phase: 'load' }], consent: { accept: { clicked: true, hits: [] } } });
    const fs = checkConsent([withLib], cfg());
    assert.deepEqual(ids(fs), ['consent/accept-no-tags']);
    assert.match(fs[0].message, /accept on the cookie banner$/);
  });
  test('accept checks each expected tag that is installed on the page', () => {
    const p = page({
      cmp: banner,
      hits: [{ vendor: 'meta', kind: 'library', tagId: null, phase: 'load' }],
      consent: { accept: { clicked: true, hits: [ev('ga4', 'G-1', 'page_view', { phase: 'accept' })] } },
    });
    const fs = checkConsent([p], cfg({ expect: ['ga4:G-1', 'meta:9', 'tiktok:T1', { vendor: 'snap', id: 's', pages: ['/other'] }] }));
    assert.deepEqual(ids(fs), ['consent/accept-no-tags']);
    assert.match(fs[0].message, /Meta Pixel 9/);
  });
});

describe('attribution', () => {
  const hop = (/** @type {string} */ url, /** @type {string[]} */ lost, /** @type {any} */ status, kind = 'server') => ({ url, lost, kept: [], status, kind });
  test('names the redirect that dropped the parameters', () => {
    const p = page({
      attribution: { startUrl: URL1 + '?utm_source=x', finalUrl: URL1 + 'home', lost: ['utm_source', 'fbclid'], cookies: {}, hops: [hop(URL1 + '?utm_source=x', [], 301), hop(URL1 + 'home', ['utm_source', 'fbclid'], 200)] },
    });
    const fs = checkAttribution([p]);
    assert.deepEqual(ids(fs), ['attribution/params-stripped']);
    assert.match(fs[0].message, /HTTP 301 redirect/);
  });
  test('missing _fbc and _gcl_aw when pixels are present and nothing is gated', () => {
    const p = page({
      hits: [ev('meta', '1', 'PageView'), ev('google-ads', 'AW-1', 'remarketing')],
      attribution: { lost: [], hops: [hop(URL1, [], 200)], cookies: { _fbc: null, _gcl_aw: null } },
    });
    assert.deepEqual(ids(checkAttribution([p])).sort(), ['attribution/fbc-missing', 'attribution/gclid-not-stored']);
  });
  test('internal links with UTMs; external ones are fine', () => {
    const p = page({
      links: [
        { href: 'https://shop.example.com/sale?utm_source=banner', text: 'Sale' },
        { href: 'https://www.example.com/?utm_campaign=x', text: 'Home' },
        { href: 'https://partner.org/?utm_source=us', text: 'Partner' },
      ],
    });
    const fs = checkAttribution([p]);
    assert.deepEqual(ids(fs), ['attribution/internal-utm']);
    assert.match(fs[0].message, /^2 internal links/);
  });
});

describe('conversions', () => {
  test('form without events, WhatsApp without events, failures, and a good form', () => {
    const p = page({
      simulation: {
        results: [
          { ok: true, target: { type: 'form', label: 'form#a' }, hits: [ev('ga4', 'G-1', 'form_submit')], dataLayerEvents: ['x'] },
          { ok: true, target: { type: 'link', kind: 'whatsapp', href: 'https://wa.me/1', label: 'whatsapp:1' }, hits: [] },
          { ok: false, error: 'Timeout', target: { type: 'cta', label: 'cta:Buy' } },
          { ok: true, target: { type: 'form', label: 'form#b' }, hits: [ev('meta', '1', 'Lead')] },
        ],
      },
    });
    const fs = checkConversions([p]);
    assert.deepEqual(ids(fs), ['conversion/no-event-on-submit', 'conversion/no-event-on-click', 'conversion/simulate-failed']);
    assert.match(fs[0].message, /dataLayer got: x/);
  });
});

describe('quality', () => {
  test('PII in page URL, in event params, and in blocked GET navigations', () => {
    const p = page({
      finalUrl: 'https://x.com/thanks?email=a%40b.com',
      hits: [ev('ga4', 'G-1', 'sign_up', { params: { email: 'a@b.com' } }), ev('meta', '1', 'Lead', { eventId: 'e', params: { 'ud.em': 'a@b.com' } })],
      simulation: { results: [], blocked: [{ kind: 'navigation', url: 'https://x.com/sub?phone=%2B971500000000' }] },
    });
    const fs = checkQuality([p], cfg());
    assert.equal(fs.filter((f) => f.ruleId === 'quality/pii-in-url').length, 2);
    assert.equal(fs.filter((f) => f.ruleId === 'quality/pii-in-event').length, 2);
  });
  test('hashed advanced matching is fine', () => {
    const fs = checkQuality([page({ hits: [ev('meta', '1', 'Lead', { eventId: 'e', params: { 'ud.em': 'a'.repeat(64) } })] })], cfg());
    assert.deepEqual(ids(fs), []);
  });
  test('value, currency, case, event_id', () => {
    const p = page({
      hits: [ev('meta', '1', 'Purchase', { value: '1,299.00', currency: null }), ev('meta', '1', 'lead'), ev('meta', '1', 'AddToCart', { value: '5', currency: 'aed', eventId: 'x' })],
    });
    const fs = checkQuality([p], cfg());
    assert.deepEqual(ids(fs).sort(), ['quality/currency-format', 'quality/meta-event-case', 'quality/missing-event-id', 'quality/missing-value-currency', 'quality/value-not-number']);
    assert.equal(fs.find((f) => f.ruleId === 'quality/missing-event-id')?.severity, 'info');
    assert.equal(checkQuality([p], cfg({ meta: { capi: true } })).find((f) => f.ruleId === 'quality/missing-event-id')?.severity, 'error');
  });
});

describe('runChecks', () => {
  test('rule overrides turn rules off or change severity, and results are sorted', () => {
    const p = page({ hits: [ev('meta', '1', 'PageView'), ev('meta', '1', 'PageView')] });
    const off = runChecks([p], cfg({ rules: { 'duplicate/pageview': 'off', 'consent/no-cmp': 'info' } }));
    assert.ok(!ids(off).includes('duplicate/pageview'));
    assert.equal(off.find((f) => f.ruleId === 'consent/no-cmp')?.severity, 'info');
    const all = runChecks([p], cfg());
    assert.equal(all[0].severity, 'error');
  });
});
