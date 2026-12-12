import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { classifyRequest, detectors, detectorsById, isTrackingCall } from '../src/detectors/index.js';

/**
 * @param {string} url
 * @param {{method?: string, postData?: string|null}} [o]
 */
const req = (url, o = {}) => ({ url, method: o.method || 'GET', postData: o.postData ?? null, resourceType: 'image', time: 0, phase: 'load' });
/** @param {string} id @param {any} r */
const run = (id, r) => detectorsById[id].match(r);

describe('detector registry', () => {
  test('has eleven detectors with unique ids and globals', () => {
    assert.equal(detectors.length, 11);
    assert.equal(new Set(detectors.map((d) => d.id)).size, 11);
    for (const d of detectors) {
      assert.ok(d.name && d.category && Array.isArray(d.globals), d.id);
    }
  });
  test('ignores unrelated requests', () => {
    assert.deepEqual(classifyRequest(req('https://example.com/app.js')), []);
    assert.deepEqual(classifyRequest(req('not a url')), []);
    assert.equal(isTrackingCall(req('https://example.com/')), false);
  });
});

describe('meta', () => {
  test('library, config and event with event_id, value and currency', () => {
    assert.deepEqual(run('meta', req('https://connect.facebook.net/en_US/fbevents.js')), [{ vendor: 'meta', kind: 'library', tagId: null }]);
    assert.deepEqual(run('meta', req('https://connect.facebook.net/signals/config/123456789?v=2.9')), [{ vendor: 'meta', kind: 'init', tagId: '123456789' }]);
    const [h] = run('meta', req('https://www.facebook.com/tr/?id=123456789&ev=Purchase&eid=abc&cd[value]=10.5&cd[currency]=AED&dl=https%3A%2F%2Fx.com%2F'));
    assert.equal(h.kind, 'event');
    assert.equal(h.tagId, '123456789');
    assert.equal(h.event, 'Purchase');
    assert.equal(h.eventId, 'abc');
    assert.equal(h.value, '10.5');
    assert.equal(h.currency, 'AED');
    assert.equal(h.isPageView, false);
  });
  test('PageView and POST multipart bodies', () => {
    const body = '------x\r\nContent-Disposition: form-data; name="id"\r\n\r\n42\r\n------x\r\nContent-Disposition: form-data; name="ev"\r\n\r\nPageView\r\n------x--';
    const [h] = run('meta', req('https://www.facebook.com/tr/', { method: 'POST', postData: body }));
    assert.equal(h.tagId, '42');
    assert.equal(h.isPageView, true);
  });
  test('user data parameters are kept for PII checks', () => {
    const [h] = run('meta', req('https://www.facebook.com/tr?id=1&ev=Lead&ud[em]=a%40b.com'));
    assert.equal(h.params['ud.em'], 'a@b.com');
  });
});

describe('ga4', () => {
  test('library and a single hit with consent parameters', () => {
    assert.deepEqual(run('ga4', req('https://www.googletagmanager.com/gtag/js?id=G-ABC123')), [{ vendor: 'ga4', kind: 'library', tagId: 'G-ABC123' }]);
    const [h] = run('ga4', req('https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC123&en=page_view&gcs=G100&gcd=13p3p3p3p1&cu=USD&epn.value=5'));
    assert.equal(h.tagId, 'G-ABC123');
    assert.equal(h.isPageView, true);
    assert.deepEqual(h.consent, { gcs: 'G100', gcd: '13p3p3p3p1' });
    assert.equal(h.currency, 'USD');
    assert.equal(h.value, '5');
  });
  test('batched POST body yields one hit per line', () => {
    const hits = run('ga4', req('https://www.google-analytics.com/g/collect?v=2&tid=G-XYZ', { method: 'POST', postData: 'en=page_view\nen=generate_lead&ep.form_id=contact' }));
    assert.deepEqual(hits.map((/** @type {any} */ h) => h.event), ['page_view', 'generate_lead']);
    assert.equal(hits[1].params.form_id, 'contact');
  });
  test('server-side tagging domain and non-GA4 ids', () => {
    assert.equal(run('ga4', req('https://data.example.com/g/collect?tid=G-SS1&en=page_view')).length, 1);
    assert.equal(run('ga4', req('https://www.google-analytics.com/g/collect?tid=UA-1-1&en=page_view')).length, 0);
    assert.equal(run('ga4', req('https://www.googletagmanager.com/gtag/js?id=AW-1')).length, 0);
  });
});

describe('gtm', () => {
  test('standard and first-party loaders', () => {
    assert.deepEqual(run('gtm', req('https://www.googletagmanager.com/gtm.js?id=GTM-ABC12')), [{ vendor: 'gtm', kind: 'library', tagId: 'GTM-ABC12' }]);
    assert.equal(run('gtm', req('https://sst.example.com/gtm.js?id=gtm-lower1'))[0].tagId, 'GTM-LOWER1');
    assert.equal(run('gtm', req('https://www.googletagmanager.com/gtm.js?id=G-NOPE')).length, 0);
  });
});

