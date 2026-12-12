import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, diffBaseline } from '../src/baseline.js';

const hit = (/** @type {string} */ vendor, /** @type {string} */ tagId, /** @type {string} */ event, kind = 'event') => ({ vendor, tagId, event, kind, phase: 'load' });

const v1 = [
  {
    url: 'https://prod.example.com/pricing',
    finalUrl: 'https://prod.example.com/pricing',
    hits: [hit('meta', '1', 'PageView'), hit('meta', '1', 'ViewContent'), hit('ga4', 'G-1', 'page_view'), hit('ga4', 'G-1', 'scroll'), hit('gtm', 'GTM-A', '', 'library'), hit('clarity', 'c', 'collect')],
    dataLayer: [{ event: 'gtm.js' }, { event: 'pricing_view' }],
  },
];

test('snapshot keeps stable keys and drops noisy events', () => {
  const s = snapshot(v1);
  assert.deepEqual(Object.keys(s.pages), ['/pricing']);
  const p = s.pages['/pricing'];
  assert.deepEqual(p.tags, ['clarity:c', 'ga4:G-1', 'gtm:GTM-A', 'meta:1']);
  assert.deepEqual(p.events, ['ga4:G-1:page_view', 'meta:1:PageView', 'meta:1:ViewContent']);
  assert.deepEqual(p.dataLayer, ['pricing_view']);
});

test('diff across hosts finds missing tags, events and dataLayer pushes', () => {
  const base = snapshot(v1);
  const v2 = [{ ...v1[0], url: 'https://staging.example.com/pricing', finalUrl: 'https://staging.example.com/pricing', hits: [hit('ga4', 'G-1', 'page_view'), hit('gtm', 'GTM-A', '', 'library'), hit('clarity', 'c', 'collect'), hit('tiktok', 'C9', 'Pageview')], dataLayer: [] }];
  const fs = diffBaseline(base, snapshot(v2));
  const ids = fs.map((f) => f.ruleId).sort();
  assert.deepEqual(ids, ['diff/datalayer-missing', 'diff/tag-added', 'diff/tag-missing']);
  assert.match(fs.find((f) => f.ruleId === 'diff/tag-missing')?.message || '', /Meta Pixel 1/);
});

test('missing event on a tag that still fires, and missing pages', () => {
  const base = snapshot(v1);
  const v2 = [{ ...v1[0], hits: v1[0].hits.filter((h) => h.event !== 'ViewContent') }];
  assert.deepEqual(diffBaseline(base, snapshot(v2)).map((f) => f.ruleId), ['diff/event-missing']);
  assert.deepEqual(diffBaseline(base, snapshot([])).map((f) => f.ruleId), ['diff/page-missing']);
  assert.deepEqual(diffBaseline(base, snapshot(v1)), []);
});
