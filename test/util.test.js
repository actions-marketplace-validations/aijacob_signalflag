import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allParams, parseBodyLines, parseMultipart } from '../src/util/params.js';
import { parseGcs, parseGcd, consentState } from '../src/util/consent.js';
import { pageKey, matchesPage, siteOf, RateLimiter } from '../src/util/misc.js';
import { parseSitemap } from '../src/targets.js';
import { isConversionEvent, isNoiseEvent } from '../src/util/events.js';
import { domainConfirmed } from '../src/audit.js';

test('allParams merges query and url-encoded body', () => {
  assert.deepEqual(allParams('https://x.com/?a=1&b=2', 'b=3&c=4'), { a: '1', b: '3', c: '4' });
  assert.deepEqual(allParams('https://x.com/?a=1', '{"json":true}'), { a: '1' });
});

test('parseBodyLines and parseMultipart', () => {
  assert.equal(parseBodyLines('en=a\nen=b').length, 2);
  assert.deepEqual(parseBodyLines('{"x":1}'), []);
  assert.deepEqual(parseMultipart('--b\r\nContent-Disposition: form-data; name="k"\r\n\r\nv\r\n--b--'), { k: 'v' });
  assert.equal(parseMultipart('a=b'), null);
});

test('Consent Mode decoding', () => {
  assert.deepEqual(parseGcs('G100'), { ad_storage: 'denied', analytics_storage: 'denied' });
  assert.deepEqual(parseGcs('G101'), { ad_storage: 'denied', analytics_storage: 'granted' });
  assert.equal(parseGcs('nope'), null);
  const gcd = parseGcd('13r3p3t3l1');
  assert.ok(gcd);
  assert.deepEqual(gcd.ad_storage, { default: 'denied', update: 'granted', current: 'granted' });
  assert.equal(gcd.analytics_storage.default, 'denied');
  assert.equal(gcd.ad_user_data.default, 'granted');
  assert.equal(gcd.ad_personalization.default, 'not set');
  assert.deepEqual(consentState({ consent: { gcd: '13p3p3p3p1' } }), { ad: 'denied', analytics: 'denied', known: true });
  assert.equal(consentState({ consent: null }).known, false);
});

test('pageKey strips host and tracking parameters', () => {
  assert.equal(pageKey('https://staging.x.com/pricing?plan=a&utm_source=x&fbclid=1'), '/pricing?plan=a');
  assert.equal(pageKey('https://x.com'), '/');
});

test('matchesPage globs', () => {
  assert.ok(matchesPage('*', 'https://x.com/a'));
  assert.ok(matchesPage('/blog/*', 'https://x.com/blog/post-1'));
  assert.ok(!matchesPage('/blog/*', 'https://x.com/shop'));
  assert.ok(matchesPage('https://x.com/*', 'https://x.com/anything'));
});

test('siteOf handles second-level country domains', () => {
  assert.equal(siteOf('www.example.com'), 'example.com');
  assert.equal(siteOf('shop.example.co.uk'), 'example.co.uk');
  assert.equal(siteOf('a.b.example.ae'), 'example.ae');
});

test('sitemap parsing, index detection and entities', () => {
  const s = parseSitemap('<urlset><url><loc>https://x.com/?a=1&amp;b=2</loc></url><url><loc><![CDATA[https://x.com/b]]></loc></url></urlset>');
  assert.equal(s.index, false);
  assert.deepEqual(s.locs, ['https://x.com/?a=1&b=2', 'https://x.com/b']);
  assert.equal(parseSitemap('<sitemapindex><sitemap><loc>https://x.com/s1.xml</loc></sitemap></sitemapindex>').index, true);
});

test('event classification', () => {
  assert.ok(isConversionEvent({ vendor: 'meta', kind: 'event', event: 'Lead' }));
  assert.ok(!isConversionEvent({ vendor: 'meta', kind: 'event', event: 'PageView', isPageView: true }));
  assert.ok(isConversionEvent({ vendor: 'ga4', kind: 'event', event: 'generate_lead' }));
  assert.ok(!isConversionEvent({ vendor: 'ga4', kind: 'event', event: 'scroll' }));
  assert.ok(isConversionEvent({ vendor: 'google-ads', kind: 'event', event: 'conversion:abc' }));
  assert.ok(isNoiseEvent({ vendor: 'clarity', event: 'collect' }));
});

test('simulate domain confirmation matches subdomains only', () => {
  assert.ok(domainConfirmed('www.example.com', ['example.com']));
  assert.ok(domainConfirmed('shop.example.com', ['https://example.com/']));
  assert.ok(!domainConfirmed('example.com.evil.net', ['example.com']));
  assert.ok(!domainConfirmed('other.com', ['example.com']));
});

test('rate limiter spaces out calls', async () => {
  const rl = new RateLimiter(60);
  const t0 = Date.now();
  await rl.wait();
  await rl.wait();
  assert.ok(Date.now() - t0 >= 55);
});