describe('google-ads', () => {
  test('conversion with label, value and currency', () => {
    const [h] = run('google-ads', req('https://www.googleadservices.com/pagead/conversion/123456/?label=AbC&value=99&currency_code=AED&gcs=G111'));
    assert.equal(h.tagId, 'AW-123456');
    assert.equal(h.event, 'conversion:AbC');
    assert.equal(h.value, '99');
    assert.equal(h.currency, 'AED');
  });
  test('remarketing, echo and library', () => {
    assert.equal(run('google-ads', req('https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123456/?random=1'))[0].event, 'remarketing');
    assert.equal(run('google-ads', req('https://www.google.com/pagead/1p-conversion/123456/?label=x'))[0].kind, 'echo');
    assert.equal(run('google-ads', req('https://www.googletagmanager.com/gtag/js?id=AW-123456'))[0].kind, 'library');
  });
  test('ccm endpoint', () => {
    const [h] = run('google-ads', req('https://www.google.com/ccm/collect?tid=AW-555&en=conversion'));
    assert.equal(h.tagId, 'AW-555');
  });
});

describe('tiktok', () => {
  test('library and JSON events, single and batched', () => {
    assert.equal(run('tiktok', req('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=CABC'))[0].tagId, 'CABC');
    const single = run('tiktok', req('https://analytics.tiktok.com/api/v2/pixel', { method: 'POST', postData: JSON.stringify({ event: 'Pageview', context: { pixel: { code: 'CABC' } } }) }));
    assert.equal(single[0].isPageView, true);
    const batch = run(
      'tiktok',
      req('https://analytics.tiktok.com/api/v2/pixel/act', {
        method: 'POST',
        postData: JSON.stringify({ batch: [{ event: 'SubmitForm', event_id: 'e1', context: { pixel: { code: 'CABC' } }, properties: { value: 5, currency: 'USD' } }] }),
      })
    );
    assert.equal(batch[0].event, 'SubmitForm');
    assert.equal(batch[0].eventId, 'e1');
    assert.equal(batch[0].value, '5');
  });
});

describe('linkedin', () => {
  test('page hit and conversion', () => {
    assert.equal(run('linkedin', req('https://snap.licdn.com/li.lms-analytics/insight.min.js'))[0].kind, 'library');
    const [pv] = run('linkedin', req('https://px.ads.linkedin.com/collect/?pid=123&fmt=gif'));
    assert.equal(pv.isPageView, true);
    const [cv] = run('linkedin', req('https://px.ads.linkedin.com/collect/?pid=123&conversionId=999&fmt=gif'));
    assert.equal(cv.event, 'conversion:999');
  });
});

describe('snap', () => {
  test('form and JSON bodies, echo', () => {
    const [h] = run('snap', req('https://tr.snapchat.com/p', { method: 'POST', postData: 'pid=abc&ev=PAGE_VIEW' }));
    assert.equal(h.tagId, 'abc');
    assert.equal(h.isPageView, true);
    const [j] = run('snap', req('https://tr.snapchat.com/p', { method: 'POST', postData: JSON.stringify({ pid: 'abc', ev: 'PURCHASE', price: 20, currency: 'USD' }) }));
    assert.equal(j.value, '20');
    assert.equal(run('snap', req('https://tr.snapchat.com/cm/i?pid=abc'))[0].kind, 'echo');
  });
});

describe('x', () => {
  test('pageview, conversion and the t.co echo', () => {
    const [pv] = run('x', req('https://analytics.twitter.com/i/adsct?txn_id=o1x&events=' + encodeURIComponent('[["pageview",{}]]')));
    assert.equal(pv.event, 'PageView');
    const [cv] = run('x', req('https://analytics.twitter.com/i/adsct?txn_id=o1x&events=' + encodeURIComponent('[["tw-o1x-abc",{"value":"5"}]]')));
    assert.equal(cv.event, 'tw-o1x-abc');
    assert.equal(cv.value, '5');
    assert.equal(run('x', req('https://t.co/i/adsct?txn_id=o1x'))[0].kind, 'echo');
  });
});

describe('clarity', () => {
  test('tag loader carries the ID; collect does not', () => {
    assert.equal(run('clarity', req('https://www.clarity.ms/tag/abc123'))[0].tagId, 'abc123');
    const [c] = run('clarity', req('https://k.clarity.ms/collect', { method: 'POST', postData: 'x' }));
    assert.equal(c.kind, 'event');
    assert.equal(c.tagId, null);
  });
});

describe('hotjar', () => {
  test('loader and visit data', () => {
    assert.equal(run('hotjar', req('https://static.hotjar.com/c/hotjar-1234.js?sv=6'))[0].tagId, '1234');
    assert.equal(run('hotjar', req('https://in.hotjar.com/api/v2/client/sites/1234/visit-data?sv=6'))[0].event, 'visit-data');
  });
});

describe('yandex', () => {
  test('pageview, goal, echo and library', () => {
    assert.equal(run('yandex', req('https://mc.yandex.ru/metrika/tag.js'))[0].kind, 'library');
    const [pv] = run('yandex', req('https://mc.yandex.ru/watch/555?page-url=https%3A%2F%2Fx.com%2F&browser-info=pv%3A1%3Ati%3A1'));
    assert.equal(pv.isPageView, true);
    const [g] = run('yandex', req('https://mc.yandex.com/watch/555?page-url=goal%3A%2F%2Fx.com%2Flead&browser-info=ar%3A1'));
    assert.equal(g.event, 'goal:lead');
    assert.equal(run('yandex', req('https://mc.yandex.ru/webvisor/555'))[0].kind, 'echo');
    // Found on a real site: Metrika redirects /watch/<id> to /watch/<id>/1 for cookie sync.
    assert.equal(run('yandex', req('https://mc.yandex.com/watch/555/1?page-url=x&browser-info=pv%3A1'))[0].kind, 'echo');
  });
});
